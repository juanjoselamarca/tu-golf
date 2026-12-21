'use client'

// «Torneo dos formatos» en el panel del organizador: lee el vínculo del torneo y lo crea, reordena o deshace
// contra `/api/torneos/[slug]/dos-formatos`. La vista es `components/TorneoDosFormatosCard.tsx`.

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { PLAZO_DOS_FORMATOS_MS } from '@/lib/red/plazos'
import { captureError } from '@/lib/error-tracking'
import { cuerpoParaUnir, rutaApiDosFormatos } from '@/lib/dos-formatos-cliente'
import { MAX_TOURNAMENT_ADMINS } from '@/golf/torneo/permissions'
import type { RespuestaDosFormatos, TorneoVinculable, VinculoDelPanel } from '@/lib/data/torneos-dos-formatos'

/** Mensaje para el organizador según el error del servidor. Sin voseo. */
export function mensajeDelError(codigo: string | undefined): string {
  switch (codigo) {
    case 'ya_empezo': return 'Un torneo del evento ya empezó: los torneos ya no se pueden separar.'
    case 'empezado': return 'Uno de los dos torneos ya empezó: solo se unen torneos que aún no empiezan.'
    case 'ya_vinculado': return 'Ese torneo ya está en otro evento. Sepáralo primero.'
    case 'torneo_ajeno':
    case 'forbidden': return 'Solo puedes unir torneos que organizas.'
    case 'tope_admins': return `Juntos, los dos torneos tendrían más de ${MAX_TOURNAMENT_ADMINS} administradores contando al dueño.`
    case 'no_disponible': return 'Esta función todavía no está activa. Prueba más tarde.'
    case 'rate_limited': return 'Demasiados cambios seguidos. Espera unos minutos.'
    case 'invalid_body': return 'Revisa el nombre del evento (máximo 80 caracteres).'
    default: return 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'
  }
}

/** Una lectura automática que falla (la inicial o la del cambio de status) se reintenta UNA vez pasado este tiempo. */
export const REINTENTO_RELECTURA_MS = 4_000

export interface EstadoDosFormatos {
  cargando: boolean
  /** La lectura inicial falló: la tarjeta ofrece reintentar en vez de mostrar «sin vínculo» falso. */
  errorDeCarga: boolean
  guardando: boolean
  error: string | null
  vinculo: VinculoDelPanel | null
  candidatos: TorneoVinculable[]
}

type Respuesta = { ok: true; datos: RespuestaDosFormatos } | { ok: false; codigo?: string }

/**
 * Aplica una lectura al estado: con error queda errorDeCarga (no se borra lo que ya había). Una relectura de fondo
 * (sin «cargando») que falla con la tarjeta ya mostrada no la cambia por el aviso: queda lo último bueno.
 */
function conLectura(r: Respuesta) {
  return (e: EstadoDosFormatos): EstadoDosFormatos => {
    if (r.ok) return { ...e, cargando: false, errorDeCarga: false, vinculo: r.datos.vinculo, candidatos: r.datos.candidatos }
    if (!e.cargando && !e.errorDeCarga) return e
    return { ...e, cargando: false, errorDeCarga: true }
  }
}

/**
 * `estadoDelTorneo`: el status de ESTE torneo según el panel. Cuando cambia (abrir inscripciones, volver a borrador,
 * iniciar) se relee el vínculo: trae el status de los dos torneos y si la portada ya se puede compartir. Sin esto la
 * tarjeta seguía diciendo «Borrador» y el WhatsApp no ofrecía la portada hasta recargar la página (simulación LB 02-dic).
 */
export function useTorneoDosFormatos(slug: string, estadoDelTorneo?: string) {
  const [estado, setEstado] = useState<EstadoDosFormatos>({
    cargando: true, errorDeCarga: false, guardando: false, error: null, vinculo: null, candidatos: [],
  })
  const url = rutaApiDosFormatos(slug)

  const pedir = useCallback(async (init: RequestInit): Promise<Respuesta> => {
    try {
      const { res, json } = await fetchJsonConPlazo(url, init, PLAZO_DOS_FORMATOS_MS, { leerCuerpoSiNoOk: true })
      if (!res.ok) return { ok: false, codigo: (json as { error?: string } | null)?.error }
      return { ok: true, datos: json as RespuestaDosFormatos }
    } catch (err) {
      void captureError(err, { context: 'organizador.dos-formatos', meta: { slug, metodo: init.method ?? 'GET' } })
      return { ok: false }
    }
  }, [url, slug])

  /**
   * Escrituras exitosas (vincular, invertir, renombrar, desvincular). Una lectura que salió antes de una de ellas y
   * vuelve después traería el vínculo viejo y lo pisaría: se descarta y se relee (la nueva ya ve lo escrito).
   */
  const escrituras = useRef(0)

  /** GET que no pisa una escritura: si alguna terminó mientras estaba en vuelo, relee. null = se rindió (no aplicar). */
  const leer = useCallback(async (): Promise<Respuesta | null> => {
    for (let intento = 0; intento < 3; intento++) {
      const marca = escrituras.current
      const r = await pedir({ method: 'GET', cache: 'no-store' })
      if (marca === escrituras.current) return r
    }
    return null
  }, [pedir])

  // El estado inicial ya es «cargando»: el efecto solo lee y aplica la respuesta si el panel sigue montado. Al
  // cambiar el status del torneo relee sin volver a «cargando»: la tarjeta muestra lo anterior hasta que llega lo nuevo.
  // Si esa lectura falla, se reintenta una vez: si no, la tarjeta quedaría con el status viejo sin aviso.
  useEffect(() => {
    let vivo = true
    let reintento: ReturnType<typeof setTimeout> | undefined
    const leerYAplicar = async (esReintento: boolean) => {
      const r = await leer()
      if (!vivo || !r) return
      setEstado(conLectura(r))
      if (!r.ok && !esReintento) reintento = setTimeout(() => { void leerYAplicar(true) }, REINTENTO_RELECTURA_MS)
    }
    void leerYAplicar(false)
    return () => { vivo = false; clearTimeout(reintento) }
  }, [leer, estadoDelTorneo])

  const cargar = useCallback(async () => {
    setEstado(e => ({ ...e, cargando: true, errorDeCarga: false }))
    const r = await leer()
    // Sin lectura aplicable (las escrituras ya dejaron el estado al día): solo se baja el «cargando».
    setEstado(r ? conLectura(r) : (e => ({ ...e, cargando: false })))
  }, [leer])

  const escribir = useCallback(async (method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<boolean> => {
    setEstado(e => ({ ...e, guardando: true, error: null }))
    const r = await pedir({
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    })
    // También sin respuesta clara (red, plazo): pudo haber llegado, así que un GET en vuelo ya no es confiable.
    // Un error con código (409, 403) es definitivo: no cambió nada en el servidor.
    if (r.ok || r.codigo === undefined) escrituras.current += 1
    setEstado(e => r.ok
      ? { ...e, guardando: false, error: null, vinculo: r.datos.vinculo, candidatos: r.datos.candidatos }
      : { ...e, guardando: false, error: mensajeDelError(r.codigo) })
    return r.ok
  }, [pedir])

  const vincular = useCallback(
    (otroTorneoId: string, nombre: string, esteArriba: boolean) => escribir('POST', cuerpoParaUnir({ otroTorneoId, nombre, esteArriba })),
    [escribir],
  )
  const invertirOrden = useCallback(() => {
    if (!estado.vinculo) return Promise.resolve(false)
    return escribir('PATCH', { nombre: estado.vinculo.nombre, invertirOrden: true })
  }, [escribir, estado.vinculo])
  const renombrar = useCallback((nombre: string) => escribir('PATCH', { nombre: nombre.trim(), invertirOrden: false }), [escribir])
  const desvincular = useCallback(() => escribir('DELETE'), [escribir])
  /** Al abrir o cancelar una acción: un error de otra acción no queda colgando como si fuera suyo. */
  const limpiarError = useCallback(() => setEstado(e => (e.error ? { ...e, error: null } : e)), [])

  return { ...estado, recargar: cargar, vincular, invertirOrden, renombrar, desvincular, limpiarError }
}

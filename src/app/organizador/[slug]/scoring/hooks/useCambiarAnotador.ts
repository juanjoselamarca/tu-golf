// «Cambiar anotador» de la tarjeta de un grupo, desde el panel del organizador. El organizador elige entre los
// jugadores con cuenta de la salida (`cuentasDeLaSalida`) y él mismo («Tomar la tarjeta»: desde ahí anota o corrige). La RPC
// (`cambiarAnotadorDeGrupo`) recibe el anotador que el panel tenía a la vista: si otro cambio llegó antes, contesta
// 'cambio', el panel se recarga y la hoja lo dice.

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { cambiarAnotadorDeGrupo } from '@/lib/data/tournaments/cambiar-anotador'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { isTeamFormat } from '@/golf/formats'
import { buildAnotadorDeTarjetaShare } from '@/golf/share/payload'
import { whatsappShareUrl } from '@/golf/share/whatsapp'
import { addToast } from '@/hooks/useToast'

/** Copy cuando otro cambio de anotador llegó antes que el de este panel. */
export const MENSAJE_OTRO_CAMBIO = 'Otro cambio llegó antes. Revisa quién anota ahora.'

/** Copy cuando se confirma en una hoja mientras el cambio de otro grupo todavía no vuelve. */
export function mensajeEsperaOtroGrupo(nombreDelGrupo: string): string {
  return `Espera: todavía se guarda el cambio de ${nombreDelGrupo}.`
}

/** Confirmación en la hoja cuando la tarjeta pasó a otra persona (no al organizador). */
export function textoListoAhoraAnota(nombre: string): string {
  return `Listo: ahora anota ${nombre}`
}

/** Título del aviso (toast) cuando el cambio de un grupo falla con su hoja ya cerrada. */
export function tituloCambioFallido(nombreDelGrupo: string): string {
  return `No se cambió el anotador de ${nombreDelGrupo}`
}

/**
 * El link de WhatsApp para avisarle al nuevo anotador: `wa.me/?text=` deja elegir el contacto (el panel no tiene su
 * teléfono). Sin código de tarjeta no hay a dónde mandarlo: null.
 */
export function linkDeWhatsappAlAnotador(nombre: string, grupo: string, codigo: string | null): string | null {
  if (!codigo) return null
  return whatsappShareUrl(buildAnotadorDeTarjetaShare({ nombre, grupo, codigo }))
}

/** Lo que pasa al confirmar el cambio, dicho en la hoja antes de tocar el botón. */
export const ADVERTENCIA_SIN_ANOTADOR_FIJO =
  'Los jugadores dejan de anotar en sus teléfonos. No se puede deshacer: después solo puedes pasarle la tarjeta a otra persona.'
export const ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR =
  'Desde ahora anota solo ese teléfono. No se puede deshacer: después solo puedes pasarle la tarjeta a otra persona.'
export const ADVERTENCIA_CON_ANOTADOR = 'El teléfono que anotaba deja de anotar.'
export const ADVERTENCIA_SIN_NADIE = 'Desde ahora anota solo ese teléfono.'

/**
 * La advertencia de la hoja. Sin anotador fijo el cambio es irreversible (la RPC no vuelve a «cada jugador anota su
 * fila»): se dice. `irreversible` para destacarla.
 */
export function advertenciaDelCambio(
  t: Pick<TarjetaDeGrupo, 'adminMode' | 'anotador' | 'formatoJuego'>,
): { texto: string; irreversible: boolean } {
  if (t.adminMode) return { texto: t.anotador ? ADVERTENCIA_CON_ANOTADOR : ADVERTENCIA_SIN_NADIE, irreversible: false }
  return isTeamFormat(t.formatoJuego)
    ? { texto: ADVERTENCIA_POR_EQUIPOS_SIN_ANOTADOR, irreversible: true }
    : { texto: ADVERTENCIA_SIN_ANOTADOR_FIJO, irreversible: true }
}

export interface OpcionDeAnotador {
  userId: string
  /** «Yo» para el organizador; el nombre del jugador para el resto. */
  nombre: string
  /** El otro grupo de la salida en que juega (null = juega en este, o es el organizador). */
  grupo: string | null
  esYo: boolean
  /** Ya anota la tarjeta: no se puede elegir. */
  anotaAhora: boolean
}

/**
 * A quiénes se les puede pasar la tarjeta: primero el organizador («Tomar la tarjeta»), después los jugadores con cuenta
 * de la salida, los del grupo primero (`cuentasDeLaSalida`; sin repetir al organizador si juega). Sin sesión, nadie.
 */
export function opcionesDeAnotador(
  tarjeta: Pick<TarjetaDeGrupo, 'cuentasDeLaSalida' | 'anotador'>,
  userId: string | null,
): OpcionDeAnotador[] {
  if (!userId) return []
  const vigente = tarjeta.anotador?.userId ?? null
  return [
    { userId, nombre: 'Yo', grupo: null, esYo: true, anotaAhora: vigente === userId },
    ...tarjeta.cuentasDeLaSalida
      .filter((c) => c.userId !== userId)
      .map((c) => ({ userId: c.userId, nombre: c.nombre, grupo: c.grupo, esYo: false, anotaAhora: vigente === c.userId })),
  ]
}

export type EnvioCambioDeAnotador =
  | { estado: 'listo' }
  | { estado: 'enviando' }
  /** `mensaje` va dentro de la hoja (sin franjas). `sinRespuesta`: el cambio pudo haber entrado igual. */
  | { estado: 'aviso'; mensaje: string; sinRespuesta?: boolean }
  /** La tarjeta pasó a `nombre` (no al organizador): la hoja ofrece mandarle el link por WhatsApp. */
  | { estado: 'hecho'; nombre: string; whatsapp: string | null }

export interface UseCambiarAnotadorArgs {
  /** Las tarjetas que el panel muestra (la hoja lee siempre la versión vigente de la suya). */
  tarjetas: TarjetaDeGrupo[]
  /** El organizador (el que «Toma la tarjeta»): si la toma él, la hoja se cierra sin ofrecer WhatsApp. */
  userId: string | null
  /** La tarjeta cambió de anotador: el panel la actualiza sin recargar. */
  onCambiado: (grupoId: string, anotadorUserId: string) => void
  /** Lo que el panel ve puede estar viejo (otro cambio, tarjeta cerrada, sin señal): recargar sin tapar la lista. */
  onDesactualizado: () => void
}

export interface UseCambiarAnotadorReturn {
  /** La tarjeta de la hoja abierta; null = hoja cerrada (o el grupo ya no está). */
  tarjeta: TarjetaDeGrupo | null
  elegido: string | null
  envio: EnvioCambioDeAnotador
  abrir: (grupoId: string) => void
  cerrar: () => void
  elegir: (userId: string) => void
  confirmar: () => Promise<void>
}

export function useCambiarAnotador({ tarjetas, userId, onCambiado, onDesactualizado }: UseCambiarAnotadorArgs): UseCambiarAnotadorReturn {
  const [grupoId, setGrupoId] = useState<string | null>(null)
  const [elegido, setElegido] = useState<string | null>(null)
  const [envio, setEnvio] = useState<EnvioCambioDeAnotador>({ estado: 'listo' })
  // El grupo de la hoja abierta, al día aunque el envío se haya lanzado con otro render: la respuesta de un envío solo
  // toca la hoja si sigue abierta la del mismo grupo (cerrar A y abrir B mientras A viaja no le pinta a B lo de A).
  const abierto = useRef<string | null>(null)
  // El envío en vuelo (uno a la vez): un doble toque con guante no manda dos cambios (el segundo volvería 'cambio').
  const enVuelo = useRef<{ grupoId: string; nombre: string } | null>(null)

  const tarjeta = grupoId ? tarjetas.find((t) => t.grupoId === grupoId) ?? null : null

  // El cambio entró (la RPC dijo ok, o tras «Sin señal» la tarjeta ya trae al elegido): si la tomó el organizador se
  // cierra la hoja; si se la pasó a otro, la hoja confirma y ofrece mandarle el link.
  const terminar = useCallback((t: TarjetaDeGrupo, anotadorUserId: string) => {
    setElegido(null)
    if (anotadorUserId === userId) {
      abierto.current = null
      setGrupoId(null)
      setEnvio({ estado: 'listo' })
      return
    }
    const nombre = t.cuentasDeLaSalida.find((c) => c.userId === anotadorUserId)?.nombre ?? t.anotador?.nombre ?? 'el nuevo anotador'
    setEnvio({ estado: 'hecho', nombre, whatsapp: linkDeWhatsappAlAnotador(nombre, t.nombre, t.codigo) })
  }, [userId])

  // Tras «Sin señal» la recarga muestra que el cambio sí entró: no se queda diciendo «Sin señal».
  const vigente = tarjeta?.anotador?.userId ?? null
  useEffect(() => {
    if (tarjeta && envio.estado === 'aviso' && envio.sinRespuesta && elegido && vigente === elegido) terminar(tarjeta, elegido)
  }, [tarjeta, envio, elegido, vigente, terminar])

  const abrir = useCallback((id: string) => {
    abierto.current = id
    setGrupoId(id)
    setElegido(null)
    // Reabrir la hoja del grupo cuyo cambio todavía viaja: se ve que se está guardando.
    setEnvio(enVuelo.current?.grupoId === id ? { estado: 'enviando' } : { estado: 'listo' })
  }, [])

  const cerrar = useCallback(() => {
    // Se cierra tras un aviso: lo que el panel muestra puede estar viejo.
    if (envio.estado === 'aviso') onDesactualizado()
    abierto.current = null
    setGrupoId(null)
    setElegido(null)
    setEnvio({ estado: 'listo' })
  }, [envio.estado, onDesactualizado])

  const elegir = useCallback((userId: string) => {
    setElegido(userId)
    setEnvio((e) => (e.estado === 'enviando' ? e : { estado: 'listo' }))
  }, [])

  const confirmar = useCallback(async () => {
    if (!tarjeta || !elegido) return
    const enCurso = enVuelo.current
    if (enCurso) {
      // Otro toque mientras viaja un cambio: nunca en silencio.
      setEnvio(enCurso.grupoId === tarjeta.grupoId ? { estado: 'enviando' } : { estado: 'aviso', mensaje: mensajeEsperaOtroGrupo(enCurso.nombre) })
      return
    }
    // Ya anota el elegido (un cambio sin respuesta que sí entró): es un éxito, sin volver a llamar.
    if (elegido === (tarjeta.anotador?.userId ?? null)) { terminar(tarjeta, elegido); return }
    const grupo = tarjeta.grupoId
    enVuelo.current = { grupoId: grupo, nombre: tarjeta.nombre }
    setEnvio({ estado: 'enviando' })
    const esLaHoja = () => abierto.current === grupo
    try {
      const r = await cambiarAnotadorDeGrupo(createClient(), grupo, elegido, tarjeta.anotador?.userId ?? null)
      if (r.estado === 'ok') {
        onCambiado(grupo, r.anotador)
        if (esLaHoja()) terminar(tarjeta, r.anotador)
        return
      }
      // Cualquier error: lo que el panel muestra puede estar viejo (otro cambio, cerrada, demo, el grupo ya no está, o
      // sin señal un cambio que sí entró). La recarga es silenciosa: no tapa la lista.
      onDesactualizado()
      const mensaje = r.estado === 'cambio' ? MENSAJE_OTRO_CAMBIO : r.mensaje
      if (!esLaHoja()) {
        // La hoja ya se cerró (o es la de otro grupo): el error no se pierde en silencio.
        addToast({ type: 'error', title: tituloCambioFallido(tarjeta.nombre), message: mensaje, duration: 8000 })
        return
      }
      // Sin señal se conserva la elección: reintentar es un toque (si el primero sí entró, la RPC lo dice con 'cambio'
      // y el vigente igual al pedido, que cuenta como ok).
      if (r.estado === 'cambio' || r.motivo !== 'sin_respuesta') setElegido(null)
      setEnvio(r.estado === 'error' && r.motivo === 'sin_respuesta' ? { estado: 'aviso', mensaje, sinRespuesta: true } : { estado: 'aviso', mensaje })
    } finally {
      enVuelo.current = null
      // La hoja de otro grupo que pidió esperar ya puede confirmar.
      if (!esLaHoja()) setEnvio((e) => (e.estado === 'aviso' && e.mensaje === mensajeEsperaOtroGrupo(tarjeta.nombre) ? { estado: 'listo' } : e))
    }
  }, [tarjeta, elegido, onCambiado, onDesactualizado, terminar])

  return { tarjeta, elegido, envio, abrir, cerrar, elegir, confirmar }
}

// hooks/useHandicapDeParejas.ts
//
// Hándicap de pareja en el panel (LB Open): el calculado (35/15) y el que fija el comité, por grupo de scramble o
// foursome. Antes de iniciar se lee y se escribe por `/api/torneos/[slug]/parejas/handicap` (el servidor calcula con
// las mismas funciones que el inicio). `firma` cambia cuando cambia algo que mueve el calculado (integrantes, índices,
// tees): entonces se relee.

import { useCallback, useEffect, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'

export interface HandicapDePareja {
  calculado: number | null
  comite: number | null
}

const SIN_PAREJAS: ReadonlyMap<string, HandicapDePareja> = new Map()

/** Con señal mala en cancha no se espera minutos: pasado este plazo la lectura cae al aviso con «Reintentar». */
export const PLAZO_HANDICAP_PAREJAS_MS = 15_000

export type GuardarHandicap = (grupoId: string, valor: number | null) => Promise<string | null>

/** Lo que se guarda: el número del comité, o null si es el calculado (escribir el calculado = volver a él). */
export function valorAGuardar(valor: number | null, calculado: number | null): number | null {
  return valor !== null && valor === calculado ? null : valor
}

/**
 * Firma de relectura (no se muestra): cambia cuando cambia algo que mueve el calculado. Integrantes de cada grupo y,
 * por inscrito, lo que entra a su huella (`huellaDe` en colocarInscrito.ts: estado, índice, tee, género y categoría)
 * más el índice del perfil (lo usa quien no tiene índice inscrito). `conTees` (tee y género) solo llega si la cancha
 * tiene tees: se usan las dos listas.
 */
export function firmaDeParejas(
  grupos: ReadonlyArray<{ id: string; players: ReadonlyArray<{ player_id: string }> }>,
  inscritos: ReadonlyArray<{
    id: string
    status: string
    handicap_at_registration: number | null
    category_id?: string | null
    profiles: { indice: number | null } | null
  }>,
  conTees: ReadonlyArray<{ id: string; tee_id: string | null; genero: string | null; category_id: string | null }>,
): string {
  return JSON.stringify([
    grupos.map((g) => [g.id, g.players.map((p) => p.player_id)]),
    inscritos.map((p) => [p.id, p.status, p.handicap_at_registration, p.category_id ?? null, p.profiles?.indice ?? null]),
    conTees.map((p) => [p.id, p.tee_id, p.genero, p.category_id]),
  ])
}

export function useHandicapDeParejas({
  slug,
  activo,
  firma,
  onGuardado,
}: {
  slug: string
  /** Bola compartida y torneo sin empezar: si no, no hay nada que leer ni escribir. */
  activo: boolean
  firma: string
  /** Tras guardar (el motivo para no iniciar lee `handicap_comite` de los grupos). */
  onGuardado: () => void
}) {
  const [parejas, setParejas] = useState<Map<string, HandicapDePareja>>(new Map())
  const [version, setVersion] = useState(0)
  const [errorLectura, setErrorLectura] = useState(false)
  // «Reintentar» tocado y la relectura aún no vuelve: el botón lo dice (sin señal, un aviso idéntico parece muerto).
  const [reintentando, setReintentando] = useState(false)

  useEffect(() => {
    if (!activo) return
    let vigente = true
    void (async () => {
      try {
        // Plazo sobre fetch y cuerpo, sin AbortSignal.timeout (no existe en iOS 15): fuente única.
        const { res, json } = await fetchJsonConPlazo(
          `/api/torneos/${encodeURIComponent(slug)}/parejas/handicap`,
          { cache: 'no-store' },
          PLAZO_HANDICAP_PAREJAS_MS,
        )
        if (!res.ok) throw new Error(`GET parejas/handicap ${res.status}`)
        const body = (json ?? {}) as { parejas?: Array<HandicapDePareja & { grupoId: string }> }
        if (!vigente) return
        setParejas(new Map((body.parejas ?? []).map((p) => [p.grupoId, { calculado: p.calculado, comite: p.comite }])))
        setErrorLectura(false)
        setReintentando(false)
      } catch (err) {
        void captureError(err, { context: 'useHandicapDeParejas.leer', meta: { slug } })
        if (vigente) {
          setErrorLectura(true)
          setReintentando(false)
        }
      }
    })()
    return () => {
      vigente = false
    }
  }, [activo, slug, firma, version])

  /** Devuelve el error para mostrar, o null si quedó guardado. */
  const guardar: GuardarHandicap = useCallback(
    async (grupoId, valor) => {
      const actual = parejas.get(grupoId)
      const nuevo = valorAGuardar(valor, actual?.calculado ?? null)
      const esperado = actual?.comite ?? null
      if (nuevo === esperado) return null
      try {
        const { res, json } = await fetchJsonConPlazo(
          `/api/torneos/${encodeURIComponent(slug)}/parejas/handicap`,
          { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grupoId, valor: nuevo, esperado }) },
          PLAZO_HANDICAP_PAREJAS_MS,
          { leerCuerpoSiNoOk: true },
        )
        const body = (json ?? {}) as { comite?: number | null; error?: string }
        if (!res.ok) {
          // Otro cambio ganó (409) o el torneo ya partió: se relee para mostrar lo que quedó.
          setVersion((v) => v + 1)
          return body.error ?? 'No se pudo guardar el hándicap. Intenta de nuevo.'
        }
        setParejas((prev) => new Map(prev).set(grupoId, { calculado: actual?.calculado ?? null, comite: body.comite ?? null }))
        onGuardado()
        return null
      } catch (err) {
        void captureError(err, { context: 'useHandicapDeParejas.guardar', meta: { slug, grupoId } })
        // Cortado por plazo, el cambio pudo haber llegado igual: se relee para mostrar lo que quedó.
        setVersion((v) => v + 1)
        return 'Sin conexión. Revisa la señal y vuelve a intentar.'
      }
    },
    [parejas, slug, onGuardado],
  )

  // Torneo ya iniciado o formato sin hándicap de pareja: nada que mostrar (lo leído antes no vale).
  const releer = useCallback(() => {
    setReintentando(true)
    setVersion((v) => v + 1)
  }, [])
  return {
    parejas: activo ? parejas : SIN_PAREJAS,
    guardar,
    errorLectura: activo && errorLectura,
    reintentando: activo && reintentando,
    releer,
  }
}

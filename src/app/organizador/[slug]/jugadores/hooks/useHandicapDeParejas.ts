// hooks/useHandicapDeParejas.ts
//
// Hándicap de pareja en el panel (LB Open): el calculado (35/15) y el que fija el comité, por grupo de scramble o
// foursome. Antes de iniciar se lee y se escribe por `/api/torneos/[slug]/parejas/handicap` (el servidor calcula con
// las mismas funciones que el inicio). `firma` cambia cuando cambia algo que mueve el calculado (integrantes, índices,
// tees): entonces se relee.

import { useCallback, useEffect, useState } from 'react'
import { captureError } from '@/lib/error-tracking'

export interface HandicapDePareja {
  calculado: number | null
  comite: number | null
}

const SIN_PAREJAS: ReadonlyMap<string, HandicapDePareja> = new Map()

export type GuardarHandicap = (grupoId: string, valor: number | null) => Promise<string | null>

/** Lo que se guarda: el número del comité, o null si es el calculado (escribir el calculado = volver a él). */
export function valorAGuardar(valor: number | null, calculado: number | null): number | null {
  return valor !== null && valor === calculado ? null : valor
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

  useEffect(() => {
    if (!activo) return
    let vigente = true
    void (async () => {
      try {
        const res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/parejas/handicap`, { cache: 'no-store' })
        if (!res.ok) return
        const body = (await res.json()) as { parejas?: Array<HandicapDePareja & { grupoId: string }> }
        if (vigente) setParejas(new Map((body.parejas ?? []).map((p) => [p.grupoId, { calculado: p.calculado, comite: p.comite }])))
      } catch (err) {
        void captureError(err, { context: 'useHandicapDeParejas.leer', meta: { slug } })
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
        const res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/parejas/handicap`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ grupoId, valor: nuevo, esperado }),
        })
        const body = (await res.json().catch(() => ({}))) as { comite?: number | null; error?: string }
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
        return 'Sin conexión. Revisa la señal y vuelve a intentar.'
      }
    },
    [parejas, slug, onGuardado],
  )

  // Torneo ya iniciado o formato sin hándicap de pareja: nada que mostrar (lo leído antes no vale).
  return { parejas: activo ? parejas : SIN_PAREJAS, guardar }
}

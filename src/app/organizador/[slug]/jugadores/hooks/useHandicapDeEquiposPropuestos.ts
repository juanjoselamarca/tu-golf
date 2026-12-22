// hooks/useHandicapDeEquiposPropuestos.ts
//
// El HCP de los equipos que la app propone (pantalla 12) antes de crearlos. Lo calcula el servidor con la cuenta del
// inicio (`handicapsDeEquiposPropuestos`, POST `/parejas/handicap/propuesta`): la vista no recalcula nada. Se relee
// cuando cambian los equipos o algo que mueve el número (`firma`: índices, tees, género, categoría).

import { useCallback, useEffect, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { PLAZO_HANDICAP_PAREJAS_MS } from './useHandicapDeParejas'

export type HcpDeLosEquipos =
  /** Todavía se lee. */
  | { estado: 'leyendo' }
  /** El formato no tiene HCP de equipo (mejor bola): la columna no va. */
  | { estado: 'sin-columna' }
  /** No se pudo leer: la columna dice «—» y hay «Reintentar». */
  | { estado: 'error' }
  /** Un número por equipo, en el orden pedido; null = no se puede calcular (falta un tee o un índice). */
  | { estado: 'listo'; valores: Array<number | null> }

export function useHandicapDeEquiposPropuestos({ slug, equipos, firma, activo, conColumna }: {
  slug: string
  /** Los integrantes de cada equipo propuesto, en orden. */
  equipos: ReadonlyArray<readonly string[]>
  firma: string
  activo: boolean
  /** El formato tiene HCP de equipo (`isSharedBallFormat`). Sin él (mejor bola) no se pide nada: no hay columna. */
  conColumna: boolean
}): { hcp: HcpDeLosEquipos; reintentar: () => void } {
  const clave = `${JSON.stringify(equipos)}|${firma}`
  const [leido, setLeido] = useState<{ clave: string; version: number; hcp: HcpDeLosEquipos } | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!activo || !conColumna || equipos.length === 0) return
    let vigente = true
    void (async () => {
      let hcp: HcpDeLosEquipos
      try {
        const { res, json } = await fetchJsonConPlazo(
          `/api/torneos/${encodeURIComponent(slug)}/parejas/handicap/propuesta`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ equipos }), cache: 'no-store' },
          PLAZO_HANDICAP_PAREJAS_MS,
        )
        if (!res.ok) throw new Error(`POST parejas/handicap/propuesta ${res.status}`)
        const lista = (json as { equipos?: Array<{ calculado: number | null }> | null } | null)?.equipos
        hcp = lista == null ? { estado: 'sin-columna' } : { estado: 'listo', valores: equipos.map((_, i) => lista[i]?.calculado ?? null) }
      } catch (err) {
        void captureError(err, { context: 'useHandicapDeEquiposPropuestos.leer', meta: { slug } })
        hcp = { estado: 'error' }
      }
      if (vigente) setLeido({ clave, version, hcp })
    })()
    return () => { vigente = false }
    // `equipos` entra por `clave` (la misma lista serializada): un arreglo nuevo con lo mismo no relee.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, conColumna, slug, clave, version])

  const reintentar = useCallback(() => setVersion((v) => v + 1), [])
  // Lo leído vale solo para estos equipos y esta vuelta: con otros equipos (o tras «Reintentar») se lee de nuevo.
  if (!conColumna) return { hcp: { estado: 'sin-columna' }, reintentar }
  const hcp: HcpDeLosEquipos = leido && leido.clave === clave && leido.version === version ? leido.hcp : { estado: 'leyendo' }
  return { hcp, reintentar }
}

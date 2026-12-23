'use client'

// Los cruces de la llave para la hoja «Iniciar torneo» (ítem «Llave» de la lista de chequeo): sin ellos la hoja no
// sabía si faltaba armarla y solo lo decía el servidor al tocar «Iniciar». Lee el GET de la pestaña Llave y relee
// cuando cambian los grupos o los aprobados (armar crea grupos; borrar a un inscrito de la llave la desarma) y al
// abrir la hoja. Si la lectura falla, `llave` queda undefined: la hoja no afirma nada de la llave y el inicio lo
// valida el servidor igual.

import { useCallback, useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import type { CruceConGrupo } from '@/golf/torneo/llave'

interface Args {
  slug: string
  /** El torneo se juega con llave y no ha empezado: si no, no se lee nada. */
  activo: boolean
  /** Cambia cuando pueden haber cambiado los cruces (ids de los grupos y de los aprobados). */
  firma: string
}

export interface CrucesDeLaLlave {
  /** Para `listaDeChequeoDeInicio({ torneo: { llave } })`; undefined sin llave, sin leer o si la lectura falló. */
  llave: { cruces: readonly CruceConGrupo[] } | undefined
  /** Ya hubo una respuesta (o no hay nada que leer): antes, la hoja espera en «Revisando…». */
  cargada: boolean
  releer: () => Promise<void>
}

export function useCrucesDeLaLlave({ slug, activo, firma }: Args): CrucesDeLaLlave {
  const [llave, setLlave] = useState<CrucesDeLaLlave['llave']>(undefined)
  const [cargada, setCargada] = useState(false)
  const vigente = useRef(0)

  const releer = useCallback(async () => {
    if (!activo) return
    const n = ++vigente.current
    try {
      const res = await fetch(`/api/torneos/${slug}/llave`, { cache: 'no-store' })
      const cuerpo = (await res.json().catch(() => ({}))) as { filas?: CruceConGrupo[] }
      if (n !== vigente.current) return
      setLlave(res.ok && Array.isArray(cuerpo.filas) ? { cruces: cuerpo.filas } : undefined)
    } catch (err) {
      if (n !== vigente.current) return
      void captureError(err, { context: 'organizador.llave.cruces-del-inicio', level: 'warning', meta: { slug } })
      setLlave(undefined)
    }
    setCargada(true)
  }, [activo, slug])

  useEffect(() => { void releer() }, [releer, firma])

  return { llave: activo ? llave : undefined, cargada: !activo || cargada, releer }
}

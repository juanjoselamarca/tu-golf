'use client'

/**
 * src/hooks/en-vivo/useCifraQueCorre.ts
 *
 * Una cifra que corre del valor viejo al nuevo en 1,1 s (ease-out cúbico, `valorQueCorre`). Corre solo cuando la
 * actualización se anima (`animar`, de `useActualizacionEnVivo`) y cambia `version`; si no (abrir, volver a la app,
 * corrección del comité, movimiento reducido), devuelve el valor nuevo tal cual. Sin `requestAnimationFrame`: salta.
 *
 * Fuera de una corrida devuelve SIEMPRE `hasta` (nunca un valor viejo guardado): la cifra en pantalla no puede
 * quedar desfasada del dato.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DURACION_CIFRA_MS, valorQueCorre } from '@/lib/en-vivo/transiciones'
import { movimientoReducido } from './useMovimientoReducido'

const useEfectoDeLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function useCifraQueCorre(hasta: number, { desde, animar, version }: {
  /** Valor antes de la actualización; null = no hay de dónde correr. */
  desde: number | null
  animar: boolean
  version: number
}): number {
  const [corrida, setCorrida] = useState<{ version: number; hasta: number; valor: number } | null>(null)
  const versionVista = useRef(version)
  // Layout: el primer cuadro de la nueva versión ya muestra el valor viejo (sin un parpadeo del nuevo).
  useEfectoDeLayout(() => {
    const nueva = version !== versionVista.current
    versionVista.current = version
    if (!nueva) return
    const corre = animar && desde != null && Number.isFinite(desde) && desde !== hasta && typeof requestAnimationFrame === 'function' && !movimientoReducido()
    if (!corre) { setCorrida(null); return }
    setCorrida({ version, hasta, valor: desde })
  }, [version, animar, desde, hasta])
  useEffect(() => {
    if (!corrida || corrida.version !== version || corrida.valor === corrida.hasta) return
    const { hasta: fin } = corrida
    const inicio = desde ?? fin
    const t0 = performance.now()
    let raf = 0
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / DURACION_CIFRA_MS)
      setCorrida((c) => (c && c.version === version ? { ...c, valor: valorQueCorre(inicio, fin, k) } : c))
      if (k < 1) raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
    // Una corrida por versión: arranca cuando se crea, no con cada cuadro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corrida?.version, version])
  return corrida && corrida.version === version && corrida.hasta === hasta ? corrida.valor : hasta
}

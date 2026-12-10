'use client'

/**
 * src/hooks/en-vivo/useDeslizarFilas.ts
 *
 * Las filas de un leaderboard que cambian de puesto se deslizan a su lugar (450 ms, `TRANSICION_DESLIZAR_FILA`;
 * diseño cerrado 10-dic). Técnica FLIP: tras cada render se anota dónde quedó cada fila (`data-fila`, `offsetTop`: no lo mueve el scroll); cuando sube
 * `version` y `activo`, cada fila que se movió arranca desde donde estaba y se desliza a su lugar nuevo.
 *
 * Al terminar no queda ningún `transform` puesto (una fila con transform crea un contexto de apilamiento y rompe
 * menús fijos: canario main-sin-transform). Solo presentación: si el DOM no deja medir, las filas quedan en su lugar.
 */

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { TRANSICION_DESLIZAR_FILA } from '@/lib/en-vivo/transiciones'

const useEfectoDeLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect
/** Un poco más que la transición: después se limpia el estilo. */
const LIMPIAR_MS = 520

/**
 * `habilitado`: la tabla tiene transiciones (hoy, solo el Padre-Hijo). Sin eso no se mide nada: la ficha, el scorer y
 * la ronda libre no pagan el costo. `activo`: esta versión se desliza.
 */
export function useDeslizarFilas(
  contenedor: RefObject<HTMLElement | null>,
  version: number,
  activo: boolean,
  habilitado = true,
): void {
  const lugares = useRef<Map<string, number>>(new Map())
  const versionVista = useRef(version)
  const limpiar = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEfectoDeLayout(() => {
    if (!habilitado) return
    const raiz = contenedor.current
    if (!raiz) return
    try {
      const filas = Array.from(raiz.querySelectorAll<HTMLElement>('[data-fila]'))
      const nueva = version !== versionVista.current
      versionVista.current = version
      const ahora = new Map(filas.map((f) => [f.dataset.fila!, f.offsetTop]))
      if (nueva && activo) {
        const movidas: HTMLElement[] = []
        for (const f of filas) {
          const antes = lugares.current.get(f.dataset.fila!)
          const delta = antes == null ? 0 : antes - ahora.get(f.dataset.fila!)!
          if (!delta || !Number.isFinite(delta)) continue
          f.style.transition = 'none'
          f.style.transform = `translateY(${delta}px)`
          movidas.push(f)
        }
        if (movidas.length > 0) {
          void raiz.getBoundingClientRect() // aplica el punto de partida antes de la transición
          for (const f of movidas) {
            f.style.transition = TRANSICION_DESLIZAR_FILA
            f.style.transform = ''
          }
          if (limpiar.current) clearTimeout(limpiar.current)
          limpiar.current = setTimeout(() => { for (const f of movidas) f.style.transition = '' }, LIMPIAR_MS)
        }
      }
      lugares.current = ahora
    } catch {
      // Solo presentación: sin medir, las filas quedan donde corresponde.
    }
  })

  useEffect(() => () => { if (limpiar.current) clearTimeout(limpiar.current) }, [])
}

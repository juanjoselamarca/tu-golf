'use client'

import { useEffect, useState } from 'react'

/**
 * Cuánto del fondo del layout viewport queda tapado por el teclado virtual.
 *
 * En mobile, cuando se abre el teclado, `visualViewport.height` se achica pero
 * `position: fixed; bottom: 0` se ancla al LAYOUT viewport (no al visual) → el
 * input queda DETRÁS del teclado. La diferencia `innerHeight - (vvHeight +
 * vvOffsetTop)` es exactamente el alto tapado; lo usamos para subir el input.
 *
 * Función PURA (sin `window`) para poder testear la aritmética. Clamp a ≥0:
 * sin teclado la diferencia es ~0 (o levemente negativa por redondeo).
 */
export function computeKeyboardInset(
  innerHeight: number,
  vvHeight: number,
  vvOffsetTop: number,
): number {
  return Math.max(0, Math.round(innerHeight - vvHeight - vvOffsetTop))
}

/**
 * `keyboardInset`: alto (px) que el teclado virtual tapa del fondo de la pantalla.
 * 0 cuando no hay teclado (o el navegador no soporta `visualViewport`).
 *
 * `keyboardOpen` is not `keyboardInset > 0`: to reveal a focused field iOS scrolls the visual viewport down to the
 * bottom of the layout one, so nothing at the bottom is covered although the keyboard is open. It also shrinks
 * `innerHeight`, hence `clientHeight`, and pinch zoom shrinks `height`, hence `scale`.
 *
 * E6a: limpia los listeners en unmount (sin leak). Escucha `resize` Y `scroll`
 * del visualViewport porque iOS dispara `scroll` (no `resize`) al abrir teclado.
 */
export function useVisualViewport(): { keyboardInset: number; keyboardOpen: boolean } {
  const [keyboardInset, setKeyboardInset] = useState(0)
  const [keyboardOpen, setKeyboardOpen] = useState(false)

  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    if (!vv) return

    const update = () => {
      setKeyboardInset(computeKeyboardInset(window.innerHeight, vv.height, vv.offsetTop))
      setKeyboardOpen(computeKeyboardInset(document.documentElement.clientHeight, vv.height * vv.scale, 0) > 1)
    }

    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  return { keyboardInset, keyboardOpen }
}

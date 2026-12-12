'use client'

import { useEffect } from 'react'

/**
 * Blocks pinch and double-tap zoom on the whole screen, sheets included, while the caller is mounted. A page that
 * arrives already zoomed in keeps the pinch until it is back at its size: otherwise there would be no way out.
 */
export function useNoZoom(): void {
  useEffect(() => {
    const root = document.documentElement
    const viewport = window.visualViewport
    const apply = () => { root.toggleAttribute('data-no-zoom', (viewport?.scale ?? 1) <= 1.01) }
    apply()
    viewport?.addEventListener('resize', apply)
    return () => {
      viewport?.removeEventListener('resize', apply)
      root.removeAttribute('data-no-zoom')
    }
  }, [])
}

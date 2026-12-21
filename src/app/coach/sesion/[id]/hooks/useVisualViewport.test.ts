import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { computeKeyboardInset, useVisualViewport } from './useVisualViewport'

describe('computeKeyboardInset — alto tapado por el teclado', () => {
  it('sin teclado (visual == layout) → 0', () => {
    expect(computeKeyboardInset(844, 844, 0)).toBe(0)
  })

  it('teclado abierto achica el visual viewport → inset = diferencia', () => {
    // iPhone 13: layout 844, teclado ~336 → visual 508.
    expect(computeKeyboardInset(844, 508, 0)).toBe(336)
  })

  it('tiene en cuenta offsetTop (pinch-zoom / scroll del visual viewport)', () => {
    expect(computeKeyboardInset(844, 500, 44)).toBe(300)
  })

  it('nunca devuelve negativo (clamp) ante diferencias por redondeo', () => {
    expect(computeKeyboardInset(844, 845, 0)).toBe(0)
    expect(computeKeyboardInset(844, 844, 2)).toBe(0)
  })

  it('redondea sub-píxeles para no producir jitter', () => {
    expect(computeKeyboardInset(844.4, 508.1, 0)).toBe(336)
  })
})

describe('useVisualViewport', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

  const setup = () => {
    const viewport = Object.assign(new EventTarget(), { height: 812, offsetTop: 0, scale: 1 })
    vi.stubGlobal('visualViewport', viewport)
    vi.stubGlobal('innerHeight', 812)
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(812)
    const { result } = renderHook(() => useVisualViewport())
    const change = (innerHeight: number, next: { height: number; offsetTop: number; scale?: number }) => act(() => {
      vi.stubGlobal('innerHeight', innerHeight)
      Object.assign(viewport, next)
      viewport.dispatchEvent(new Event('resize'))
    })
    return { result, change }
  }

  // Measured on an iPhone with the installed app: innerHeight shrinks too and the viewport is scrolled to the bottom.
  it('knows the keyboard is open on iOS, where it covers nothing at the bottom', () => {
    const { result, change } = setup()
    expect(result.current).toEqual({ keyboardInset: 0, keyboardOpen: false })
    change(443, { height: 443, offsetTop: 369 })
    expect(result.current).toEqual({ keyboardInset: 0, keyboardOpen: true })
    change(812, { height: 812, offsetTop: 0 })
    expect(result.current).toEqual({ keyboardInset: 0, keyboardOpen: false })
  })

  it('reports how much the keyboard covers when only the visual viewport shrinks', () => {
    const { result, change } = setup()
    change(812, { height: 443, offsetTop: 0 })
    expect(result.current).toEqual({ keyboardInset: 369, keyboardOpen: true })
  })

  it('does not take pinch zoom for a keyboard', () => {
    const { result, change } = setup()
    change(406, { height: 406, offsetTop: 0, scale: 2 })
    expect(result.current).toEqual({ keyboardInset: 0, keyboardOpen: false })
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { useNoZoom } from './useNoZoom'

const blocked = () => document.documentElement.hasAttribute('data-no-zoom')

function stubViewport(scale: number) {
  const viewport = Object.assign(new EventTarget(), { scale })
  vi.stubGlobal('visualViewport', viewport)
  return (next: number) => { viewport.scale = next; viewport.dispatchEvent(new Event('resize')) }
}

afterEach(() => vi.unstubAllGlobals())

describe('useNoZoom', () => {
  it('blocks the zoom while mounted and gives it back on leaving', () => {
    stubViewport(1)
    const { unmount } = renderHook(() => useNoZoom())
    expect(blocked()).toBe(true)
    unmount()
    expect(blocked()).toBe(false)
  })

  it('lets a page that arrives zoomed in get back to its size, then blocks', () => {
    const zoomTo = stubViewport(2)
    const { unmount } = renderHook(() => useNoZoom())
    expect(blocked()).toBe(false)
    zoomTo(1.5)
    expect(blocked()).toBe(false)
    zoomTo(1)
    expect(blocked()).toBe(true)
    unmount()
    zoomTo(1)
    expect(blocked()).toBe(false)
  })

  it('blocks where visualViewport is missing', () => {
    vi.stubGlobal('visualViewport', undefined)
    const { unmount } = renderHook(() => useNoZoom())
    expect(blocked()).toBe(true)
    unmount()
  })

  it('reaches every element, because scrollable panels restart touch-action', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf-8')
    expect(css).toMatch(/html\[data-no-zoom\], html\[data-no-zoom\] \* \{\s*touch-action: pan-x pan-y !important;\s*\}/)
  })

  it.each([
    'ronda-libre/[codigo]/score/page.tsx',
    'ronda-libre/[codigo]/score-grupo/page.tsx',
    'torneo/[slug]/score/page.tsx',
  ])('is on in the scorer %s', (page) => {
    expect(readFileSync(join(process.cwd(), 'src/app', page), 'utf-8')).toMatch(/^ {2}useNoZoom\(\)$/m)
  })
})

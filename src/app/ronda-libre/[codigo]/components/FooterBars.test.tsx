import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { measureBottomAnchors } from '@/hooks/useBottomAnchors'
import { PieFijo } from './FooterBars'

const withHeight = (height: number) =>
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, window.innerHeight - height, 390, height))

afterEach(() => vi.restoreAllMocks())

describe('PieFijo', () => {
  it('hides the bottom nav it covers, and notices rest on it instead', () => {
    withHeight(76)
    const { container } = render(<PieFijo><a href="/x">Continuar marcando</a></PieFijo>)
    expect(container.querySelector('[data-bottom-anchor="covers-nav"]')).not.toBeNull()
    expect(measureBottomAnchors()).toEqual({ inset: 76, zIndex: 101 })
    expect(readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf-8'))
      .toContain('body:has([data-bottom-anchor="covers-nav"]) [data-navbar="bottom"] { visibility: hidden; }')
  })

  it('leaves the bottom nav alone when there is no bar to show', () => {
    withHeight(0)
    const { container } = render(<PieFijo>{null}</PieFijo>)
    expect(container.querySelector('[data-bottom-anchor]')).toBeNull()
  })
})

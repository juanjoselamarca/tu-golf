// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useAlVolverDesdeBfcache } from './useAlVolverDesdeBfcache'

function pageshow(persisted: boolean) {
  const e = new Event('pageshow') as Event & { persisted: boolean }
  Object.defineProperty(e, 'persisted', { value: persisted })
  window.dispatchEvent(e)
}

describe('useAlVolverDesdeBfcache', () => {
  it('llama solo cuando la página vuelve del bfcache (persisted)', () => {
    const alVolver = vi.fn()
    const { unmount } = renderHook(() => useAlVolverDesdeBfcache(alVolver))
    pageshow(false)
    expect(alVolver).not.toHaveBeenCalled()
    pageshow(true)
    expect(alVolver).toHaveBeenCalledTimes(1)
    unmount()
    pageshow(true)
    expect(alVolver).toHaveBeenCalledTimes(1)
  })

  it('login y register sueltan el «cargando» al volver atrás', () => {
    for (const rel of ['app/login/page.tsx', 'app/register/page.tsx']) {
      const src = fs.readFileSync(path.join(process.cwd(), 'src', rel), 'utf8')
      expect(src, rel).toMatch(/useAlVolverDesdeBfcache\(\(\) => setLoading\(false\)\)/)
    }
  })
})

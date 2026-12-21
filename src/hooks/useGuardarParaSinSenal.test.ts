import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useGuardarParaSinSenal } from './useGuardarParaSinSenal'
import { MENSAJE_GUARDAR_PARA_SIN_SENAL } from '@/lib/pwa/sin-senal'

function conServiceWorker() {
  const postMessage = vi.fn()
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ active: { postMessage } }) } })
  return postMessage
}
const ocultar = (estado: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: estado })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
})

describe('useGuardarParaSinSenal', () => {
  it('al montar pide guardar la página; al ocultarse, solo los archivos; al desmontar, nada más', async () => {
    const postMessage = conServiceWorker()
    const { unmount } = renderHook(() => useGuardarParaSinSenal())
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1))
    expect(postMessage.mock.calls[0][0]).toMatchObject({ type: MENSAJE_GUARDAR_PARA_SIN_SENAL, payload: { url: location.pathname, pagina: true } })
    ocultar('visible')
    ocultar('hidden')
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(2))
    expect(postMessage.mock.calls[1][0].payload.pagina).toBe(false)
    unmount()
    ocultar('hidden')
    await new Promise(r => setTimeout(r, 0))
    expect(postMessage).toHaveBeenCalledTimes(2)
  })
  it('sin service worker no hace nada ni rompe', () => {
    expect(() => renderHook(() => useGuardarParaSinSenal())).not.toThrow()
  })
})

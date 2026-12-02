import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useRefrescoDelCierre, INTERVALO_REFRESCO_CIERRE_MS } from './useRefrescoDelCierre'

afterEach(() => { vi.useRealTimers() })

describe('useRefrescoDelCierre', () => {
  it('en juego revisa cada 30 s y al volver a la pestaña', () => {
    vi.useFakeTimers()
    const revisar = vi.fn()
    renderHook(() => useRefrescoDelCierre(true, revisar))
    vi.advanceTimersByTime(INTERVALO_REFRESCO_CIERRE_MS)
    expect(revisar).toHaveBeenCalledTimes(1)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(revisar).toHaveBeenCalledTimes(2)
  })

  it('fuera de juego no revisa', () => {
    vi.useFakeTimers()
    const revisar = vi.fn()
    renderHook(() => useRefrescoDelCierre(false, revisar))
    vi.advanceTimersByTime(INTERVALO_REFRESCO_CIERRE_MS * 3)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(revisar).not.toHaveBeenCalled()
  })

  it('al desmontar deja de revisar', () => {
    vi.useFakeTimers()
    const revisar = vi.fn()
    const { unmount } = renderHook(() => useRefrescoDelCierre(true, revisar))
    unmount()
    vi.advanceTimersByTime(INTERVALO_REFRESCO_CIERRE_MS * 2)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(revisar).not.toHaveBeenCalled()
  })
})

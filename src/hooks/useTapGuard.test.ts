import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { TAP_COOLDOWN_MS, useTapGuard } from './useTapGuard'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('useTapGuard', () => {
  it('runs a double tap in the same frame once', async () => {
    const { result } = renderHook(() => useTapGuard())
    const action = vi.fn()
    await act(async () => { void result.current(action); void result.current(action) })
    expect(action).toHaveBeenCalledTimes(1)
  })

  it('ignores taps while an async action is running', async () => {
    const { result } = renderHook(() => useTapGuard())
    let finish = () => {}
    const action = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
    let first: Promise<void> = Promise.resolve()
    await act(async () => { first = result.current(action) })
    await act(async () => { vi.advanceTimersByTime(5_000); await result.current(action) })
    expect(action).toHaveBeenCalledTimes(1)
    await act(async () => { finish(); await first })
  })

  it('ignores a tap inside the cooldown and accepts one after it', async () => {
    const { result } = renderHook(() => useTapGuard())
    const action = vi.fn()
    await act(async () => { await result.current(action) })
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS - 1); await result.current(action) })
    expect(action).toHaveBeenCalledTimes(1)
    await act(async () => { vi.advanceTimersByTime(1); await result.current(action) })
    expect(action).toHaveBeenCalledTimes(2)
  })

  it('a failed action releases the guard after the cooldown', async () => {
    const { result } = renderHook(() => useTapGuard())
    const failing = vi.fn(async () => { throw new Error('boom') })
    await act(async () => { await expect(result.current(failing)).rejects.toThrow('boom') })
    const action = vi.fn()
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS); await result.current(action) })
    expect(action).toHaveBeenCalledTimes(1)
  })
})

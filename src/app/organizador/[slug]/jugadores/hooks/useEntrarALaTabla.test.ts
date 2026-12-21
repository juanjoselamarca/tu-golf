import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useEntrarALaTabla } from './useEntrarALaTabla'
import type { PestanaDelPanel } from './usePestanaDelPanel'

describe('useEntrarALaTabla', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.useRealTimers() })

  it('desde el panel a «Inscritos»: cambia de pestaña y lleva a la tabla una sola vez', () => {
    const ancla = document.createElement('div'); ancla.id = 'tabla'; document.body.appendChild(ancla)
    const scroll = vi.fn(); ancla.scrollIntoView = scroll
    const irA = vi.fn()
    const { result, rerender } = renderHook(({ p }: { p: PestanaDelPanel }) => useEntrarALaTabla(p, irA, 'tabla'), { initialProps: { p: 'preparar' } })
    act(() => result.current('inscritos'))
    expect(irA).toHaveBeenCalledWith('inscritos')
    expect(scroll).not.toHaveBeenCalled()
    rerender({ p: 'inscritos' })
    expect(scroll).toHaveBeenCalledTimes(1)
    rerender({ p: 'inscritos' })
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('a otra pestaña no lleva a ninguna tabla', () => {
    const irA = vi.fn()
    const { result } = renderHook(() => useEntrarALaTabla('preparar', irA, 'tabla'))
    act(() => result.current('grupos'))
    expect(irA).toHaveBeenCalledWith('grupos')
  })

  it('si la tabla no aparece en 3 s, no salta a ella más tarde', () => {
    vi.useFakeTimers()
    const irA = vi.fn()
    const { result, rerender } = renderHook(({ p }: { p: PestanaDelPanel }) => useEntrarALaTabla(p, irA, 'tabla'), { initialProps: { p: 'preparar' } })
    act(() => result.current('inscritos'))
    rerender({ p: 'inscritos' })
    act(() => { vi.advanceTimersByTime(3100) })
    const ancla = document.createElement('div'); ancla.id = 'tabla'; document.body.appendChild(ancla)
    const scroll = vi.fn(); ancla.scrollIntoView = scroll
    rerender({ p: 'inscritos' })
    expect(scroll).not.toHaveBeenCalled()
  })
})

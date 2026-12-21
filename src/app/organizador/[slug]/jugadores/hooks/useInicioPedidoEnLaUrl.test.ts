// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

let params = new URLSearchParams()
vi.mock('next/navigation', () => ({ useSearchParams: () => params }))

import { useInicioPedidoEnLaUrl } from './useInicioPedidoEnLaUrl'

describe('useInicioPedidoEnLaUrl («Iniciar» desde el panel del evento)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/organizador/lb-ryder/jugadores?paso=preparar&iniciar=1')
    params = new URLSearchParams(window.location.search)
  })

  it('con ?iniciar=1 y el torneo sin empezar, abre la hoja una vez y limpia la URL', () => {
    const abrir = vi.fn()
    const { rerender } = renderHook(({ s }) => useInicioPedidoEnLaUrl(abrir, s), { initialProps: { s: 'open' } })
    rerender({ s: 'open' })
    expect(abrir).toHaveBeenCalledTimes(1)
    expect(window.location.search).toBe('?paso=preparar')
  })

  it('en borrador también (se puede iniciar sin abrir inscripciones)', () => {
    const abrir = vi.fn()
    renderHook(() => useInicioPedidoEnLaUrl(abrir, 'draft'))
    expect(abrir).toHaveBeenCalledTimes(1)
  })

  it('un torneo ya en juego no abre la hoja: solo limpia la URL', () => {
    const abrir = vi.fn()
    renderHook(() => useInicioPedidoEnLaUrl(abrir, 'in_progress'))
    expect(abrir).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?paso=preparar')
  })

  it('sin el parámetro no hace nada', () => {
    window.history.replaceState(null, '', '/organizador/lb-ryder/jugadores?paso=preparar')
    params = new URLSearchParams(window.location.search)
    const abrir = vi.fn()
    renderHook(() => useInicioPedidoEnLaUrl(abrir, 'open'))
    expect(abrir).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?paso=preparar')
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const replace = vi.fn()
let query = ''
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/organizador/lb-open/jugadores',
  useSearchParams: () => new URLSearchParams(query),
}))

import { pestanaInicial, pestanaVigente, usePestanaDelPanel, PESTANAS_DEL_PANEL } from './usePestanaDelPanel'

describe('pestanaInicial', () => {
  it('abre la pestaña del trabajo que toca según el estado', () => {
    expect(pestanaInicial('draft')).toBe('preparar')
    expect(pestanaInicial('open')).toBe('inscritos')
    expect(pestanaInicial('in_progress')).toBe('en_juego')
    expect(pestanaInicial('closed')).toBe('cierre')
    expect(pestanaInicial('published')).toBe('cierre')
  })

  it('un estado desconocido o vacío abre Preparar', () => {
    expect(pestanaInicial('cancelled')).toBe('preparar')
    expect(pestanaInicial(null)).toBe('preparar')
    expect(pestanaInicial(undefined)).toBe('preparar')
  })
})

describe('pestanaVigente', () => {
  it('la de la URL manda si es válida', () => {
    expect(pestanaVigente('grupos', 'draft')).toBe('grupos')
  })
  it('una pestaña inventada cae a la inicial', () => {
    expect(pestanaVigente('hackeo', 'open')).toBe('inscritos')
    expect(pestanaVigente('', 'in_progress')).toBe('en_juego')
  })
})

describe('usePestanaDelPanel', () => {
  beforeEach(() => { replace.mockClear(); query = '' })

  it('sin ?paso= usa la inicial', () => {
    const { result } = renderHook(() => usePestanaDelPanel('open'))
    expect(result.current.pestana).toBe('inscritos')
  })

  it('cambiar reemplaza la URL, conserva otros parámetros y no mueve el scroll', () => {
    query = 'x=1&paso=preparar'
    const { result } = renderHook(() => usePestanaDelPanel('draft'))
    expect(result.current.pestana).toBe('preparar')
    act(() => result.current.irA('grupos'))
    expect(replace).toHaveBeenCalledWith('/organizador/lb-open/jugadores?x=1&paso=grupos', { scroll: false })
  })

  it('son cinco pestañas en el orden de armar un torneo', () => {
    expect(PESTANAS_DEL_PANEL.map((p) => p.etiqueta)).toEqual(['Preparar', 'Inscritos', 'Grupos', 'En juego', 'Cierre'])
  })
})

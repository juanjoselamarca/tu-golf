import { describe, it, expect } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { panelInicial, useTarjetasDelResumen } from './useTarjetasDelResumen'
import type { PanelFedegolfVM, UltimaRondaVM } from '@/lib/mi-golf/view-models'

const VACIO: UltimaRondaVM = { estado: 'vacio' }
const RONDA = { estado: 'ok' } as UltimaRondaVM
const vinculo = (estado: 'no_vinculado' | 'vinculado'): PanelFedegolfVM => ({
  estado: 'ok',
  vinculo: estado === 'no_vinculado' ? { estado } : { estado, indice: 8.5, ultimoSync: null },
  tarjetas: { estado: 'ok', filas: [] },
  actualizado: null,
})

describe('panelInicial', () => {
  it('con última ronda, la ronda', () => {
    expect(panelInicial(RONDA, vinculo('vinculado'))).toBe('ronda')
  })
  it('sin rondas pero con vínculo FedeGolf, las tarjetas oficiales', () => {
    expect(panelInicial(VACIO, vinculo('vinculado'))).toBe('fedegolf')
  })
  it('sin rondas ni vínculo, la ronda (su estado vacío invita a jugar)', () => {
    expect(panelInicial(VACIO, vinculo('no_vinculado'))).toBe('ronda')
  })
  it('si la ronda no se pudo leer, no se esconde el error detrás de otra pestaña', () => {
    expect(panelInicial({ estado: 'error' }, vinculo('vinculado'))).toBe('ronda')
  })
})

describe('useTarjetasDelResumen', () => {
  it('cambia de panel, abre y cierra el hoyo a hoyo y la lista completa', () => {
    const { result } = renderHook(() => useTarjetasDelResumen(RONDA, vinculo('vinculado')))
    expect(result.current.panel).toBe('ronda')
    act(() => result.current.elegirPanel('fedegolf'))
    expect(result.current.panel).toBe('fedegolf')
    act(() => result.current.alternarHoyos())
    expect(result.current.hoyosAbiertos).toBe(true)
    act(() => result.current.alternarHoyos())
    expect(result.current.hoyosAbiertos).toBe(false)
    act(() => result.current.abrirTodas())
    expect(result.current.todasAbiertas).toBe(true)
    act(() => result.current.cerrarTodas())
    expect(result.current.todasAbiertas).toBe(false)
  })
})

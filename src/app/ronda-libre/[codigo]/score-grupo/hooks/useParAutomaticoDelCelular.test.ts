import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useParAutomaticoDelCelular } from './useParAutomaticoDelCelular'
import type { RondaLibre } from '@/types/ronda'

describe('useParAutomaticoDelCelular', () => {
  it('fuera de «un celular por equipo» (o sin ronda) no restringe nada: los dos undefined', () => {
    const base = { codigo: 'ABC123', teamEquipos: [], equiposDeOtroCelular: [], authUserId: 'u1' }
    const sinModo = renderHook(() => useParAutomaticoDelCelular({ ...base, unCelularPorEquipo: false, ronda: {} as RondaLibre }))
    expect(sinModo.result.current).toEqual({ sinParAutomatico: undefined, noConfirmanElHoyo: undefined })
    const sinRonda = renderHook(() => useParAutomaticoDelCelular({ ...base, unCelularPorEquipo: true, ronda: null }))
    expect(sinRonda.result.current).toEqual({ sinParAutomatico: undefined, noConfirmanElHoyo: undefined })
  })
})

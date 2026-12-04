import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const push = vi.fn()
const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }))

import { destinoSinAbiertas, hoyoMasTemprano, ordenDeMontaje, saleDeLaSalida, useCoordinacionDeLaSalida } from './useCoordinacionDeLaSalida'

describe('salida de la copa: un motor no saca al anotador del otro', () => {
  it('saleDeLaSalida: con otra tarjeta abierta no se sale; la última sí; login siempre', () => {
    expect(saleDeLaSalida(['M3', 'M4'], {}, 'M3', 'cierre')).toBe(false)
    expect(saleDeLaSalida(['M3', 'M4'], { M4: {} }, 'M3', 'cierre')).toBe(true)
    expect(saleDeLaSalida(['M3', 'M4'], {}, 'M3', 'login')).toBe(true)
    expect(saleDeLaSalida(['M3'], {}, 'M3', 'ronda_cerrada')).toBe(true)
  })

  it('finalizar el Match 3 no navega ni toca al Match 4; finalizar el 4 lleva a SU match en la copa', () => {
    push.mockClear()
    const { result } = renderHook(() => useCoordinacionDeLaSalida(['M3', 'M4']))
    act(() => result.current.opcionesDe('M3').navegar!('/torneo/lb/en-vivo?match=g3', { motivo: 'cierre' }))
    expect(push).not.toHaveBeenCalled()
    expect(result.current.cerradas).toEqual({ M3: { motivo: 'cierre', destino: '/torneo/lb/en-vivo?match=g3' } })
    act(() => result.current.opcionesDe('M4').navegar!('/torneo/lb/en-vivo?match=g4', { motivo: 'cierre' }))
    expect(push).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/torneo/lb/en-vivo?match=g4')
  })

  it('el navegar de cada tarjeta es estable (sin efectos que se repitan por render)', () => {
    const { result, rerender } = renderHook(() => useCoordinacionDeLaSalida(['M3', 'M4']))
    const antes = result.current.opcionesDe('M3').navegar
    rerender()
    expect(result.current.opcionesDe('M3').navegar).toBe(antes)
  })

  it('hoyo: abre en el más temprano que falte entre las tarjetas; tras tocar algo, ya no salta', () => {
    const orden = [1, 2, 3, 4, 5, 6, 7, 8, 9]
    const { result } = renderHook(() => useCoordinacionDeLaSalida(['M3', 'M4']))
    act(() => result.current.opcionesDe('M4').hoyo!.sembrar(8, orden))
    act(() => result.current.opcionesDe('M3').hoyo!.sembrar(7, orden))
    expect(result.current.hoyo).toBe(7)
    act(() => result.current.marcarInteraccion())
    act(() => result.current.opcionesDe('M4').hoyo!.sembrar(3, orden))
    expect(result.current.hoyo).toBe(7)
  })

  it('hoyoMasTemprano respeta el orden de juego (salida por el 10)', () => {
    const orden = [10, 11, 12, 13, 14, 15, 16, 17, 18, 1, 2]
    expect(hoyoMasTemprano([{ hoyo: 1, orden }, { hoyo: 18, orden }])).toBe(18)
    expect(hoyoMasTemprano([])).toBeNull()
  })

  it('saleDeLaSalida: una tarjeta «En otro teléfono» o «Sin cargar» no cuenta como abierta', () => {
    expect(saleDeLaSalida(['M3', 'M4'], {}, 'M3', 'cierre', ['M3'])).toBe(true)
    expect(saleDeLaSalida(['M3', 'M4'], {}, 'M3', 'cierre', ['M3', 'M4'])).toBe(false)
  })

  it('destinoSinAbiertas: sin propias abiertas, al match de la que cerró por cierre; si ninguna cerró así, se queda', () => {
    const cerradas = { M3: { motivo: 'cierre' as const, destino: '/torneo/lb/en-vivo?match=g3' } }
    expect(destinoSinAbiertas(['M3', 'M4'], cerradas, [])).toBe('/torneo/lb/en-vivo?match=g3')
    expect(destinoSinAbiertas(['M3', 'M4'], cerradas, ['M4'])).toBeNull()
    expect(destinoSinAbiertas(['M3', 'M4'], cerradas, null)).toBeNull()
    expect(destinoSinAbiertas(['M3', 'M4'], { M3: { motivo: 'borrada', destino: '/' } }, [])).toBeNull()
  })

  it('el Match 3 se cerró y después el 4 pasó a otro teléfono: la pantalla va al match 3 en la copa', () => {
    push.mockClear()
    const { result } = renderHook(() => useCoordinacionDeLaSalida(['M3', 'M4']))
    act(() => result.current.informarAbiertas(['M3', 'M4']))
    act(() => result.current.opcionesDe('M3').navegar!('/torneo/lb/en-vivo?match=g3', { motivo: 'cierre' }))
    expect(push).not.toHaveBeenCalled()
    act(() => result.current.informarAbiertas([]))
    expect(push).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith('/torneo/lb/en-vivo?match=g3')
  })

  it('ordenDeMontaje: la tarjeta que se suma va al final (no remonta a las que están); sin cambios, misma referencia', () => {
    const antes = ['M4']
    expect(ordenDeMontaje(antes, ['M4'])).toBe(antes)
    expect(ordenDeMontaje(antes, ['M3', 'M4'])).toEqual(['M4', 'M3'])
    expect(ordenDeMontaje(['M3', 'M4'], ['M3'])).toEqual(['M3'])
  })
})

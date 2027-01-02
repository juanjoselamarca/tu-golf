// @vitest-environment jsdom
// El cupo y el aviso. Lo que se ve al agregar está en `components/dos-pasos/paso-jugadores.test.tsx`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('./usePlayerSearch', () => ({ usePlayerSearch: () => ({ results: [], searching: false }) }))

import type { SugerenciaDeJugador } from './sugerencias-de-jugador'
import { useAgregarJugadores } from './useAgregarJugadores'
import type { NuevaRonda } from './useNuevaRonda'

const gente = ['Nico', 'Pía', 'Max'].map((nombre): SugerenciaDeJugador => ({
  clave: nombre, nombre, indice: 8, tee: null, perfilId: null, genero: null, origen: 'reciente',
}))
const agregarRivales = vi.fn()

function abrir(formato: string, modo: 'neto' | 'gross' = 'neto') {
  const nueva = {
    creador: { userId: 'u1' }, jugadores: [{ nombre: 'Ana', perfilId: null }], frecuentes: gente,
    form: { formato, modo, rivales: [], tees: 'azul', agregarRivales }, hcpMostrado: () => null, cotizarTee: vi.fn(),
  } as unknown as NuevaRonda
  return renderHook(() => useAgregarJugadores({ nueva, puedeSumar: true })).result
}
const invitar = (r: ReturnType<typeof abrir>, nombre: string) => {
  act(() => r.current.setTexto(nombre))
  let queda: ReturnType<typeof r.current.invitar> = null
  act(() => { queda = r.current.invitar() })
  return queda
}
const entraron = () => agregarRivales.mock.calls[0][0].map((b: { nombre: string }) => b.nombre)

beforeEach(() => { toast.showError.mockReset(); agregarRivales.mockReset().mockReturnValue([]) })

describe('useAgregarJugadores', () => {
  it('cupo 1: el invitado ocupa el único lugar y es el que entra', () => {
    const r = abrir('match_play')
    act(() => r.current.alternar(gente[0]))
    expect(invitar(r, 'Lalo')).toBe('ficha')
    expect(r.current.elegidos.map(e => e.nombre)).toEqual(['Lalo'])
    expect(r.current.textoDeAgregarInvitado).toBe('Agregar a Lalo')
    act(() => { r.current.confirmar() })
    expect(entraron()).toEqual(['Lalo'])
  })

  it('lleno: no entra un invitado más, y los marcados siguen siendo los mismos', () => {
    const r = abrir('stroke_play')
    for (const g of gente) act(() => r.current.alternar(g))
    expect(r.current.lleno).toBe(true)
    expect(invitar(r, 'Lalo')).toBeNull()
    act(() => { r.current.confirmar() })
    expect(entraron()).toEqual(['Nico', 'Pía', 'Max'])
  })

  it('con el invitado en su ficha queda un lugar menos para los demás', () => {
    const r = abrir('stroke_play')
    act(() => r.current.alternar(gente[0]))
    invitar(r, 'Lalo')
    act(() => r.current.alternar(gente[1]))
    act(() => r.current.alternar(gente[2]))
    expect(r.current.elegidos.map(e => e.nombre)).toEqual(['Nico', 'Lalo', 'Pía'])
    expect(r.current.hayInvitado()).toBe(true)
  })

  it('si el formulario rechaza a alguien, se dice quién quedó fuera', () => {
    agregarRivales.mockImplementation((b: unknown[]) => b.slice(1))
    const r = abrir('stroke_play')
    act(() => r.current.alternar(gente[0]))
    act(() => r.current.alternar(gente[1]))
    act(() => { r.current.confirmar() })
    expect(toast.showError).toHaveBeenCalledWith('No caben todos', 'Quedó fuera: Pía.')
  })
})

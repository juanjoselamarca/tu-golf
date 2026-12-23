import { describe, it, expect } from 'vitest'
import { toastDelRetiro } from './retiroEnLaLlave'

const nombre = (id: string) => ({ r: 'Diego Soto' }[id] ?? 'Jugador')

describe('toastDelRetiro', () => {
  it('sin llave: el toast de siempre', () => {
    expect(toastDelRetiro('Jugador retirado (WD)', 'Ana fue marcada.', undefined, nombre)).toEqual({ tipo: 'success', titulo: 'Jugador retirado (WD)', texto: 'Ana fue marcada.' })
  })
  it('adjudicado: el rival pasa por walkover o por retiro', () => {
    expect(toastDelRetiro('WD', 'x', { efecto: 'adjudicado', rival: 'r', decision: 'walkover' }, nombre).texto).toBe('Diego Soto pasa por walkover.')
    expect(toastDelRetiro('DQ', 'x', { efecto: 'adjudicado', rival: 'r', decision: 'retiro' }, nombre).texto).toBe('Diego Soto pasa por retiro.')
  })
  it('espera rival: su próximo rival pasa por walkover', () => {
    expect(toastDelRetiro('WD', 'x', { efecto: 'espera_rival' }, nombre)).toEqual({ tipo: 'success', titulo: 'WD', texto: 'Su próximo rival pasa por walkover.' })
  })
  it('al comité: aviso que lleva a la pestaña Llave', () => {
    expect(toastDelRetiro('WD', 'x', { efecto: 'al_comite' }, nombre)).toEqual({ tipo: 'warning', titulo: 'WD', texto: 'Decide su match en la pestaña Llave.' })
  })
})

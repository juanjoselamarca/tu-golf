import { describe, expect, it } from 'vitest'
import type { FormatoJuego } from '@/golf/core/rules'
import { avisosDeIndice } from './avisos-de-indice'

const ana = { id: 'yo', nombre: 'Ana', esCreador: true, indice: 12.4 }
const nico = { id: 'r1', nombre: 'Nico', esCreador: false, indice: null }
const avisos = (formato: FormatoJuego, jugadores: Parameters<typeof avisosDeIndice>[0]['jugadores'], modo: 'neto' | 'gross' = 'neto') =>
  avisosDeIndice({ formato, modo, jugadores })

describe('avisosDeIndice', () => {
  it('Stroke Play Neto: el que no tiene índice juega gross, y se nombra', () => {
    expect(avisos('stroke_play', [ana, nico])).toEqual([{ id: 'r1', frena: false, texto: 'Nico juega gross.' }])
    expect(avisos('stroke_play', [{ ...ana, indice: null }, { ...nico, indice: 8 }])[0].texto).toBe('Juegas gross.')
  })
  it('Match Play Neto: frena, y con uno solo se nombra', () => {
    expect(avisos('match_play', [ana, nico])).toEqual([{ id: 'r1', frena: true, texto: 'Falta el índice de Nico.' }])
    expect(avisos('match_play', [{ ...ana, indice: null }, { ...nico, indice: 8 }])).toEqual([{ id: 'yo', frena: true, texto: 'Falta tu índice.' }])
  })
  it('varios sin índice son un solo aviso: las filas ya muestran a quiénes les falta; «Poner índice» abre al primero', () => {
    const max = { ...nico, id: 'r2', nombre: 'Max' }
    expect(avisos('match_play', [{ ...ana, indice: null }, nico])).toEqual([{ id: 'yo', frena: true, texto: 'Faltan 2 índices.' }])
    expect(avisos('best_ball', [{ ...ana, indice: null }, nico, max])).toEqual([{ id: 'yo', frena: true, texto: 'Faltan 3 índices.' }])
    expect(avisos('stroke_play', [ana, nico, max])).toEqual([{ id: 'r1', frena: false, texto: '2 juegan gross.' }])
  })
  it('un HCP a mano que se está convirtiendo no es un jugador sin índice', () => {
    expect(avisos('match_play', [ana, { ...nico, hcpManual: 14 }])).toEqual([])
  })
  it('un plus o un índice 0 tienen índice', () => {
    expect(avisos('match_play', [{ ...ana, indice: 0 }, { ...nico, indice: -2 }])).toEqual([])
  })
  it('en gross no se pide', () => {
    expect(avisos('stroke_play', [ana, nico], 'gross')).toEqual([])
  })
})

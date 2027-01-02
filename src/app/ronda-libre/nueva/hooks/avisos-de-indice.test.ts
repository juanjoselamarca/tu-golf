import { describe, expect, it } from 'vitest'
import type { FormatoJuego } from '@/golf/core/rules'
import { avisosDeIndice, frenaElIndice } from './avisos-de-indice'

const ana = { id: 'yo', nombre: 'Ana', esCreador: true, indice: 12.4 }
const nico = { id: 'r1', nombre: 'Nico', esCreador: false, indice: null }
const avisos = (formato: FormatoJuego, jugadores: Parameters<typeof avisosDeIndice>[0]['jugadores'], modo: 'neto' | 'gross' = 'neto') =>
  avisosDeIndice({ formato, modo, jugadores })
const frena = (formato: FormatoJuego, jugadores: Parameters<typeof avisosDeIndice>[0]['jugadores'], modo: 'neto' | 'gross' = 'neto') =>
  frenaElIndice({ formato, modo, jugadores })

describe('avisosDeIndice', () => {
  it('Stroke Play Neto: el que no tiene índice juega gross, y se nombra', () => {
    expect(avisos('stroke_play', [ana, nico])).toEqual([{ id: 'r1', texto: 'Nico juega gross.' }])
    expect(avisos('stroke_play', [{ ...ana, indice: null }, { ...nico, indice: 8 }])[0].texto).toBe('Juegas gross.')
  })
  it('Match Play Neto: frena, y no hay aviso: lo dicen el cuadro «Índice» de su fila y el botón', () => {
    expect([frena('match_play', [ana, nico]), avisos('match_play', [ana, nico])]).toEqual([true, []])
    expect([frena('stroke_play', [{ ...ana, indice: null }]), avisos('stroke_play', [{ ...ana, indice: null }])]).toEqual([true, []])
    expect(frena('stroke_play', [ana, nico])).toBe(false)
  })
  it('varios que juegan gross son un solo aviso; «Poner índice» abre al primero', () => {
    const max = { ...nico, id: 'r2', nombre: 'Max' }
    expect(avisos('stroke_play', [ana, nico, max])).toEqual([{ id: 'r1', texto: '2 juegan gross.' }])
  })
  it('«Poner índice» no abre a quien no tendría HCP en esta carta; si no le sirve a nadie, queda el aviso solo', () => {
    const max = { ...nico, id: 'r2', nombre: 'Max' }
    expect(avisos('stroke_play', [ana, { ...nico, sinHcp: true }, max])).toEqual([{ id: 'r2', texto: '2 juegan gross.' }])
    expect(avisos('stroke_play', [ana, { ...nico, sinHcp: true }])).toEqual([{ id: null, texto: 'Nico juega gross.' }])
  })
  it('un HCP a mano que se está convirtiendo no es un jugador sin índice', () => {
    expect(frena('match_play', [ana, { ...nico, hcpManual: 14 }])).toBe(false)
  })
  it('un plus o un índice 0 tienen índice', () => {
    expect(frena('match_play', [{ ...ana, indice: 0 }, { ...nico, indice: -2 }])).toBe(false)
  })
  it('en gross no se pide', () => {
    expect([frena('match_play', [ana, nico], 'gross'), avisos('stroke_play', [ana, nico], 'gross')]).toEqual([false, []])
  })
})

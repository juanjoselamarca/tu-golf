import { describe, it, expect } from 'vitest'
import { progresoDelEnVivo, quedaAlguienEnCancha, yaSeJuegaAlgunHoyo } from './progreso-en-vivo'

describe('quedaAlguienEnCancha (LB-33)', () => {
  it('3 de 3 parejas terminaron: no se dice que hay gente en cancha', () => {
    expect(quedaAlguienEnCancha(progresoDelEnVivo('scramble', 9, [], [pareja(9), pareja(9), pareja(9)]))).toBe(false)
  })
  it('falta una pareja: sí', () => {
    expect(quedaAlguienEnCancha(progresoDelEnVivo('scramble', 9, [], [pareja(9), pareja(4), pareja(9)]))).toBe(true)
  })
  it('individual con todos en F: no', () => {
    expect(quedaAlguienEnCancha(progresoDelEnVivo('stroke_play', 18, [p(18), p(18)], []))).toBe(false)
  })
  it('sin nadie: no', () => {
    expect(quedaAlguienEnCancha({ completados: 0, total: 0 })).toBe(false)
  })
})

const p = (thru: number) => ({ thru })
const pareja = (thru: number) => ({ thru, players: [{}, {}] })

describe('progresoDelEnVivo (LB-17)', () => {
  it('scramble de 2 parejas (4 jugadores): cuenta parejas, no jugadores', () => {
    const r = progresoDelEnVivo('scramble', 9, [p(0), p(0), p(0), p(0)], [pareja(0), pareja(3)])
    expect(r).toEqual({ completados: 0, total: 2, texto: '0 de 2 parejas terminaron' })
  })

  it('una pareja terminó: singular', () => {
    expect(progresoDelEnVivo('scramble', 9, [], [pareja(9), pareja(5)]).texto).toBe('1 de 2 parejas terminó')
  })

  it('equipos de 4 (best ball): dice equipos', () => {
    const cuatro = (thru: number) => ({ thru, players: [{}, {}, {}, {}] })
    expect(progresoDelEnVivo('best_ball', 18, [], [cuatro(18), cuatro(18), cuatro(2)]).texto)
      .toBe('2 de 3 equipos terminaron')
  })

  it('individual: sigue contando las rondas de los jugadores', () => {
    expect(progresoDelEnVivo('stroke_play', 18, [p(18), p(10), p(0)], []).texto).toBe('1 de 3 rondas completadas')
  })

  it('formato de equipos sin equipos todavía: total 0 (el encabezado no muestra la barra)', () => {
    expect(progresoDelEnVivo('scramble', 9, [p(0), p(0)], []).total).toBe(0)
  })

  it('copa: el match decidido antes del último hoyo (4&3, THRU 6) cuenta como ronda completada', () => {
    const j = (thru: number, group_id: string) => ({ thru, group_id })
    const jugadores = [j(9, 'g1'), j(9, 'g1'), j(6, 'g2'), j(6, 'g2'), j(5, 'g3'), j(5, 'g3')]
    expect(progresoDelEnVivo('match_play', 9, jugadores, [], new Set(['g1', 'g2'])).texto).toBe('4 de 6 rondas completadas')
    // Sin la copa, el THRU solo: el 4&3 quedaba como no terminado.
    expect(progresoDelEnVivo('match_play', 9, jugadores, []).texto).toBe('2 de 6 rondas completadas')
  })
})

describe('progreso de una copa y «Por comenzar» (revisión LB Open, 10-dic)', () => {
  it('en una copa cuenta matches, no jugadores', () => {
    const jugadores = Array.from({ length: 12 }, (_, i) => ({ thru: 0, group_id: `g${i % 6}` }))
    expect(progresoDelEnVivo('match_play', 18, jugadores, [], new Set(), 6).texto).toBe('0 de 6 matches terminaron')
    expect(progresoDelEnVivo('match_play', 18, jugadores, [], new Set(['g1']), 6)).toEqual({ completados: 1, total: 6, texto: '1 de 6 matches terminó' })
  })

  it('sin un hoyo jugado no empezó; con uno, sí', () => {
    expect(yaSeJuegaAlgunHoyo([{ thru: 0 }], [])).toBe(false)
    expect(yaSeJuegaAlgunHoyo([{ thru: 0 }], [{ thru: 1 }])).toBe(true)
    // Copa: basta un match con un hoyo jugado.
    expect(yaSeJuegaAlgunHoyo([], [], { matchesDeLaCopa: [{ jugados: 0 }, { jugados: 2 }] })).toBe(true)
    expect(yaSeJuegaAlgunHoyo([], [], { matchesDeLaCopa: [{ jugados: 0 }] })).toBe(false)
    // Tabla de equipos caída: no se degrada a «Por comenzar» a media ronda.
    expect(yaSeJuegaAlgunHoyo([], [], { tablaDeEquiposCaida: true })).toBe(true)
  })
})

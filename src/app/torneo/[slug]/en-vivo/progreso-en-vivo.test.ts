import { describe, it, expect } from 'vitest'
import { progresoDelEnVivo } from './progreso-en-vivo'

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

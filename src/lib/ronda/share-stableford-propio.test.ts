import { describe, it, expect } from 'vitest'
import { buildShareText } from './share'
import { buildLeaderboard } from './leaderboard'
import { tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import type { RondaLibre } from '@/types/ronda'

const PROPIA = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }

const ronda = (stableford_points?: unknown) => ({
  id: 'r1', codigo: 'ABC123', course_name: 'C.G. Los Leones', holes: 18, hoyo_inicio: 1,
  modo_juego: 'gross', formato_juego: 'stableford', estado: 'en_curso', stableford_points,
  ronda_libre_jugadores: [{ id: 'j1', nombre: 'Jugador 1', user_id: null, handicap_de_inscripcion: false, scores: { '1': 4, '2': 4 }, handicap: 0 }],
}) as unknown as RondaLibre

describe('buildShareText · Stableford con la tabla de la tarjeta', () => {
  const par = { 1: 4, 2: 4 }
  const si = { 1: 1, 2: 2 }
  const texto = (r: RondaLibre) => buildShareText({
    ronda: r, equipos: [], parMap: par, siMap: si, courseHcpMap: {}, isFinished: false,
    leaderboard: buildLeaderboard({
      jugadores: r.ronda_libre_jugadores, holes: r.holes, hoyoInicio: r.hoyo_inicio, parMap: par, siMap: si, courseHcpMap: {},
      modoJuego: r.modo_juego, formatoJuego: r.formato_juego, tablaStableford: tablaStablefordDeLaRonda(r),
    }),
  })
  it('con la tabla propia cuenta sus puntos (2 pares = 6)', () => {
    expect(texto(ronda(PROPIA))).toBe('Jugador 1 lleva 6 pts en C.G. Los Leones — Síguela en vivo')
  })
  it('sin tabla (ronda libre suelta o base sin la columna): la oficial (2 pares = 4)', () => {
    expect(texto(ronda())).toBe('Jugador 1 lleva 4 pts en C.G. Los Leones — Síguela en vivo')
  })
})

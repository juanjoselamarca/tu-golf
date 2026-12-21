/**
 * Amarre de los dos caminos de un torneo Stableford con puntos propios: el mismo hoyo da los mismos puntos
 * - por el TORNEO (`puntajeDeHoyo` con `tablaStablefordDelTorneo`: scorers legacy, firma de `/api/game`, board), y
 * - por la RONDA LIBRE de la tarjeta del grupo (`rondaDeLaTarjetaDelGrupo` copia la tabla al iniciar; el board de la
 *   ronda, el en vivo y el scorer la leen con `tablaStablefordDeLaRonda`).
 * Si uno de los dos cae a la oficial, el organizador ve un número en el torneo y el jugador otro en su tarjeta.
 */
import { describe, it, expect } from 'vitest'
import { puntajeDeHoyo } from '@/golf/core/hole-scoring'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import { tablaStablefordDelTorneo, tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import { rondaDeLaTarjetaDelGrupo } from '@/golf/torneo/tarjeta-del-grupo'
import { buildLeaderboard } from './leaderboard'

const PROPIA = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }

const torneo = (stableford_points: unknown) => ({
  tees: 'blanco', hoyo_inicio: 1, hcp_pct: 100, modo_juego: 'neto', formato_juego: 'stableford', format: 'stableford',
  stableford_points,
})

/** La fila de `rondas_libres` que arma el inicio, ida y vuelta por JSON (lo que devuelve la base). */
function rondaDelGrupo(t: ReturnType<typeof torneo>) {
  const fila = { ...rondaDeLaTarjetaDelGrupo(t, { courseId: 'c1', holeCount: 18 }), formato_juego: 'stableford', modo_juego: 'neto' }
  return JSON.parse(JSON.stringify(fila)) as typeof fila & { stableford_points?: unknown }
}

describe('Stableford propio: torneo y ronda libre dan los mismos puntos', () => {
  // Hoyo 1 par 4, SI 1; HCP 18 → recibe 1 golpe. Gross 4 = birdie neto; gross 7 = doble neto.
  it.each([
    ['birdie neto', 4],
    ['par neto', 5],
    ['bogey neto', 6],
    ['doble neto', 7],
    ['eagle neto', 3],
  ])('%s', (_n, gross) => {
    for (const tabla of [PROPIA, null]) {
      const t = torneo(tabla)
      const porTorneo = puntajeDeHoyo({
        gross, par: 4, courseHandicap: 18, strokeIndex: 1, holeCount: 18,
        formato: { formato_juego: t.formato_juego }, modo: t.modo_juego, tablaStableford: tablaStablefordDelTorneo(t),
      }).puntos
      const ronda = rondaDelGrupo(t)
      const [entrada] = buildLeaderboard({
        jugadores: [{ id: 'j1', nombre: 'Jugador 1', user_id: null, handicap_de_inscripcion: false, scores: { '1': gross }, handicap: 18 }],
        holes: 18, hoyoInicio: 1, parMap: { 1: 4 }, siMap: { 1: 1 }, courseHcpMap: { j1: 18 },
        modoJuego: 'neto', formatoJuego: 'stableford', tablaStableford: tablaStablefordDeLaRonda(ronda),
      })
      expect(entrada.stablefordPts).toBe(porTorneo)
    }
  })

  it('la tabla propia de verdad cambia el número (el amarre no pasa en vacío)', () => {
    const ronda = rondaDelGrupo(torneo(PROPIA))
    expect(tablaStablefordDeLaRonda(ronda)).toEqual(PROPIA)
    const birdie = (tabla: typeof PROPIA | typeof TABLA_STABLEFORD_OFICIAL) => puntajeDeHoyo({
      gross: 4, par: 4, courseHandicap: 18, strokeIndex: 1, holeCount: 18, formato: 'stableford', modo: 'neto', tablaStableford: tabla,
    }).puntos
    expect(birdie(PROPIA)).toBe(5)
    expect(birdie(TABLA_STABLEFORD_OFICIAL)).toBe(3)
  })
})

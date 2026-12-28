// La opción del torneo, de la fila de la base a la tabla y al podio, por los dos caminos que arman el tablero.
// Un torneo anterior ('ultimos_hoyos') y una base sin la columna deben dar lo de siempre: 1, 2 y 3.
import { describe, it, expect } from 'vitest'
import { buildLeaderboardFromRondaLibre } from './build-from-ronda-libre'
import { buildLeaderboardFromLegacy } from './build-from-legacy'
import { buildTeamPodium, computeTournamentResults, podioIndividual, type TeamStandingForPodium } from './compute-tournament-results'
import { computeResumenCards } from './resumen-cards'
import { rankTeamsWithCountback } from './team-tiebreak'
import { desempateDelTorneo, type TorneoConDesempate } from '@/golf/torneo/desempate-del-torneo'
import type { TournamentLeaderboardContext } from './types'
import type { DBPlayer, DBRondaLibreJugador } from '@/app/torneo/[slug]/types'

const suma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
const tarjeta = (base: number, cambios: Record<number, number> = {}) => Array.from({ length: 18 }, (_, i) => cambios[i + 1] ?? base)
// Zoe y Ana, 72 cada una; Zoe cierra con 3 y Ana con 5. Leo, 90.
const TARJETAS: [string, number[]][] = [['Zoe', tarjeta(4, { 1: 5, 18: 3 })], ['Ana', tarjeta(4, { 1: 3, 18: 5 })], ['Leo', tarjeta(5)]]

const ctxDe = (torneo: TorneoConDesempate, modoJuego: 'gross' | 'neto'): TournamentLeaderboardContext => ({
  desempate: desempateDelTorneo(torneo), parTotal: 72, totalHoyos: 18, modoJuego, formatoJuego: 'stroke_play',
  courseHoles: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 })),
})
const caminos = {
  'tarjetas de grupo': (ctx: TournamentLeaderboardContext, tarjetas = TARJETAS) => buildLeaderboardFromRondaLibre(tarjetas.map(([id, xs]) => ({
    id, nombre: id, user_id: null, handicap_de_inscripcion: false, handicap: 0, handicap_index: 0, tees: 'azul', ronda_id: 'r',
    scores: Object.fromEntries(xs.map((x, i) => [String(i + 1), x])),
  }) as DBRondaLibreJugador), ctx),
  'tarjetas del organizador': (ctx: TournamentLeaderboardContext, tarjetas = TARJETAS) => buildLeaderboardFromLegacy(tarjetas.map(([id, xs]) => ({
    id, player_name: id, handicap_at_registration: 0, profiles: null, categories: null,
    rounds: [{ round_number: 1, status: 'closed', total_gross: suma(xs), total_net: suma(xs), total_points: 0,
      hole_scores: xs.map((x, i) => ({ hole_number: i + 1, gross_score: x })) }],
  }) as unknown as DBPlayer), ctx, 1),
}

describe.each(Object.entries(caminos))('%s', (_, armar) => {
  describe.each(['gross', 'neto'] as const)('%s', (modo) => {
    const podio = (torneo: TorneoConDesempate) => {
      const { players, playersByGross, playersByNeto } = armar(ctxDe(torneo, modo))
      const r = computeTournamentResults(playersByGross, playersByNeto, 72, null)!
      return {
        tabla: podioIndividual(players, 3, false).map((p) => `${p.etiqueta} ${p.name}`),
        resultados: [r.gross, r.neto].map((v) => v.map((l) => `${l.etiqueta} ${l.name}`)),
      }
    }

    it('queda empate: T1, T1 y 3, en el podio y en los resultados', () => {
      expect(podio({ format: 'stroke_play', desempate: null })).toEqual({
        tabla: ['T1 Ana', 'T1 Zoe', '3 Leo'], resultados: [['T1 Ana', 'T1 Zoe'], ['T1 Ana', 'T1 Zoe']],
      })
    })

    it('torneo anterior y base sin la columna: el desempate de siempre', () => {
      const antes = podio({ format: 'stroke_play', desempate: 'ultimos_hoyos' })
      expect(antes.tabla.map((t) => t.replace(/ \(desempate\)/, ''))).toEqual(['1 Zoe', '2 Ana', '3 Leo'])
      expect(antes.resultados.map((v) => v.map((t) => t.replace(/ \(desempate\)/, '')))).toEqual([['1 Zoe', '2 Ana'], ['1 Zoe', '2 Ana']])
      expect(podio({ format: 'stroke_play', desempate: undefined })).toEqual(antes)
    })
  })
})

describe.each(Object.entries(caminos))('tres empatados en el primer lugar · %s', (_, armar) => {
  it.each(['gross', 'neto'] as const)('%s: los tres salen en los resultados y en el resumen del organizador', (modo) => {
    const conEva: typeof TARJETAS = [...TARJETAS, ['Eva', tarjeta(4)]]
    const { players, playersByGross, playersByNeto } = armar(ctxDe({ format: 'stroke_play', desempate: null }, modo), conEva)
    const r = computeTournamentResults(playersByGross, playersByNeto, 72, null)!
    for (const vista of [r.gross, r.neto]) expect(vista.map((l) => `${l.etiqueta} ${l.name}`)).toEqual(['T1 Ana', 'T1 Eva', 'T1 Zoe'])
    const { mejorGross, mejorNeto } = computeResumenCards(players, playersByGross, playersByNeto, 72)
    for (const mejor of [mejorGross, mejorNeto]) expect(mejor).toMatchObject({ nombres: ['Ana', 'Eva', 'Zoe'], score: 72, enCurso: false })
  })
})

describe('podio por equipos', () => {
  const podio = (torneo: TorneoConDesempate) => {
    const equipos = TARJETAS.map(([id, xs]) => ({
      teamId: id, teamNombre: id, holesPlayed: 18, totalStableford: 0, overUnderGross: suma(xs) - 72, overUnderNeto: suma(xs) - 72, hoyos: xs,
    }))
    const orden = rankTeamsWithCountback(equipos, {
      mode: 'lower_wins', desempate: desempateDelTorneo(torneo), identidad: (t) => ({ id: t.teamId, nombre: t.teamNombre }),
      primaryScore: (t) => t.overUnderGross, holeScores: (t) => t.hoyos, holesPlayed: (t) => t.holesPlayed,
    })
    return buildTeamPodium(orden as unknown as TeamStandingForPodium[], {}, 'gross', 'scramble').map((e) => `${e.etiqueta} ${e.name}`)
  }
  it('T1, T1 y 3 por defecto; 1, 2 y 3 en un torneo anterior o sin la columna', () => {
    expect(podio({ format: 'scramble', desempate: null })).toEqual(['T1 Ana', 'T1 Zoe', '3 Leo'])
    const antes = podio({ format: 'scramble', desempate: 'ultimos_hoyos' })
    expect(antes.map((t) => t.replace(/ \(desempate\)/, ''))).toEqual(['1 Zoe', '2 Ana', '3 Leo'])
    expect(podio({ format: 'scramble', desempate: undefined })).toEqual(antes)
  })
})

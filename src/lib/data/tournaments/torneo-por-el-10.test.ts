// De punta a punta, en memoria: el Padre-Hijo del LB Open (10-dic-2026), scramble de parejas neto a 9 hoyos que sale
// por el 10. Se inicia (gate + hándicap de la pareja con los ratings de la vuelta), se anotan los hoyos 10-18 en el
// orden del scorer, y el board (el MISMO armado de /torneo y /en-vivo, `armarEquiposDelBoard`) muestra neto, «thru»,
// countback sobre 13-18 y el podio del cierre. Regresión: el mismo torneo por el 1 queda idéntico a antes.
import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { armarEquiposDelBoard } from './equipos-del-board'
import { handicapsDeEquipoDelGrupo } from './teamRounds'
import { motivoParaNoIniciar } from './motivo-para-no-iniciar'
import { hoyosDeLaRondaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { hoyoParaRetomar, hoyosDeLaRonda, hoyosDesdeElUno, mitadJugada } from '@/golf/core/hoyos-jugados'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { computeScrambleStandings } from '@/golf/leaderboard/team-standings'
import { computeTeamTournamentResults } from '@/golf/leaderboard/compute-tournament-results'
import { formatThru } from '@/golf/leaderboard/thru'
import { CATALOGO_LEONES, CTX_LEONES, JUEGO_PAREJA_9_24_POR_LA_IDA, JUEGO_PAREJA_9_24_POR_LA_VUELTA } from './__fixtures__/padre-hijo-por-el-10'

const CATALOGO = CATALOGO_LEONES
const PAR = Object.fromEntries(CATALOGO.map((h) => [h.numero, h.par]))
const CTX = CTX_LEONES
const jugador = (indice: number) => ({ handicap_at_registration: indice, tee_id: 'azul' })

/** Supabase falso con lo que lee `fetchScrambleTeams`: grupos del torneo, sus `ronda_equipos` y los nombres. */
function baseFalsa(equipos: Array<{ id: string; nombre: string; ronda: string; scores: Record<string, number>; hcp: { completo: number | null; juego: number | null } }>) {
  const filas: Record<string, unknown[]> = {
    tournament_groups: equipos.map((e) => ({ id: `g-${e.id}`, name: e.nombre, ronda_libre_id: e.ronda })),
    ronda_equipos: equipos.map((e) => ({
      id: e.id, nombre: e.nombre, ronda_id: e.ronda, scores: e.scores,
      handicap_equipo: e.hcp.completo, handicap_equipo_juego: e.hcp.juego,
      ronda_equipo_jugadores: [{ jugador_id: `${e.id}-padre`, orden: 0 }, { jugador_id: `${e.id}-hijo`, orden: 1 }],
    })),
    ronda_libre_jugadores: equipos.flatMap((e) => [
      { id: `${e.id}-padre`, nombre: `Padre ${e.nombre}` },
      { id: `${e.id}-hijo`, nombre: `Hijo ${e.nombre}` },
    ]),
  }
  const respuesta = (t: string) => Promise.resolve({ data: filas[t], error: null })
  return { from: (t: string) => ({ select: () => ({ eq: () => respuesta(t), in: () => respuesta(t) }) }) } as unknown as SupabaseClient
}

/** `status`: el torneo en juego por defecto (el board en vivo, con el neto de la copa: `netoEnVivoRestaElHcpCompleto`). */
async function board(hoyoInicio: number, equipos: Parameters<typeof baseFalsa>[0], status = 'in_progress') {
  const totalHoyos = 9
  const out = await armarEquiposDelBoard(baseFalsa(equipos), {
    tournamentId: 't-padre-hijo',
    formatoReal: 'scramble',
    formato: 'scramble',
    modo: 'neto',
    courseHoles: hoyosDeLaVuelta(CATALOGO, totalHoyos),
    parTotal: parDeLaRondaDelTorneo(CATALOGO, totalHoyos, 71, hoyoInicio),
    totalHoyos,
    hoyoInicio,
    status,
    leerIndices: async () => new Map(),
    porTarjeta: new Map(),
  })
  if (!out) throw new Error('sin tabla de equipos')
  return out
}

/** Golpes de la pareja: par en cada hoyo de `hoyos` salvo los ajustes. */
const tarjeta = (hoyos: readonly number[], ajustes: Record<number, number> = {}) =>
  Object.fromEntries(hoyos.map((h) => [String(h), PAR[h] + (ajustes[h] ?? 0)]))

describe('Padre-Hijo: scramble de parejas neto, 9 hoyos por el 10', () => {
  const hoyos = hoyosDeLaRondaDelTorneo(10, 9, 'scramble')

  it('inicia: el hoyo de salida no frena un scramble de 9', () => {
    const cuatro = ['a', 'b', 'c', 'd'].map((id) => ({ id, user_id: `u-${id}`, player_name: id, profiles: null }))
    const grupos = [
      { name: 'Pareja 1', ronda_libre_id: null, players: [{ player_id: 'a' }, { player_id: 'b' }] },
      { name: 'Pareja 2', ronda_libre_id: null, players: [{ player_id: 'c' }, { player_id: 'd' }] },
    ]
    expect(motivoParaNoIniciar('scramble', cuatro, grupos, null, { holeCount: 9, hoyoInicio: 10 })).toBeNull()
  })

  it('el hándicap de la pareja se mide con el par (35) y los ratings de la vuelta: 9 y 24 → 6 (por la ida daba 5); se muestra ese mismo número (Juanjo 8-dic)', () => {
    const args = { formato: 'scramble', members: [jugador(9), jugador(24)], handicap: null }
    const contexto = { ctx: CTX, holeCount: 9, parDe18Hoyos: 71 }
    // 35 % de (4.5·147/113 + 2.3) + 15 % de (12·147/113 + 2.3) = 5.54 → 6.
    expect(handicapsDeEquipoDelGrupo({ ...args, contexto: { ...contexto, parTotal: parDeLaRondaDelTorneo(CATALOGO, 9, 71, 10), hoyoInicio: 10 } }))
      .toEqual({ completo: JUEGO_PAREJA_9_24_POR_LA_VUELTA, juego: JUEGO_PAREJA_9_24_POR_LA_VUELTA })
    // Lo que daba antes (ida: par 36 y 37.8/137): 4.99 → 5.
    expect(handicapsDeEquipoDelGrupo({ ...args, contexto: { ...contexto, parTotal: parDeLaRondaDelTorneo(CATALOGO, 9, 71), hoyoInicio: 1 } }))
      .toEqual({ completo: JUEGO_PAREJA_9_24_POR_LA_IDA, juego: JUEGO_PAREJA_9_24_POR_LA_IDA })
  })

  it('el scorer va del 10 al 18 y retoma en el primer hoyo sin anotar; con todo anotado queda en el 18 (Finalizar)', () => {
    // La tarjeta del grupo nace con `hoyo_inicio` 10 (#933): el scorer recorre `hoyosDeLaRonda`, el board el mismo set.
    expect(hoyosDeLaRonda(10, 9)).toEqual(hoyos)
    const anotados = new Set([10, 11, 12])
    expect(hoyoParaRetomar(hoyos, (h) => anotados.has(h))).toBe(13)
    expect(hoyoParaRetomar(hoyos, () => true)).toBe(18)
    // Cierre: la tarjeta de 10-18 es la vuelta completa (entra al historial como mitad «back»).
    expect(mitadJugada(hoyos)).toBe('back')
  })

  // Neto en vivo de la copa (Juanjo, 8-dic): resta el hándicap COMPLETO de la pareja desde el primer hoyo jugado.
  const aMitad = [
    // A: thru 5 (10-14), bogey en el 14 → gross +1, recibe 1 → neto E.
    { id: 'a', nombre: 'Los Pérez', ronda: 'r1', scores: tarjeta([10, 11, 12, 13, 14], { 14: 1 }), hcp: { completo: 2, juego: 1 } },
    // B: thru 3 (10-12), birdie en el 11 → gross −1, recibe 1 → neto −2 (por SI, sin su golpe en 10-12, era −1).
    { id: 'b', nombre: 'Los Soto', ronda: 'r2', scores: tarjeta([10, 11, 12], { 11: -1 }), hcp: { completo: 2, juego: 1 } },
    // C: todavía no sale → sin posición, al pie.
    { id: 'c', nombre: 'Los Rojas', ronda: 'r3', scores: {}, hcp: { completo: 0, juego: 0 } },
  ]

  it('a mitad de vuelta: el neto resta el HCP completo de la pareja, «thru» de cada pareja y sin countback entre tarjetas abiertas', async () => {
    const { live, ordenados } = await board(10, aMitad)
    expect(live.map((t) => [t.name, t.vs_par, formatThru(t.thru, 9)])).toEqual([
      ['Los Soto', -2, '3'],
      ['Los Pérez', 0, '5'],
      ['Los Rojas', 0, '—'],
    ])
    expect(ordenados[2].claveEmpate).toBeNull()
  })

  it('torneo cerrado: el neto vuelve a ser el del motor (golpes por SI), aunque una tarjeta quedara abierta', async () => {
    const { live } = await board(10, aMitad, 'closed')
    expect(live.map((t) => [t.name, t.vs_par])).toEqual([
      ['Los Soto', -1],
      ['Los Pérez', 0],
      ['Los Rojas', 0],
    ])
  })

  it('al cierre: empatados en E neto, el countback lee 13-18 y el podio lo respeta', async () => {
    const { ordenados, live, memberNames } = await board(10, [
      // A: +1 en el 10, −1 en el 18 → E. Últimos 6 (13-18): −1.
      { id: 'a', nombre: 'Los Pérez', ronda: 'r1', scores: tarjeta(hoyos, { 10: 1, 18: -1 }), hcp: { completo: 0, juego: 0 } },
      // B: −1 en el 10, +1 en el 13 → E. Últimos 6: +1. Con el countback de la ida (o sin leer 10-18) no se separaban.
      { id: 'b', nombre: 'Los Soto', ronda: 'r2', scores: tarjeta(hoyos, { 10: -1, 13: 1 }), hcp: { completo: 0, juego: 0 } },
    ])
    expect(live.map((t) => [t.name, t.vs_par, formatThru(t.thru, 9), t.team_total])).toEqual([
      ['Los Pérez', 0, 'F', 35],
      ['Los Soto', 0, 'F', 35],
    ])
    expect(ordenados[0].claveEmpate).not.toBe(ordenados[1].claveEmpate)
    const resultados = computeTeamTournamentResults(ordenados, memberNames, 'neto', 'scramble')
    expect(resultados?.teamPodium?.map((p) => [p.etiqueta, p.name, p.members])).toEqual([
      ['1', 'Los Pérez', 'Padre Los Pérez / Hijo Los Pérez'],
      ['2', 'Los Soto', 'Padre Los Soto / Hijo Los Soto'],
    ])
  })
})

describe('regresión: el mismo torneo por el 1 queda idéntico', () => {
  it('board por el 1 = el motor con el filtro viejo (numero ≤ 9) y el par de la ida', async () => {
    const equipos = [
      { id: 'a', nombre: 'Los Pérez', ronda: 'r1', scores: tarjeta(hoyosDesdeElUno(9), { 1: 1, 9: -1 }), hcp: { completo: 6, juego: 3 } },
      { id: 'b', nombre: 'Los Soto', ronda: 'r2', scores: tarjeta([1, 2, 3, 4], { 2: -1 }), hcp: { completo: 2, juego: 1 } },
    ]
    const { ordenados } = await board(1, equipos)
    const viejo = computeScrambleStandings(
      equipos.map((e) => ({ id: e.id, nombre: e.nombre, scores: e.scores, teamHandicap: e.hcp.completo, teamHandicapJuego: e.hcp.juego })),
      CATALOGO.filter((h) => h.numero <= 9),
      36,
      'scramble',
      'neto',
      undefined,
      true, // en juego: el board de la copa muestra el neto en vivo
    )
    expect(parDeLaRondaDelTorneo(CATALOGO, 9, 71, 1)).toBe(36)
    expect(ordenados).toEqual(viejo)
  })

  it('el hándicap de la pareja por el 1 es el de siempre: par de la ida (36) y ratings de la ida', () => {
    const contexto = { ctx: CTX, parTotal: 36, holeCount: 9, parDe18Hoyos: 71, hoyoInicio: 1 as const }
    expect(handicapsDeEquipoDelGrupo({ formato: 'scramble', members: [jugador(9), jugador(24)], handicap: null, contexto }))
      .toEqual({ completo: JUEGO_PAREJA_9_24_POR_LA_IDA, juego: JUEGO_PAREJA_9_24_POR_LA_IDA })
  })
})

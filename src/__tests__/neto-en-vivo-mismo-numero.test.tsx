/**
 * A mitad de vuelta, la misma pareja de una copa de 9 dice el MISMO neto en el tablero del torneo, la tarjeta del
 * scorer, la vista en vivo de la ronda (tabla y cuadro ganador / imagen) y el push. Cada golpe se resta recién al jugar
 * el hoyo donde lo recibe, por SI (Juanjo, 28-dic-2026).
 *
 * La pareja recibe 6, sale por el 10 y va en el 15 con +2 gross: ya jugó 4 de los hoyos donde recibe (los de SI 5, 1,
 * 3 y 2 de la vuelta) → lleva 4 restados, no 6: neto −2.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { armarEquiposDelBoard } from '@/lib/data/tournaments/equipos-del-board'
import { useGrupoScoreboard } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useGrupoScoreboard'
import { TeamLeaderboards } from '@/app/ronda-libre/[codigo]/components/TeamLeaderboards'
import { rankTeams, type Equipo } from '@/lib/ronda/team-ranking'
import { buildTeamRows } from '@/golf/notifications/team-rows'
import { crearHcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import type { HoleData, Jugador, RondaLibre } from '@/types/ronda'

type EntradaDelGwi = ReadonlyArray<{ nombre: string; diff: number; golpesHcpRestantes?: number }>
const gwi = vi.hoisted(() => ({ ultimo: null as null | EntradaDelGwi }))
vi.mock('@/app/ronda-libre/[codigo]/components/GwiScramble', () => ({
  GwiScramble: ({ equipos }: { equipos: EntradaDelGwi }) => { gwi.ultimo = equipos; return null },
}))

afterEach(() => { cleanup(); gwi.ultimo = null })

const ORDEN = [10, 11, 12, 13, 14, 15, 16, 17, 18]
const SI = [5, 1, 7, 3, 9, 2, 8, 4, 6]
const HOYOS = ORDEN.map((numero, i) => ({ numero, par: 4, stroke_index: SI[i] * 2 }))
const parMap = Object.fromEntries(HOYOS.map((h) => [h.numero, h.par]))
const siMap = Object.fromEntries(HOYOS.map((h) => [h.numero, h.stroke_index]))
const A_MITAD = { '10': 5, '11': 4, '12': 5, '13': 4, '14': 4, '15': 4 }
const TERMINADA = { ...A_MITAD, '16': 4, '17': 4, '18': 4 }

const pareja = (scores: Record<string, number>, nombre = 'Los Soto'): Equipo => ({
  id: nombre, nombre, handicap_equipo: 6, handicap_equipo_juego: 6, handicap_origen: 'club', jugadorIds: [], scores,
})
const RONDA = {
  id: 'r1', codigo: 'COPA1', course_name: 'C.G. Los Leones', course_id: 'c1', tees: 'azul', holes: 9, hoyo_inicio: 10,
  fecha: '2026-12-10', estado: 'en_curso', modo_juego: 'neto', formato_juego: 'scramble',
  ronda_libre_jugadores: [{ id: 'j1', nombre: 'Juan', user_id: 'u1', handicap: null, tees: null, scores: {} }],
} as unknown as RondaLibre

type Formato = 'scramble' | 'foursome'

async function netoDelTablero(e: Equipo, formato: Formato = 'scramble'): Promise<number> {
  const filas: Record<string, unknown[]> = {
    tournament_groups: [{ id: 'g1', name: e.nombre, ronda_libre_id: 'r1' }],
    ronda_equipos: [{ id: e.id, nombre: e.nombre, ronda_id: 'r1', scores: e.scores, handicap_equipo: 6, handicap_equipo_juego: 6, ronda_equipo_jugadores: [] }],
    ronda_libre_jugadores: [],
  }
  const respuesta = (t: string) => Promise.resolve({ data: filas[t], error: null })
  const base = { from: (t: string) => ({ select: () => ({ eq: () => respuesta(t), in: () => respuesta(t) }) }) } as unknown as SupabaseClient
  const out = await armarEquiposDelBoard(base, {
    tournamentId: 't1', formatoReal: formato, formato, modo: 'neto', courseHoles: HOYOS as never, desempate: 'ultimos_hoyos', parTotal: 36,
    totalHoyos: 9, hoyoInicio: 10, status: 'in_progress', leerIndices: async () => new Map(), porTarjeta: new Map(),
  })
  return out!.live[0].vs_par
}

function netoDelScorer(e: Equipo, formato: Formato = 'scramble'): number | undefined {
  const { result } = renderHook(() => useGrupoScoreboard({
    ronda: { holes: 9, modo_juego: 'neto', formato_juego: formato } as never,
    jugadores: [] as unknown as Jugador[], scores: {}, parMap,
    holeDataMap: Object.fromEntries(HOYOS.map((h) => [h.numero, { ...h, yardaje: null }])) as Record<number, HoleData>,
    playerHcp: {}, equipos: [e] as never, ordenHoyos: ORDEN, currentHole: 15, isLastHole: false, matchResult: null,
  }))
  return result.current.totalesDeEquipo(e.id)?.overUnderNeto
}

const netoDelCuadro = (e: Equipo, formato: Formato = 'scramble') => rankTeams({
  equipos: [e], jugadores: [], parMap, siMap, courseHcpMap: {}, holes: 9, hoyoInicio: 10, formato, modo: 'neto',
})[0].diff

const netoDelPush = (e: Equipo, formato: Formato = 'scramble') => buildTeamRows({ equipos: [e], holes: HOYOS, formato, modo: 'neto' })[0].netVsPar

const pintar = (equipos: Equipo[], enVivo = false) => render(
  <TeamLeaderboards
    ronda={RONDA} equipos={equipos} parMap={parMap} siMap={siMap} courseHcpMap={{}}
    hcpAMostrar={crearHcpAMostrar(RONDA.ronda_libre_jugadores, {}, [], 'todos')}
    fechaDisplay="10 dic" expandedTeam={null} onToggleTeam={() => {}} enVivo={enVivo}
  />,
)

describe('neto a mitad de vuelta: un solo número en toda la app', () => {
  it.each(['scramble', 'foursome'] as const)('%s: recibe 6 y jugó 4 de esos hoyos, −2 en tablero, scorer, cuadro ganador y push', async (f) => {
    const e = pareja(A_MITAD)
    expect({ tablero: await netoDelTablero(e, f), scorer: netoDelScorer(e, f), cuadro: netoDelCuadro(e, f), push: netoDelPush(e, f) })
      .toEqual({ tablero: -2, scorer: -2, cuadro: -2, push: -2 })
  })

  it('la tabla de la vista en vivo de la ronda dice −2 (no −4)', () => {
    pintar([pareja(A_MITAD)])
    expect(screen.queryAllByText(/^[−-]2$/).length).toBeGreaterThan(0)
    expect(screen.queryAllByText(/^[−-]4$/)).toHaveLength(0)
  })

  it('tarjeta terminada: los 6 golpes en todas (+2 − 6 = −4)', async () => {
    const e = pareja(TERMINADA)
    expect({ tablero: await netoDelTablero(e), scorer: netoDelScorer(e), cuadro: netoDelCuadro(e), push: netoDelPush(e) })
      .toEqual({ tablero: -4, scorer: -4, cuadro: -4, push: -4 })
  })

  it('el % de ganar de la ronda parte del mismo neto y suma aparte los 2 golpes que faltan: cada golpe, una vez', () => {
    pintar([pareja(A_MITAD), pareja({ ...A_MITAD, '11': 5 }, 'Los Rojas')], true)
    const soto = gwi.ultimo?.find((x) => x.nombre === 'Los Soto')
    expect(soto).toMatchObject({ diff: -2, golpesHcpRestantes: 2 })
  })
})

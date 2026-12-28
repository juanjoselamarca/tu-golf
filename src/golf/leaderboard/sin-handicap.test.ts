// Sin hándicap se compite solo en gross (decisión de Juanjo, 28-dic-2026). Un índice 0 escrito es un scratch: compite en neto.
// Se comprueba en los dos caminos que arman el tablero de un torneo: tarjetas de grupo y tarjetas del organizador.
import { describe, it, expect } from 'vitest'
import { buildLeaderboardFromRondaLibre } from './build-from-ronda-libre'
import { buildLeaderboardFromLegacy } from './build-from-legacy'
import { computeTournamentResults } from './compute-tournament-results'
import type { TournamentLeaderboardContext } from './types'
import type { DBPlayer, DBRondaLibreJugador } from '@/app/torneo/[slug]/types'

const courseHoles = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
type Formato = TournamentLeaderboardContext['formatoJuego']
const ctx = (formatoJuego: Formato, modoJuego: 'neto' | 'gross' = 'neto'): TournamentLeaderboardContext => ({
  desempate: 'ultimos_hoyos', parTotal: 72, totalHoyos: 18, modoJuego, formatoJuego, courseHoles,
})
const suma = (xs: number[]) => xs.reduce((s, x) => s + x, 0)
/** Par más `sobre` golpes repartidos en los primeros hoyos. */
const tarjeta = (sobre: number) => Array.from({ length: 18 }, (_, i) => 4 + (i < sobre ? 1 : 0))

const libre = (id: string, handicap: number | null, xs: number[]) => ({
  id, nombre: id, user_id: null, handicap_de_inscripcion: true, handicap, handicap_index: handicap,
  tees: 'azul', ronda_id: 'r', scores: Object.fromEntries(xs.map((x, i) => [String(i + 1), x])),
}) as DBRondaLibreJugador
const legacy = (id: string, handicap: number | null, xs: number[]) => ({
  id, player_name: id, handicap_at_registration: handicap, profiles: null, categories: null,
  rounds: xs.length === 0 ? [] : [{
    round_number: 1, status: 'closed', total_gross: suma(xs), total_net: suma(xs) - (handicap ?? 0), total_points: 0,
    hole_scores: xs.map((x, i) => ({ hole_number: i + 1, gross_score: x })),
  }],
}) as unknown as DBPlayer

type Fila = [id: string, handicap: number | null, golpes: number[]]
const CAMINOS = [
  ['tarjetas de grupo', (c: TournamentLeaderboardContext, filas: Fila[]) => buildLeaderboardFromRondaLibre(filas.map((f) => libre(...f)), c)],
  ['tarjetas del organizador', (c: TournamentLeaderboardContext, filas: Fila[]) => buildLeaderboardFromLegacy(filas.map((f) => legacy(...f)), c, 1)],
] as const

// SinH hace el mejor gross de todos (70): con un 0 o un 18 inventado ganaría también el neto.
const SIN: Fila = ['SinH', null, [3, 3, ...tarjeta(0).slice(2)]]
const DIEZ: Fila = ['Diez', 10, tarjeta(12)]
const SCRATCH: Fila = ['Scratch', 0, tarjeta(1)]
const ids = (ps: { id?: string }[]) => ps.map((p) => p.id)

describe.each(CAMINOS)('sin hándicap · %s', (_camino, armar) => {
  it.each(['stroke_play', 'stableford'] as const)('%s neto: al final, sin posición, sin neto ni puntos, con su gross', (formato) => {
    const b = armar(ctx(formato), [SIN, DIEZ, SCRATCH])
    for (const tabla of [b.players, b.playersByNeto]) {
      expect(ids(tabla)).toEqual(['Scratch', 'Diez', 'SinH'])
      const fila = tabla[2]
      expect(fila).toMatchObject({ sinIndice: true, hcp: null, hcpDisplay: null, claveEmpate: null, grossTotal: 70, total: -2 })
      expect(fila.netTotal).toBeUndefined()
      expect(fila.stablefordTotal).toBeUndefined()
      expect(tabla[0].claveEmpate).not.toBeNull()
    }
  })

  it.each(['stroke_play', 'stableford'] as const)('%s neto: entre dos sin hándicap va primero el de menos golpes', (formato) => {
    const { players } = armar(ctx(formato), [['Peor', null, tarjeta(9)], DIEZ, SIN])
    expect(players.map((p) => [p.id, p.total]).slice(1)).toEqual([['SinH', -2], ['Peor', 9]])
  })

  it('un 0 escrito es scratch: tiene neto y posición', () => {
    const { players } = armar(ctx('stroke_play'), [DIEZ, SCRATCH])
    expect(players[0]).toMatchObject({ id: 'Scratch', hcp: 0, netTotal: 73 })
    expect(players[0].sinIndice).toBeUndefined()
    expect(players[0].claveEmpate).not.toBeNull()
  })

  it.each(['stroke_play', 'stableford'] as const)('%s: en la vista gross compite normal y la gana', (formato) => {
    const { playersByGross } = armar(ctx(formato), [DIEZ, SCRATCH, SIN])
    expect(playersByGross[0].id).toBe('SinH')
    expect(playersByGross[0].claveEmpate).not.toBeNull()
  })

  it.each(['stroke_play', 'stableford'] as const)('%s gross: la tabla del torneo no cambia', (formato) => {
    const { players } = armar(ctx(formato, 'gross'), [DIEZ, SCRATCH, SIN])
    expect(ids(players)).toEqual(['SinH', 'Scratch', 'Diez'])
    expect(players.every((p) => p.claveEmpate != null)).toBe(true)
  })

  it('no empata en neto con quien marca su mismo número', () => {
    const { playersByNeto } = armar(ctx('stroke_play'), [['SinH', null, tarjeta(1)], SCRATCH])
    expect(ids(playersByNeto)).toEqual(['Scratch', 'SinH'])
    expect(playersByNeto.map((p) => p.claveEmpate == null)).toEqual([false, true])
  })

  it.each(['stroke_play', 'stableford'] as const)('%s: el podio neto no lo nombra; el gross sí', (formato) => {
    const b = armar(ctx(formato), [SIN, DIEZ, SCRATCH])
    const r = computeTournamentResults(b.playersByGross, b.playersByNeto, 72, null, { porPuntos: formato === 'stableford' })
    expect(r?.gross.map((x) => x.name)).toContain('SinH')
    expect(r?.neto.map((x) => x.name)).toEqual(['Scratch', 'Diez'])
  })

  it('la proyección neta (GWI) no lo cuenta; la gross sí, sin inventarle un índice', () => {
    expect(armar(ctx('stroke_play'), [SIN, DIEZ, SCRATCH]).gwiInputs.map((j) => j.id)).toEqual(['Diez', 'Scratch'])
    const gross = armar(ctx('stroke_play', 'gross'), [SIN, DIEZ]).gwiInputs
    expect(gross.find((j) => j.id === 'SinH')?.handicapIndex).toBeNull()
  })
})

it('tarjetas del organizador: también después de quien no ha salido, y el índice por id lo sigue', () => {
  const { players, playerIdToIndex } = buildLeaderboardFromLegacy(
    [legacy(...SIN), legacy('NoSale', 5, []), legacy(...DIEZ)], ctx('stroke_play'), 1)
  expect(ids(players)).toEqual(['Diez', 'NoSale', 'SinH'])
  expect(players.map((p) => p.pos)).toEqual([1, 2, 3])
  expect(playerIdToIndex).toMatchObject({ Diez: 0, NoSale: 1, SinH: 2 })
})

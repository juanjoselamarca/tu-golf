import { describe, it, expect } from 'vitest'
import { rankEntries, type RankingMode } from './rank-entries'
import { etiquetasPorClaveDeEmpate } from '@/golf/core/posiciones'
import type { LeaderboardEntry } from './types'

function entry(over: Partial<LeaderboardEntry> & { name: string }): LeaderboardEntry {
  return {
    name: over.name,
    handicap: over.handicap ?? 10,
    grossTotal: over.grossTotal ?? 0,
    netTotal: over.netTotal ?? 0,
    stablefordTotal: over.stablefordTotal ?? 0,
    stablefordScores: over.stablefordScores,
    vsPar: over.vsPar ?? 0,
    holesPlayed: over.holesPlayed ?? 18,
    roundsPlayed: over.roundsPlayed,
    cat: over.cat,
    scores: over.scores ?? new Array(18).fill(4),
    status: over.status ?? 'F',
  }
}

describe('rankEntries — canario del dual leaderboard', () => {
  const baseEntries: LeaderboardEntry[] = [
    entry({ name: 'A', handicap: 5,  grossTotal: 75, netTotal: 70, stablefordTotal: 38 }),
    entry({ name: 'B', handicap: 18, grossTotal: 90, netTotal: 72, stablefordTotal: 36 }),
    entry({ name: 'C', handicap: 12, grossTotal: 82, netTotal: 70, stablefordTotal: 39 }),
  ]
  const opts = { desempate: 'ultimos_hoyos' as const, parTotal: 72, formatoJuego: 'stroke_play' as const }

  it('ranking por gross ordena por menor strokes totales', () => {
    const { players } = rankEntries(baseEntries, 'gross', opts)
    expect(players.map((p) => p.name.split(' ')[0])).toEqual(['A', 'C', 'B'])
    expect(players[0].pos).toBe(1)
    expect(players[2].pos).toBe(3)
  })

  it('ranking por neto ordena por menor net total y rompe empates con countback', () => {
    const { players } = rankEntries(baseEntries, 'neto', opts)
    // A y C empatan en net=70 → countback decide quién va primero
    expect(players[0].total).toBeLessThanOrEqual(players[1].total)
    expect(players[1].total).toBeLessThanOrEqual(players[2].total)
    expect(players[2].name.startsWith('B')).toBe(true)
  })

  it('empate en torneo de 9 hoyos usa countback 9h (últimos 6/3/1), no card-off desde el 1', () => {
    // Ambos gross 35 (empate). Card-off desde el hoyo 1 daría B (h1: 3<4).
    // El countback USGA de 9h mira los últimos 6 (h4-9): A=23 < B=24 → A gana.
    const nine = (name: string, scores: number[]) =>
      entry({ name, grossTotal: 35, netTotal: 35, holesPlayed: 9, scores })
    const a = nine('A', [4, 4, 4, 4, 4, 4, 3, 4, 4]) // últimos6 = 23
    const b = nine('B', [3, 4, 4, 4, 4, 4, 4, 4, 4]) // últimos6 = 24
    const { players } = rankEntries([b, a], 'gross', { desempate: 'ultimos_hoyos' as const, parTotal: 36, formatoJuego: 'stroke_play' })
    expect(players[0].name.startsWith('A')).toBe(true)
  })

  it('ranking por stableford ordena por mayor puntos', () => {
    const { players } = rankEntries(baseEntries, 'stableford', opts)
    expect(players.map((p) => p.name.split(' ')[0])).toEqual(['C', 'A', 'B'])
  })

  it('Player.total refleja vsPar para el modo elegido', () => {
    const { players: grossOut } = rankEntries(baseEntries, 'gross', opts)
    expect(grossOut.find((p) => p.name.startsWith('A'))?.total).toBe(3)

    const { players: netoOut } = rankEntries(baseEntries, 'neto', opts)
    expect(netoOut.find((p) => p.name.startsWith('A'))?.total).toBe(-2)
  })

  it('entries vacíos devuelven players y order vacíos', () => {
    const out = rankEntries([], 'gross', opts)
    expect(out.players).toEqual([])
    expect(out.order).toEqual([])
  })

  it('multi-round: usa roundsPlayed del entry para calcular vsPar', () => {
    const multi: LeaderboardEntry[] = [
      entry({ name: 'Multi', netTotal: 145, grossTotal: 160, roundsPlayed: 2 }),
    ]
    const { players } = rankEntries(multi, 'neto', { desempate: 'ultimos_hoyos' as const, parTotal: 72, formatoJuego: 'stroke_play' })
    expect(players[0].total).toBe(1)
  })

  it('jugador sin hoyos jugados tiene vsPar 0 incluso si grossTotal/netTotal son 0', () => {
    const empty: LeaderboardEntry[] = [entry({ name: 'Nuevo', holesPlayed: 0, status: 'live' })]
    const { players } = rankEntries(empty, 'gross', opts)
    expect(players[0].total).toBe(0)
  })

  it.each<[RankingMode]>([['gross'], ['neto'], ['stableford']])(
    'modo %s: cada Player tiene cat heredado o "General" por default',
    (mode) => {
      const withCat: LeaderboardEntry[] = [
        entry({ name: 'Cat1', cat: 'Cat. A' }),
        entry({ name: 'Cat2' }),
      ]
      const { players } = rankEntries(withCat, mode, opts)
      const cat1 = players.find((p) => p.name.startsWith('Cat1'))
      const cat2 = players.find((p) => p.name.startsWith('Cat2'))
      expect(cat1?.cat).toBe('Cat. A')
      expect(cat2?.cat).toBe('General')
    },
  )

  it('stableford-mode usa higher_wins para countback', () => {
    const tied: LeaderboardEntry[] = [
      entry({ name: 'X', stablefordTotal: 36, stablefordScores: [2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2] }),
      entry({ name: 'Y', stablefordTotal: 36, stablefordScores: [1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2] }),
    ]
    const { players } = rankEntries(tied, 'stableford', opts)
    expect(players).toHaveLength(2)
    expect(players[0].total).toBe(36)
  })

  // ── Fixes del code review ─────────────────────────────────────────

  it('order array indexa de vuelta a los entries originales (POST-countback)', () => {
    const { players, order } = rankEntries(baseEntries, 'gross', opts)
    // order[i] es el originalIndex del entry cuyo Player quedó en pos i
    expect(order).toHaveLength(players.length)
    // baseEntries[order[0]] === 'A' (1° gross)
    expect(baseEntries[order[0]].name).toBe('A')
    expect(baseEntries[order[1]].name).toBe('C')
    expect(baseEntries[order[2]].name).toBe('B')
  })

  it('el desempate neto compara el neto por hoyo y el gross el bruto: pueden dar ganadores distintos (#1199)', () => {
    // Mismo total bruto y neto. «Back» cierra mejor en bruto; «Front» recibe sus golpes atrás y cierra mejor en neto.
    const pair: LeaderboardEntry[] = [
      { ...entry({ name: 'Front', grossTotal: 81, netTotal: 72, scores: [...Array(9).fill(4), ...Array(9).fill(5)] }),
        netScores: [...Array(9).fill(5), ...Array(9).fill(3)] },
      { ...entry({ name: 'Back', grossTotal: 81, netTotal: 72, scores: [...Array(9).fill(5), ...Array(9).fill(4)] }),
        netScores: Array(18).fill(4) },
    ]
    expect(rankEntries(pair, 'gross', opts).players[0].name.startsWith('Back')).toBe(true)
    expect(rankEntries(pair, 'neto', opts).players[0].name.startsWith('Front')).toBe(true)
  })

  it('empate en neto sin el neto por hoyo: queda empatado, nunca se desempata con el bruto', () => {
    const pair = [
      entry({ name: 'X', grossTotal: 72, netTotal: 72, scores: Array(18).fill(4) }),
      entry({ name: 'Y', grossTotal: 90, netTotal: 72, scores: Array(18).fill(5) }),
    ]
    const { players } = rankEntries(pair, 'neto', opts)
    expect(players[0].claveEmpate).toBe(players[1].claveEmpate)
    expect(players.map((p) => p.name)).toEqual(['X', 'Y'])
  })

  it('un solo empatado sin su neto completo deja a todos empatados: el hoyo que falta no vale 0 golpes', () => {
    const base = { grossTotal: 72, netTotal: 72, scores: Array(18).fill(4) }
    const conHueco = [...Array(17).fill(4), null]
    for (const netScores of [undefined, conHueco]) {
      const { players } = rankEntries([
        { ...entry({ name: 'X', ...base }), netScores: Array(18).fill(4) },
        { ...entry({ name: 'Y', ...base }), netScores },
      ], 'neto', opts)
      expect(players[0].claveEmpate).toBe(players[1].claveEmpate)
    }
  })

  it('torneo Stableford con vista Gross usa lower_wins countback (fix bug)', () => {
    // Bug previo: cuando formatoJuego === 'stableford', cbMode se forzaba
    // a 'higher_wins' incluso si mode === 'gross'. Resultado: ante empate
    // de strokes, el countback elegía al jugador con MÁS strokes (peor).
    const tied: LeaderboardEntry[] = [
      entry({ name: 'Mejor', grossTotal: 80, scores: [3,3,3,3,3,3,3,3,3,5,5,5,5,5,5,5,5,5] }),
      entry({ name: 'Peor', grossTotal: 80, scores: [5,5,5,5,5,5,5,5,5,3,3,3,3,3,3,3,3,3] }),
    ]
    // En torneo stableford visto en Gross, countback debe ser lower_wins
    // → ganan los últimos 9 con menos strokes → 'Peor' (que en realidad es
    // quien jugó los últimos 9 mejor) gana.
    const stablefordOpts = { desempate: 'ultimos_hoyos' as const, parTotal: 72, formatoJuego: 'stableford' as const }
    const { players } = rankEntries(tied, 'gross', stablefordOpts)
    // Con lower_wins en los últimos 9, gana 'Peor' (3s en últimos 9 = 27 strokes
    // vs 'Mejor' que en últimos 9 tiene 5s = 45 strokes).
    expect(players[0].name.startsWith('Peor')).toBe(true)
  })
})

describe('rankEntries — claveEmpate (posiciones "T2" de las tablas)', () => {
  const opts = { desempate: 'ultimos_hoyos' as const, parTotal: 72, formatoJuego: 'stroke_play' as const }
  const etiquetas = (players: { claveEmpate: string | null }[]) =>
    etiquetasPorClaveDeEmpate(players, (p) => p.claveEmpate)

  it('a mitad de vuelta, mismo score = empate provisorio: T2 y T2 aunque lleven distintos hoyos', () => {
    const { players } = rankEntries([
      { ...entry({ name: 'Líder', grossTotal: 38, holesPlayed: 9, status: 'live', scores: [...new Array(9).fill(4).map((v, i) => (i < 2 ? 5 : v)), ...new Array(9).fill(null)] }), parPlayed: 36 },
      { ...entry({ name: 'Diego', grossTotal: 50, holesPlayed: 9, status: 'live', scores: [...new Array(9).fill(5).map((v, i) => (i === 0 ? 10 : v)), ...new Array(9).fill(null)] }), parPlayed: 36 },
      { ...entry({ name: 'María', grossTotal: 54, holesPlayed: 10, status: 'live', scores: [...new Array(10).fill(5).map((v, i) => (i === 0 ? 9 : v)), ...new Array(8).fill(null)] }), parPlayed: 40 },
      entry({ name: 'Sin salir', grossTotal: 0, holesPlayed: 0, status: 'live', scores: new Array(18).fill(null) }),
    ], 'gross', opts)
    // vs par por hoyos jugados: Líder +2 (9h), Diego +14 (9h), María +14 (10h), el último no jugó.
    expect(players.map((p) => p.total)).toEqual([2, 14, 14, 0])
    expect(etiquetas(players)).toEqual(['1', 'T2', 'T2', null])
  })

  it('con las tarjetas terminadas, el countback separa: sin T entre los que desempató', () => {
    const a = entry({ name: 'A', grossTotal: 72, scores: [4,4,4,4,4,4,4,4,4, 4,4,4,4,4,4,4,4,4] })
    const b = entry({ name: 'B', grossTotal: 72, scores: [3,4,4,4,4,4,4,4,4, 5,4,4,4,4,4,4,4,4] }) // back 9 peor
    const c = entry({ name: 'C', grossTotal: 75 })
    const { players } = rankEntries([b, c, a], 'gross', opts)
    expect(players.map((p) => p.name.split(' ')[0])).toEqual(['A', 'B', 'C'])
    expect(etiquetas(players)).toEqual(['1', '2', '3'])
  })

  it('tarjetas idénticas: el countback no separa y quedan T1', () => {
    const { players } = rankEntries([
      entry({ name: 'A', grossTotal: 72 }),
      entry({ name: 'B', grossTotal: 72 }),
      entry({ name: 'C', grossTotal: 80 }),
    ], 'gross', opts)
    expect(etiquetas(players)).toEqual(['T1', 'T1', '3'])
  })

  it('stableford: empate por puntos', () => {
    const { players } = rankEntries([
      entry({ name: 'A', stablefordTotal: 36, status: 'live', holesPlayed: 14, scores: [...new Array(14).fill(4), ...new Array(4).fill(null)] }),
      entry({ name: 'B', stablefordTotal: 36, status: 'live', holesPlayed: 12, scores: [...new Array(12).fill(4), ...new Array(6).fill(null)] }),
      entry({ name: 'C', stablefordTotal: 40, status: 'live', holesPlayed: 12, scores: [...new Array(12).fill(4), ...new Array(6).fill(null)] }),
    ], 'stableford', opts)
    expect(etiquetas(players)).toEqual(['1', 'T2', 'T2'])
  })

  it('stableford sin puntos por hoyo: no desempata por golpes (antes ganaba quien hizo MÁS)', () => {
    const pocos = entry({ name: 'Pocos', stablefordTotal: 36, scores: new Array(18).fill(4) })
    const muchos = entry({ name: 'Muchos', stablefordTotal: 36, scores: new Array(18).fill(5) })
    const { players } = rankEntries([pocos, muchos], 'stableford', opts)
    expect(players.map((p) => p.name)).toEqual(['Pocos', 'Muchos'])
    expect(etiquetas(players)).toEqual(['T1', 'T1'])
  })

  it('stableford con puntos por hoyo: el countback sí separa (más puntos atrás gana)', () => {
    const a = entry({ name: 'A', stablefordTotal: 36, stablefordScores: [3, ...new Array(17).fill(2)].slice(0, 18) })
    const b = entry({ name: 'B', stablefordTotal: 36, stablefordScores: [...new Array(17).fill(2), 3].slice(0, 18) })
    const { players } = rankEntries([a, b], 'stableford', opts)
    expect(players.map((p) => p.name.split(' ')[0])).toEqual(['B', 'A'])
    expect(etiquetas(players)).toEqual(['1', '2'])
  })
})

// @vitest-environment jsdom
// Con desempatados, cada tablero individual dice cómo se separaron; con empate no hay línea (Juanjo 28-dic-2026).
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import TournamentTabs from '@/components/TournamentTabs'
import IndividualLeaderboard from '@/app/torneo/[slug]/en-vivo/formats/IndividualLeaderboard'
import { rankEntries } from '@/golf/leaderboard/rank-entries'
import type { LeaderboardEntry } from '@/golf/leaderboard/types'
import type { Desempate } from '@/golf/core/desempate'
import { notaDelTablero } from '@/golf/torneo/desempate-del-torneo'

afterEach(cleanup)

const entry = (name: string, scores: number[]): LeaderboardEntry => ({
  id: name, name, handicap: 0, grossTotal: 72, netTotal: 72, stablefordTotal: 0, vsPar: 0, holesPlayed: 18, parPlayed: 72, scores, status: 'F',
})
const pares = new Array(18).fill(4)
const ana = entry('Ana', pares.map((p, i) => (i === 0 ? 5 : i === 17 ? 3 : p)))
const beto = entry('Beto', pares.map((p, i) => (i === 0 ? 3 : i === 17 ? 5 : p)))
const filas = (desempate: Desempate) =>
  rankEntries([beto, ana], 'gross', { parTotal: 72, formatoJuego: 'stroke_play', desempate }).players

describe('la ficha del torneo (TournamentTabs)', () => {
  const pintar = (d: Desempate) => render(
    <TournamentTabs players={filas(d)} groups={[]} modoJuego="gross" totalHoyos={18} isLive={false}
      gwi={{ jugadores: [], results: [] }} playerIdToIndex={{}} formato="stroke_play" />,
  )
  it('desempata: dice cómo', () => {
    pintar('ultimos_hoyos')
    expect(screen.getByTestId('nota-desempate').textContent).toMatch(/^Empate en gross: .*últimos 9, 6 y 3 hoyos/)
  })
  it('queda empate: T1 y T1, sin línea', () => {
    pintar('empate')
    expect(screen.queryByTestId('nota-desempate')).toBeNull()
    expect(screen.getAllByText('T1')).toHaveLength(2)
  })
})

describe('el en vivo (IndividualLeaderboard)', () => {
  const j = (id: string, clave_empate: string) => ({ id, name: id, scores_per_hole: [], gross_total: 80, net_total: 72, vs_par: 0, thru: 18, clave_empate })
  const nota = () => screen.queryByTestId('nota-desempate')?.textContent ?? null
  it('en neto dice que los golpes se restan hoyo a hoyo', () => {
    render(<IndividualLeaderboard format="stroke_play" modo="neto" players={[j('a', '0#0'), j('b', '0#1')]} />)
    expect(nota()).toMatch(/Empate en neto.*Los golpes se restan hoyo a hoyo por stroke index\.$/)
  })
  it('a quien no ve el neto no se le nombra', () => {
    render(<IndividualLeaderboard format="stroke_play" modo="neto" soloBruto players={[j('a', '0#0'), j('b', '0#1')]} />)
    expect(nota()).toMatch(/^Empate en gross/)
    expect(nota()).not.toMatch(/neto|stroke index/)
  })
  it('empatados que comparten clave: sin línea', () => {
    render(<IndividualLeaderboard format="stroke_play" modo="neto" players={[j('a', '0#0'), j('b', '0#0')]} />)
    expect(nota()).toBeNull()
  })
})

describe('notaDelTablero', () => {
  const separados = [{ claveEmpate: '0#0' }, { claveEmpate: '0#1' }]
  it('match play no la lleva; stableford habla de puntos; 9 hoyos, últimos 6 y 3', () => {
    expect(notaDelTablero({ filas: separados, formato: 'match_play', modo: 'neto', holeCount: 18 })).toBeNull()
    expect(notaDelTablero({ filas: separados, formato: 'stableford', modo: 'neto', holeCount: 18 })).toMatch(/^Empate en puntos/)
    expect(notaDelTablero({ filas: separados, formato: 'stroke_play', modo: 'gross', holeCount: 9 })).toMatch(/últimos 6 y 3 hoyos/)
  })
})

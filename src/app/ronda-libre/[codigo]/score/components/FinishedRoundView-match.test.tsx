// Fable #950 P2-g — Fin de ronda de match play neto: los birdies netos salen de los golpes del MATCH (diferencia
// de CH, LB-2), no del CH completo de cada uno. CH 10 vs 5 en 9 hoyos: el de 10 recibe 5, no 10.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FinishedRoundView } from './FinishedRoundView'
import { matchDeLaRonda } from '@/golf/ronda-libre/match-de-la-ronda'
import type { RondaLibre, HoleData } from '@/types/ronda'

vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => children }))

const nueve = <T,>(f: (h: number) => T) => Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, f(i + 1)]))
const parMap = nueve(() => 4) as Record<number, number>
const holeDataMap = nueve((h) => ({ numero: h, par: 4, stroke_index: h, yardaje: null })) as Record<number, HoleData>
const jugadores = [{ id: 'j1', nombre: 'Ana', scores: {} }, { id: 'j2', nombre: 'Beto', scores: {} }]
const ronda = {
  id: 'r1', codigo: 'MATCH', course_name: 'Los Leones', holes: 9, hoyo_inicio: 1, estado: 'finalizada',
  modo_juego: 'neto', formato_juego: 'match_play', ronda_libre_jugadores: jugadores,
} as unknown as RondaLibre

describe('FinishedRoundView — match play neto', () => {
  it('par en los 9 con CH 10 vs 5 → 5 birdies del match (no 9 con el CH completo)', () => {
    const scores = { j1: nueve(() => 4) as Record<number, number>, j2: nueve(() => 4) as Record<number, number> }
    const playerHcp = { j1: 10, j2: 5 }
    const hoyos = Object.values(holeDataMap).map((h) => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index }))
    const matchResult = matchDeLaRonda({ ronda, scoresPorJugador: scores, hoyos, courseHcpPorJugador: playerHcp })
    render(
      <FinishedRoundView
        ronda={ronda} finalScore={{ gross: 36, totalPar: 36 }} historicalRoundId={null} activeJugadorId="j1"
        jugadores={[]} scores={scores} parMap={parMap} playerHcp={playerHcp}
        holeDataMap={holeDataMap} codigo="MATCH" showStableford={false} soloGross={false} totalStableford={0}
        isMatchPlay matchResult={matchResult} onContinueScoring={() => {}}
      />,
    )
    expect(screen.getByText('5 birdies')).toBeTruthy()
  })
})

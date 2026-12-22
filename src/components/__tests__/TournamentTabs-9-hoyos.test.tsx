/**
 * LB Open (inbox 1ec1481c): en un torneo de 9 hoyos la tarjeta desplegada mostraba los 18 del catálogo (nueve en
 * blanco) y repartía los golpes entre 18 hoyos, con otro neto que el de la tabla.
 */
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import TournamentTabs from '@/components/TournamentTabs'
import type { Player } from '@/lib/golf-data'

// SI 1..18 parejo: los hoyos 1-9 tienen los impares.
const catalogo = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i < 9 ? i * 2 + 1 : (i - 9) * 2 + 2 }))

function abrir(hoyos: number, courseHolesByRound?: Map<number, typeof catalogo>, formato: 'stroke_play' | 'match_play' = 'stroke_play') {
  const p: Player = {
    pos: 1, id: 'j1', name: 'Ana', country: 'CL', cat: 'General', hcp: 9, hcpDisplay: 18,
    today: 0, total: 0, holes: hoyos, grossTotal: hoyos * 6, netTotal: hoyos * 6 - 9, stablefordTotal: 0,
    status: 'F', scores: Array.from({ length: hoyos }, () => 6), claveEmpate: '0#0', latestRound: 1,
  }
  const r = render(
    <TournamentTabs players={[p]} groups={[]} modoJuego={formato === 'match_play' ? 'gross' : 'neto'} totalHoyos={hoyos} isLive={false}
      gwi={{ jugadores: [], results: [] }} playerIdToIndex={{}} formato={formato}
      courseHoles={catalogo} courseHolesByRound={courseHolesByRound} />,
  )
  fireEvent.click(r.getAllByText('Ana')[0])
  return r
}

describe('TournamentTabs — tarjeta de un torneo de 9 hoyos', () => {
  it('muestra solo la vuelta jugada, sin la de atrás en blanco', () => {
    const { queryAllByText } = abrir(9)
    expect(queryAllByText('OUT').length).toBeGreaterThan(0)
    expect(queryAllByText('IN')).toEqual([])
  })

  it('con 9 golpes en 9 hoyos el neto de la tarjeta es el de la tabla: 54 − 9 = 45 (el par es 36)', () => {
    // Con los 18 hoyos, 9 golpes caían en los SI 1-9: cinco en la ida → 49.
    const { queryAllByText } = abrir(9)
    expect(queryAllByText('45').length).toBeGreaterThan(0)
    expect(queryAllByText('49')).toEqual([])
  })

  it('también cuando los hoyos vienen del contexto de la ronda', () => {
    const { queryAllByText } = abrir(9, new Map([[1, catalogo]]))
    expect(queryAllByText('IN')).toEqual([])
  })

  it('18 hoyos sigue con las dos vueltas', () => {
    expect(abrir(18).queryAllByText('IN').length).toBeGreaterThan(0)
  })

  it('match play: en bruto, sin neto individual que contradiga los golpes del match', () => {
    const { queryAllByText } = abrir(9, undefined, 'match_play')
    expect(queryAllByText('54').length).toBeGreaterThan(0)
    expect(queryAllByText('45')).toEqual([])
  })
})

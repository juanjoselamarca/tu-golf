// La tarjeta desplegada del board del torneo cuenta con la tabla Stableford del torneo: el total de la tarjeta tiene
// que ser el de la fila (que el motor ya calculó con esa tabla). Un hoyo: birdie en un par 4, Stableford gross.
import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import TournamentTabs from '@/components/TournamentTabs'
import type { Player } from '@/lib/golf-data'

const HOYOS = [{ numero: 1, par: 4, stroke_index: 1 }]
const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }

function tarjeta(tabla?: typeof PROPIA) {
  const p: Player = {
    pos: 1, id: 'j1', name: 'Jugador 1', country: 'CL', cat: 'General', hcp: 0, hcpDisplay: 0,
    today: 0, total: 0, holes: 1, grossTotal: 3, netTotal: 3, stablefordTotal: tabla ? 6 : 3,
    status: 'F', scores: [3], claveEmpate: '0#0', latestRound: 1,
  }
  const r = render(
    <TournamentTabs players={[p]} groups={[]} modoJuego="gross" totalHoyos={1} isLive={false}
      gwi={{ jugadores: [], results: [] }} playerIdToIndex={{}} formato="stableford" courseHoles={HOYOS}
      {...(tabla ? { tablaStableford: tabla } : {})} />,
  )
  fireEvent.click(r.getAllByText('Jugador 1')[0])
  return r.container.textContent ?? ''
}

describe('TournamentTabs — tarjeta con la tabla Stableford del torneo', () => {
  it('con puntos propios la tarjeta dice 6 (no los 3 de la oficial)', () => {
    const t = tarjeta(PROPIA)
    expect(t).toContain('6pts')
    expect(t).not.toContain('3pts')
  })
  it('sin tabla, la oficial', () => {
    expect(tarjeta()).toContain('3pts')
  })
})

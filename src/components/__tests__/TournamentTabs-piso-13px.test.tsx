/**
 * DESIGN.md §4: piso absoluto 13 px. La tabla de la ficha del torneo (/torneo/<slug>) iba con los encabezados
 * POS · JUGADOR · HCP · THRU · SCORE en 10 px y POS, HCP y THRU de cada fila en 12 px (qa-design 9-dic, LB Ryder a 390 px).
 */
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import TournamentTabs from '@/components/TournamentTabs'
import type { Player } from '@/lib/golf-data'

const jugador = (id: string, name: string, holes: number): Player => ({
  pos: 1, id, name, country: 'CL', cat: 'General', hcp: 9, hcpDisplay: 18,
  today: 0, total: 0, holes, grossTotal: holes * 5, netTotal: holes * 5 - 9, stablefordTotal: 0,
  status: holes === 9 ? 'F' : 'live', scores: Array.from({ length: holes }, () => 5), claveEmpate: '0#0', latestRound: 1,
})

describe('TournamentTabs — piso de 13 px (DESIGN.md §4)', () => {
  it('encabezados y celdas de la tabla no bajan de 13 px; el Gross/Neto mide 44 px de alto', () => {
    const jugadores = [jugador('a', 'Ana', 9), jugador('b', 'Beto', 4)]
    const { container } = render(
      <TournamentTabs players={jugadores} playersByGross={jugadores} playersByNeto={jugadores} groups={[]} modoJuego="neto" totalHoyos={9}
        isLive gwi={{ jugadores: [], results: [] }} playerIdToIndex={{}} formato="stroke_play" />,
    )
    const bajoElPiso = Array.from(container.querySelectorAll<HTMLElement>('*'))
      .filter((el) => el.style.fontSize && parseFloat(el.style.fontSize) < 13)
      .map((el) => `${el.style.fontSize}: ${el.textContent}`)
    expect(bajoElPiso).toEqual([])
    expect(container.querySelectorAll('button[aria-pressed]').length).toBe(2)
    for (const b of Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]'))) {
      expect(b.style.minHeight).toBe('44px')
    }
  })
})

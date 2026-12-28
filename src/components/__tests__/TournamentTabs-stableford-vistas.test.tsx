// Board público de un Stableford con las dos vistas (Gross y Neto): cada una ordena y ESCRIBE puntos (cabecera
// PUNTOS, número sin signo). Antes, con el toggle, la tabla pasaba a golpes contra el par («SCORE», «+2») y el de
// eagle más cuádruple quedaba bajo el de par, par, bogey. Los rankings salen del motor real (`buildLeaderboardFromRondaLibre`).
import { describe, it, expect } from 'vitest'
import { render, fireEvent, within } from '@testing-library/react'
import TournamentTabs from '@/components/TournamentTabs'
import { buildLeaderboardFromRondaLibre } from '@/golf/leaderboard/build-from-ronda-libre'
import type { DBRondaLibreJugador } from '@/app/torneo/[slug]/types'
import type { TablaStableford } from '@/golf/core/stableford-score'

const HOYOS = [1, 2, 3].map((n) => ({ numero: n, par: 4, stroke_index: n }))
const JUGADORES = [
  { id: 'a', nombre: 'Jugador A', hcp: 0, gross: [2, 8, 4] },
  { id: 'b', nombre: 'Jugador B', hcp: 0, gross: [4, 4, 5] },
  { id: 'c', nombre: 'Jugador C', hcp: 3, gross: [4, 5, 5] },
]
const PROPIA: TablaStableford = { albatross_or_better: 9, eagle: 7, birdie: 5, par: 2, bogey: 0, double_or_worse: -1 }

function board(tabla?: TablaStableford) {
  const jugadores = JUGADORES.map((j) => ({
    id: j.id, nombre: j.nombre, user_id: null, handicap_de_inscripcion: false,
    scores: Object.fromEntries(j.gross.map((g, i) => [String(i + 1), g])), handicap: j.hcp, handicap_index: j.hcp,
    tees: 'azul', ronda_id: 'r1',
  })) as unknown as DBRondaLibreJugador[]
  const out = buildLeaderboardFromRondaLibre(jugadores, {
    desempate: 'ultimos_hoyos', parTotal: 12, totalHoyos: 3, modoJuego: 'gross', formatoJuego: 'stableford', courseHoles: HOYOS,
    ...(tabla ? { tablaStableford: tabla } : {}),
  })
  return render(
    <TournamentTabs players={out.players} playersByGross={out.playersByGross} playersByNeto={out.playersByNeto}
      groups={[]} modoJuego="gross" totalHoyos={3} isLive={false} gwi={{ jugadores: [], results: [] }}
      playerIdToIndex={{}} formato="stableford" courseHoles={HOYOS} {...(tabla ? { tablaStableford: tabla } : {})} />,
  )
}

/** [nombre, celda de score] de cada fila, en orden. */
function filas(r: ReturnType<typeof board>): [string, string][] {
  return ['Jugador A', 'Jugador B', 'Jugador C']
    .map((n) => r.getByText(new RegExp(`^${n}`)))
    .map((el) => {
      const fila = el.parentElement as HTMLElement
      const celdas = Array.from(fila.children).map((c) => c.textContent ?? '')
      return { top: Array.from(fila.parentElement!.parentElement!.children).indexOf(fila.parentElement!), n: el.textContent!.replace(/ \(.*\)$/, ''), score: celdas[celdas.length - 1] }
    })
    .sort((x, y) => x.top - y.top)
    .map(({ n, score }) => [n, score])
}

describe('TournamentTabs — Stableford con vistas Gross y Neto', () => {
  it('oficial, vista Gross: PUNTOS y A (6) sobre B (5) sobre C (4)', () => {
    const r = board()
    expect(r.container.textContent).toContain('PUNTOS')
    expect(r.container.textContent).not.toContain('SCORE')
    expect(filas(r)).toEqual([['Jugador A', '6'], ['Jugador B', '5'], ['Jugador C', '4']])
  })

  it('oficial, vista Neto: puntos con hándicap, C (7) primero', () => {
    const r = board()
    fireEvent.click(within(r.container).getByRole('button', { name: /neto/i }))
    expect(r.container.textContent).toContain('PUNTOS')
    expect(filas(r)).toEqual([['Jugador C', '7'], ['Jugador A', '6'], ['Jugador B', '5']])
  })

  it('tabla propia no lineal: A 8 sobre B 4, y el número es el de la tabla', () => {
    const r = board(PROPIA)
    expect(filas(r)).toEqual([['Jugador A', '8'], ['Jugador B', '4'], ['Jugador C', '2']])
  })
})

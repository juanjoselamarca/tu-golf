// La hoja «Ver ejemplo» pinta el leaderboard REAL con los datos de ejemplo: cada combinación renderiza sin errores y
// muestra a los «Jugador N». La igualdad con el en vivo está en `HojaVerEjemplo.igualdad.test.tsx`.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/organizador/nuevo' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: false, loading: false, tier: 'free', signedIn: true }) }))

import { HojaVerEjemplo, LeaderboardDeEjemplo } from './HojaVerEjemplo'
import type { TournamentConfig, TournamentFormat } from '@/lib/draft/types'

const cat = (id: string, name: string) => ({ id, name, handicap_min: null, handicap_max: null, gender: null, default_tee_color: '' })
const COPA = [cat('a', 'Team Jr.'), cat('b', 'Team Sr.')]

type Cfg = Pick<TournamentConfig, 'format' | 'modo' | 'categories' | 'stableford_config'>
const CASOS: Array<[string, Cfg]> = []
for (const format of ['stroke_play', 'stableford', 'best_ball', 'scramble', 'foursome', 'match_play'] as TournamentFormat[]) {
  for (const modo of ['gross', 'neto'] as const) {
    CASOS.push([`${format} ${modo}`, { format, modo, categories: [] }])
    if (format === 'match_play') CASOS.push([`${format} ${modo} dos equipos`, { format, modo, categories: COPA }])
    if (format === 'stroke_play' || format === 'stableford') CASOS.push([`${format} ${modo} por categorías`, { format, modo, categories: [cat('c', 'Damas')] }])
  }
}

describe('LeaderboardDeEjemplo — cada formato y variante renderiza con los datos de ejemplo', () => {
  it.each(CASOS)('%s', (_n, config) => {
    const errores = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container, unmount } = render(<LeaderboardDeEjemplo config={config} />)
    for (let n = 1; n <= 12; n++) expect(container.textContent).toMatch(new RegExp(`Jugador[ \\u00a0]${n}(?!\\d)`))
    expect(errores).not.toHaveBeenCalled()
    errores.mockRestore()
    unmount()
  })
  it('la copa con los nombres que escribió el organizador', () => {
    const { container } = render(<LeaderboardDeEjemplo config={{ format: 'match_play', modo: 'neto', categories: COPA }} />)
    expect(container.textContent).toContain('Team Jr.')
    expect(container.textContent).toContain('Team Sr.')
  })
})

describe('HojaVerEjemplo', () => {
  it('título, línea de lo elegido, etiqueta «ejemplo» y «Listo» que cierra', () => {
    const onCerrar = vi.fn()
    render(<HojaVerEjemplo abierta onCerrar={onCerrar} config={{ format: 'match_play', modo: 'neto', categories: COPA }} />)
    expect(screen.getByRole('dialog', { name: 'Así lo verán los jugadores' })).toBeTruthy()
    expect(screen.getByText('Match Play · Dos equipos')).toBeTruthy()
    expect(screen.getByText('ejemplo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
    expect(onCerrar).toHaveBeenCalled()
  })
  it('stableford con tabla propia: «Stableford · Neto · puntos propios» y el ejemplo cuenta con esa tabla', () => {
    const oficial = { albatross_or_better: 5, eagle: 4, birdie: 3, par: 2, bogey: 1, double_or_worse: 0 }
    const { unmount } = render(<HojaVerEjemplo abierta onCerrar={() => {}} config={{ format: 'stableford', modo: 'neto', categories: [], stableford_config: { points_table: oficial } }} />)
    const conOficial = screen.getByTestId('ejemplo-leaderboard').textContent
    unmount()
    render(<HojaVerEjemplo abierta onCerrar={() => {}} config={{ format: 'stableford', modo: 'neto', categories: [], stableford_config: { points_table: { ...oficial, par: 1, bogey: 0, birdie: 4, eagle: 6, albatross_or_better: 8, double_or_worse: -1 } } }} />)
    expect(screen.getByText('Stableford · Neto · puntos propios')).toBeTruthy()
    expect(screen.getByTestId('ejemplo-leaderboard').textContent).not.toBe(conOficial)
  })
  it('cerrada no pinta nada', () => {
    render(<HojaVerEjemplo abierta={false} onCerrar={() => {}} config={{ format: 'stroke_play', modo: 'gross', categories: [] }} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

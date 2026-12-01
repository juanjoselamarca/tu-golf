import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: mocks.load, loadTorneoNeto: vi.fn() }))

import { TablaEnVivoDelScorer } from './TablaEnVivoDelScorer'
import type { RondaLibre } from '@/types/ronda'

afterEach(() => { cleanup(); mocks.load.mockReset() })

const pareja = (id: string, vs_par: number, thru: number) => ({
  id, name: id, players: [{ id: `${id}1`, name: `${id} Padre` }, { id: `${id}2`, name: `${id} Hijo` }],
  team_scores_per_hole: [], team_total: 36 + vs_par, vs_par, thru, clave_empate: String(vs_par),
})
const respuesta = (teams: unknown[], extra: Record<string, unknown> = {}) => ({
  status: 'ok', edadSegundos: 0,
  data: { tournament: { id: 't', hole_count: 9 }, players: [], teams, categories: [], groups: [], ...extra },
})
const props = {
  ronda: { id: 'r', ronda_libre_jugadores: [] } as unknown as RondaLibre,
  propios: [], ajenos: [], parMap: { 10: 4 }, holeDataMap: {}, playerHcp: {}, playerDisplayHcp: {},
}

describe('pestaña Leaderboard del scorer en un torneo (LB-15)', () => {
  it('lee /live del torneo y muestra TODAS las parejas, no solo las de su salida', async () => {
    mocks.load.mockResolvedValue(respuesta([pareja('Los A', -2, 5), pareja('Los B', 1, 4), pareja('Los C', 0, 3)]))
    render(<TablaEnVivoDelScorer {...props} torneo={{ slug: 'padre-hijo', nombre: 'Padre-Hijo', grupo: 'Salida 1' }} />)
    await waitFor(() => expect(screen.getAllByText('Los C').length).toBeGreaterThan(0))
    expect(mocks.load).toHaveBeenCalledWith('padre-hijo')
    expect(screen.getAllByText('Los A').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Los B').length).toBeGreaterThan(0)
  })

  it('si /live falla de entrada lo dice (nunca una tabla vacía muda)', async () => {
    mocks.load.mockResolvedValue({ status: 'transient' })
    render(<TablaEnVivoDelScorer {...props} torneo={{ slug: 'x', nombre: 'X', grupo: null }} />)
    await waitFor(() => expect(screen.getByText('No pudimos cargar la tabla del torneo. Reintentando…')).toBeTruthy())
  })

  it('sin torneo (ronda libre) no consulta /live', () => {
    render(<TablaEnVivoDelScorer {...props} torneo={null} />)
    expect(mocks.load).not.toHaveBeenCalled()
  })
})

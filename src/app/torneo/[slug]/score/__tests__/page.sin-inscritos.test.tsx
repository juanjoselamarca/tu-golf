import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

// Dead-end hunter 11-dic-2026: `/torneo/<slug>/score` de un torneo sin inscritos (prod: «Match test», match play
// abierto) mostraba solo «¿Quién eres?» sobre una tarjeta vacía: sin nombres que tocar, sin explicación y sin salida.

vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'copa' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/data/tournaments/scoring', () => ({
  fetchScoringTournament: async () => ({ id: 't1', slug: 'copa', name: 'Copa', status: 'open', total_rounds: 1, courses: null }),
  fetchScoringRoster: async () => [],
  fetchScoringCourseContext: async () => ({ holes: [], tees: [] }),
  fetchTournamentStatus: async () => 'open',
}))
vi.mock('@/lib/data/tournaments/guest-player', () => ({ fetchMiJugadorInvitado: async () => null }))
vi.mock('@/lib/data/tournaments/players', () => ({ fetchJuegaConTarjetasDeGrupo: async () => false }))
vi.mock('../hooks/useRecuperarAccesoInvitado', () => ({
  useRecuperarAccesoInvitado: () => ({ estado: 'listo', mensaje: null, recuperar: async () => {} }),
}))
vi.mock('../hooks/useGuardadoTorneo', () => ({
  useGuardadoTorneo: () => ({
    currentScores: {}, savedHoles: new Set(), isOnline: true, saveStatus: 'idle', saveError: null,
    limpiarSaveError: () => {}, sinAcceso: null, torneoInactivo: false, guardarHoyo: async () => {}, hoyosEnCola: () => 0,
    accesoRecuperado: () => {},
  }),
}))

import PlayerScoringPage from '../page'

afterEach(() => { localStorage.clear() })

describe('scorer de torneo — torneo sin inscritos', () => {
  it('explica que no hay jugadores y lleva a la ficha del torneo, en vez de un «¿Quién eres?» vacío', async () => {
    render(<PlayerScoringPage />)
    await waitFor(() => expect(screen.queryByText('Cargando...')).toBeNull())

    expect(screen.queryByText('¿Quién eres?')).toBeNull()
    expect(screen.getByText(/todavía no tiene jugadores inscritos/i)).toBeTruthy()
    const salida = screen.getByRole('link', { name: 'Ver el torneo' })
    expect(salida.getAttribute('href')).toBe('/torneo/copa')
  })
})

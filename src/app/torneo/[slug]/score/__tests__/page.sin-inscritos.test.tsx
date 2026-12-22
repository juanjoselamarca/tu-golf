import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'

// Dead-end hunter 11-dic-2026: `/torneo/<slug>/score` de un torneo sin inscritos (prod: «Match test», match play
// abierto) mostraba solo «¿Quién eres?» sobre una tarjeta vacía: sin nombres que tocar, sin explicación y sin salida.

vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'copa' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
const roster = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/data/tournaments/scoring', () => ({
  fetchScoringTournament: async () => ({ id: 't1', slug: 'copa', name: 'Copa', status: 'open', total_rounds: 1, courses: null }),
  fetchScoringRoster: roster,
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

afterEach(() => { localStorage.clear(); roster.mockReset() })

const JUGADOR = { id: 'p1', status: 'approved', handicap_at_registration: 12, tee_id: null, categories: null, user_id: null, player_name: 'Ana Pérez', profiles: null, genero: 'F', rounds: [] }

describe('scorer de torneo — torneo sin inscritos', () => {
  it('explica que no hay jugadores y lleva a la ficha del torneo, en vez de un «¿Quién eres?» vacío', async () => {
    roster.mockResolvedValue([])
    render(<PlayerScoringPage />)
    await waitFor(() => expect(screen.queryByText('Cargando...')).toBeNull())

    expect(screen.queryByText('¿Quién eres?')).toBeNull()
    expect(screen.getByText(/todavía no tiene jugadores inscritos/i)).toBeTruthy()
    const salida = screen.getByRole('link', { name: 'Ver el torneo' })
    expect(salida.getAttribute('href')).toBe('/torneo/copa')
  })

  it('«Actualizar» relee el roster: si ya se inscribieron, aparece el selector sin recargar la página', async () => {
    roster.mockResolvedValueOnce([]).mockResolvedValue([JUGADOR])
    render(<PlayerScoringPage />)
    await waitFor(() => expect(screen.getByText(/todavía no tiene jugadores inscritos/i)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    await waitFor(() => expect(screen.getByText('¿Quién eres?')).toBeTruthy())
    expect(screen.queryByText(/todavía no tiene jugadores inscritos/i)).toBeNull()
  })

  it('con jugadores inscritos muestra el selector, no el aviso', async () => {
    roster.mockResolvedValue([JUGADOR])
    render(<PlayerScoringPage />)
    await waitFor(() => expect(screen.getByText('¿Quién eres?')).toBeTruthy())
    expect(screen.queryByText(/todavía no tiene jugadores inscritos/i)).toBeNull()
  })

  it('si la lectura del roster falla no dice «sin inscritos»: ofrece reintentar', async () => {
    roster.mockRejectedValue(new Error('timeout'))
    render(<PlayerScoringPage />)
    await waitFor(() => expect(screen.getByText(/No pudimos cargar el torneo/)).toBeTruthy())
    expect(screen.queryByText(/todavía no tiene jugadores inscritos/i)).toBeNull()
  })
})

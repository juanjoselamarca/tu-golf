import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

// LB-11: en un torneo que juega con tarjetas de grupo, `/torneo/[slug]/score` escribía en `hole_scores`, que el
// leaderboard no lee (y `/api/game` ahora lo rechaza). La pantalla manda al torneo, donde «Anotar» lleva a la
// tarjeta del grupo.

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'padre-hijo' }),
  useRouter: () => ({ replace, push: vi.fn() }),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))
const fetchScoringRoster = vi.fn(async () => [])
vi.mock('@/lib/data/tournaments/scoring', () => ({
  fetchScoringTournament: async () => ({ id: 't1', slug: 'padre-hijo', name: 'Padre-Hijo', status: 'in_progress', total_rounds: 1, courses: null }),
  fetchScoringRoster: () => fetchScoringRoster(),
  fetchScoringCourseContext: async () => ({ holes: [], tees: [] }),
}))
vi.mock('@/lib/data/tournaments/guest-player', () => ({ fetchMiJugadorInvitado: async () => null }))
let porGrupos: boolean | Error = true
vi.mock('@/lib/data/tournaments/players', () => ({
  fetchJuegaConTarjetasDeGrupo: async () => { if (porGrupos instanceof Error) throw porGrupos; return porGrupos },
}))
vi.mock('../hooks/useGuardadoTorneo', () => ({
  useGuardadoTorneo: () => ({
    currentScores: {}, savedHoles: new Set(), isOnline: true, saveStatus: 'idle', saveError: null, limpiarSaveError: () => {},
    sinAcceso: null, torneoInactivo: false, guardarHoyo: async () => {}, hoyosEnCola: () => 0, accesoRecuperado: () => {},
  }),
}))
vi.mock('../hooks/useRecuperarAccesoInvitado', () => ({
  useRecuperarAccesoInvitado: () => ({ estado: 'listo', mensaje: null, recuperar: async () => {} }),
}))

import PlayerScoringPage from '../page'

beforeEach(() => {
  replace.mockClear()
  fetchScoringRoster.mockClear()
  porGrupos = true
})

describe('scorer de torneo — torneo que juega con tarjetas de grupo (LB-11)', () => {
  it('manda al torneo y no carga tarjetas individuales', async () => {
    render(<PlayerScoringPage />)
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/torneo/padre-hijo'))
    expect(fetchScoringRoster).not.toHaveBeenCalled()
  })

  it('torneo sin tarjetas de grupo: se queda y carga el roster', async () => {
    porGrupos = false
    render(<PlayerScoringPage />)
    await waitFor(() => expect(fetchScoringRoster).toHaveBeenCalled())
    expect(replace).not.toHaveBeenCalled()
  })

  it('si no se puede leer cómo juega el torneo, no deja anotar a ciegas: muestra reintentar', async () => {
    porGrupos = new Error('timeout')
    const { findByText } = render(<PlayerScoringPage />)
    expect(await findByText(/No pudimos cargar/i)).toBeTruthy()
    expect(fetchScoringRoster).not.toHaveBeenCalled()
  })
})

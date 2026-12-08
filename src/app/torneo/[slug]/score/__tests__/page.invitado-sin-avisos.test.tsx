import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'

// LB Open 10-dic-2026 (pedido de Juanjo): el scorer de un invitado no muestra avisos que no protejan datos.
// Antes, al guardar el último hoyo, el guardado avisaba "invitado completo" y la página abría el modal
// «¡Ronda completa! Crea tu cuenta gratis…»; y al empezar a anotar salía la hoja «Activa No molestar».

vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'copa' }),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/data/tournaments/scoring', () => ({
  fetchScoringTournament: async () => ({ id: 't1', slug: 'copa', name: 'Copa', status: 'in_progress', total_rounds: 1, courses: null }),
  fetchScoringRoster: async () => [{ id: 'p1', player_name: 'Invitado Uno', handicap_index: 15, status: 'approved' }],
  fetchScoringCourseContext: async () => ({ holes: [], tees: [] }),
  fetchTournamentStatus: async () => 'in_progress',
}))
vi.mock('@/lib/data/tournaments/guest-player', () => ({ fetchMiJugadorInvitado: async () => null }))
vi.mock('@/lib/data/tournaments/players', () => ({ fetchJuegaConTarjetasDeGrupo: async () => false }))
vi.mock('../hooks/useRecuperarAccesoInvitado', () => ({
  useRecuperarAccesoInvitado: () => ({ estado: 'listo', mensaje: null, recuperar: async () => {} }),
}))
// El guardado se reemplaza: se guardan los argumentos con que la página lo arma para disparar, como lo hacía el
// guardado real al completar la tarjeta del invitado, cualquier aviso de "ronda completa" que la página le pase.
let argsGuardado: Record<string, unknown> = {}
vi.mock('../hooks/useGuardadoTorneo', () => ({
  useGuardadoTorneo: (a: Record<string, unknown>) => {
    argsGuardado = a
    return {
      currentScores: { 1: 4, 2: 5, 3: 3 }, savedHoles: new Set([1, 2, 3]), isOnline: true, saveStatus: 'saved', saveError: null,
      limpiarSaveError: () => {}, sinAcceso: null, torneoInactivo: false, guardarHoyo: async () => {}, hoyosEnCola: () => 0,
      accesoRecuperado: () => {},
    }
  },
}))

import PlayerScoringPage from '../page'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gp_guest_id', '22222222-2222-4222-8222-222222222222')
  localStorage.setItem('gp_guest_token', 'tok-invitado')
  argsGuardado = {}
  window.history.replaceState(null, '', '/torneo/copa/score?jugador=p1')
})
afterEach(() => { window.history.replaceState(null, '', '/') })

describe('scorer de torneo — invitado sin avisos de cuenta ni «No molestar»', () => {
  it('al completar su tarjeta no se le ofrece crear cuenta ni se le muestra ninguna hoja', async () => {
    render(<PlayerScoringPage />)
    await waitFor(() => expect(screen.queryByText('Cargando...')).toBeNull())
    // Ancla positiva: la tarjeta del invitado se dibujó (si no, las ausencias de abajo pasarían en vacío).
    expect((await screen.findAllByText(/Invitado Uno/)).length).toBeGreaterThan(0)

    // La página ya no le pide al guardado que avise cuando el invitado completa la tarjeta.
    expect(argsGuardado).not.toHaveProperty('onInvitadoCompleto')
    // Y aunque algo disparara cualquier callback de "completo", no hay modal que abrir.
    await act(async () => {
      for (const [k, v] of Object.entries(argsGuardado)) {
        if (/invitado/i.test(k) && typeof v === 'function') (v as () => void)()
      }
    })

    // La hoja «No molestar» entraba 400 ms después de quedar lista para anotar: se espera de sobra.
    await act(async () => { await new Promise(r => setTimeout(r, 1_000)) })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText(/Crea tu cuenta|Crear cuenta|Regístrate|Unirme gratis/i)).toBeNull()
    expect(screen.queryByText(/No molestar/i)).toBeNull()
    expect(screen.queryByText(/Ronda completa!/)).toBeNull()
  })
})

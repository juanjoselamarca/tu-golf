import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, act, screen, fireEvent } from '@testing-library/react'

// LB Open 02-dic: el inscrito abre el scorer antes del inicio y espera. Antes no se dibuja la tarjeta (podía mostrar
// hoyos, SI o formato equivocados); al iniciar, el torneo pasa a tarjetas de grupo y la pantalla lo lleva DIRECTO a
// la tarjeta de su grupo, no a la ficha a buscarla.

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useParams: () => ({ slug: 'padre-hijo' }),
  useRouter: () => ({ replace, push: vi.fn() }),
}))
const supabase = { auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) } }
vi.mock('@/lib/supabase', () => ({ createClient: () => supabase }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))
let status = 'open'
vi.mock('@/lib/data/tournaments/scoring', () => ({
  fetchScoringTournament: async () => ({ id: 't1', slug: 'padre-hijo', name: 'Padre-Hijo', status, total_rounds: 1, courses: null }),
  fetchScoringRoster: async () => [{ id: 'p1', player_name: 'Juan Pérez', handicap_index: 15, status: 'approved' }],
  fetchScoringCourseContext: async () => ({ holes: [], tees: [] }),
  fetchTournamentStatus: async () => status,
}))
vi.mock('@/lib/data/tournaments/guest-player', () => ({ fetchMiJugadorInvitado: async () => null }))
let porGrupos = false
const fetchScorerDeTarjetaDeGrupo = vi.fn(async (): Promise<string | null> => '/ronda-libre/ABC123/score')
vi.mock('@/lib/data/tournaments/players', () => ({
  fetchJuegaConTarjetasDeGrupo: async () => porGrupos,
  fetchInscripcionDelVisor: async () => ({ id: 'p1', status: 'approved' }),
  fetchScorerDeTarjetaDeGrupo: (...a: unknown[]) => fetchScorerDeTarjetaDeGrupo(...(a as [])),
}))
vi.mock('../hooks/useRondaActivaDelJugador', () => ({
  useRondaActivaDelJugador: () => ({ ctx: null, error: false, retry: () => {}, round: null, sinTarjeta: false }),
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
  fetchScorerDeTarjetaDeGrupo.mockReset().mockResolvedValue('/ronda-libre/ABC123/score')
  status = 'open'
  porGrupos = false
  window.history.replaceState(null, '', '/torneo/padre-hijo/score?jugador=p1')
})
afterEach(() => { window.history.replaceState(null, '', '/') })

async function esperandoConJugador() {
  render(<PlayerScoringPage />)
  expect(await screen.findByTestId('esperando-inicio')).toBeTruthy()
  // Antes del inicio no hay hoyos que escribir.
  expect(document.querySelectorAll('input[type="number"]').length).toBe(0)
}

async function elOrganizadorInicia() {
  status = 'in_progress'
  porGrupos = true
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
}

/**
 * Espera la redirección re-avisando la vuelta a la pestaña en cada reintento: con la máquina cargada, el primer
 * `visibilitychange` puede llegar antes de que el listener esté puesto (o mientras la carga inicial sigue en vuelo) y
 * nadie lo vuelve a disparar — el test quedaba colgado sin que la página fallara (falso rojo del pre-push).
 */
async function esperarRedireccionA(ruta: string) {
  await waitFor(() => {
    if (!replace.mock.calls.some((c) => c[0] === ruta)) document.dispatchEvent(new Event('visibilitychange'))
    expect(replace).toHaveBeenCalledWith(ruta)
  }, { timeout: 10_000, interval: 200 })
}

describe('scorer de torneo — espera del inicio con jugador elegido', () => {
  it('al iniciar con tarjetas de grupo lo lleva directo a la tarjeta de su grupo', async () => {
    await esperandoConJugador()
    await elOrganizadorInicia()
    await esperarRedireccionA('/ronda-libre/ABC123/score')
    expect(fetchScorerDeTarjetaDeGrupo).toHaveBeenCalledWith(supabase, 't1', 'p1')
  })

  it('si su tarjeta de grupo no se resuelve, cae a la ficha (donde «Anotar mi score» lo lleva)', async () => {
    fetchScorerDeTarjetaDeGrupo.mockResolvedValueOnce(null)
    await esperandoConJugador()
    await elOrganizadorInicia()
    await esperarRedireccionA('/torneo/padre-hijo')
    // Con el jugador elegido de verdad (no la vuelta a la ficha por falta de jugador).
    expect(fetchScorerDeTarjetaDeGrupo).toHaveBeenCalledWith(supabase, 't1', 'p1')
  })

  it('si leer su grupo falla, también cae a la ficha (nunca queda colgado)', async () => {
    fetchScorerDeTarjetaDeGrupo.mockRejectedValueOnce(new Error('timeout'))
    await esperandoConJugador()
    await elOrganizadorInicia()
    await esperarRedireccionA('/torneo/padre-hijo')
    expect(fetchScorerDeTarjetaDeGrupo).toHaveBeenCalledWith(supabase, 't1', 'p1')
  })

  it('tocó «Cambiar jugador» antes del inicio: a la ficha, sin buscar la tarjeta de nadie', async () => {
    await esperandoConJugador()
    fireEvent.click(screen.getByRole('button', { name: /Cambiar jugador/ }))
    await elOrganizadorInicia()
    await esperarRedireccionA('/torneo/padre-hijo')
    expect(fetchScorerDeTarjetaDeGrupo).not.toHaveBeenCalled()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const fetchInscripcionDelVisor = vi.fn()
const fetchScorerDeTarjetaDeGrupo = vi.fn()
vi.mock('@/lib/data/tournaments/players', () => ({
  fetchInscripcionDelVisor: (...a: unknown[]) => fetchInscripcionDelVisor(...a),
  fetchScorerDeTarjetaDeGrupo: (...a: unknown[]) => fetchScorerDeTarjetaDeGrupo(...a),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn().mockResolvedValue(undefined) }))

import { destinoTorneoPorGrupos } from './destino-torneo-por-grupos'

let usuario: { id: string } | null = { id: 'u1' }
let errorDeAuth: { message: string } | null = null
const supabase = {
  auth: { getSession: async () => ({ data: { session: usuario ? { user: usuario } : null }, error: errorDeAuth }) },
} as unknown as SupabaseClient
const FICHA = '/torneo/padre-hijo'
const destino = (elegido = 'p1') => destinoTorneoPorGrupos(supabase, 't1', 'padre-hijo', elegido)

beforeEach(() => {
  usuario = { id: 'u1' }
  errorDeAuth = null
  fetchInscripcionDelVisor.mockReset().mockResolvedValue({ id: 'p1', status: 'approved' })
  fetchScorerDeTarjetaDeGrupo.mockReset().mockResolvedValue('/ronda-libre/ABC123/score')
})

// Mismo filtro que «Anotar mi score» de la ficha (src/app/torneo/[slug]/page.tsx): directo solo si la sesión es el
// jugador elegido y sigue en el torneo. LB Open 02-dic (2ª vuelta Fable).
describe('destinoTorneoPorGrupos', () => {
  it('la sesión es el jugador elegido: directo a la tarjeta de su grupo', async () => {
    expect(await destino()).toBe('/ronda-libre/ABC123/score')
    expect(fetchInscripcionDelVisor).toHaveBeenCalledWith(supabase, 't1', 'u1')
    expect(fetchScorerDeTarjetaDeGrupo).toHaveBeenCalledWith(supabase, 't1', 'p1')
  })

  it('invitado sin sesión: a la ficha (la tarjeta de grupo lo mandaría a un login)', async () => {
    usuario = null
    expect(await destino()).toBe(FICHA)
    expect(fetchScorerDeTarjetaDeGrupo).not.toHaveBeenCalled()
  })

  it('Auth sin conexión: a la ficha', async () => {
    usuario = null
    errorDeAuth = { message: 'fetch failed' }
    expect(await destino()).toBe(FICHA)
    expect(fetchInscripcionDelVisor).not.toHaveBeenCalled()
  })

  it('con sesión pero eligió el nombre de otro: a la ficha, nunca a la tarjeta del grupo ajeno', async () => {
    expect(await destino('p2')).toBe(FICHA)
    expect(fetchScorerDeTarjetaDeGrupo).not.toHaveBeenCalled()
  })

  it('con sesión y no inscrito: a la ficha', async () => {
    fetchInscripcionDelVisor.mockResolvedValueOnce(null)
    expect(await destino()).toBe(FICHA)
  })

  it('retirado antes del inicio: a la ficha', async () => {
    fetchInscripcionDelVisor.mockResolvedValueOnce({ id: 'p1', status: 'withdrawn' })
    expect(await destino()).toBe(FICHA)
    expect(fetchScorerDeTarjetaDeGrupo).not.toHaveBeenCalled()
  })

  it('sin jugador elegido: a la ficha sin leer nada', async () => {
    expect(await destino('')).toBe(FICHA)
    expect(fetchInscripcionDelVisor).not.toHaveBeenCalled()
  })

  it('su tarjeta no se resuelve o la lectura falla: a la ficha, sin lanzar', async () => {
    fetchScorerDeTarjetaDeGrupo.mockResolvedValueOnce(null)
    expect(await destino()).toBe(FICHA)
    fetchScorerDeTarjetaDeGrupo.mockRejectedValueOnce(new Error('timeout'))
    expect(await destino()).toBe(FICHA)
  })
})

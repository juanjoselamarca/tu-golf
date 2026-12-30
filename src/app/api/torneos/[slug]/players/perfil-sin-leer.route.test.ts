// Alta de un jugador con cuenta por el organizador: si su perfil no se pudo leer, no se lo inscribe sin índice.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withOwnerOnlyAccess(await orig()))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'org' } } }) } }),
}))
let perfil: { data: { indice: number | null; genero: string | null } | null; error: { message: string } | null }
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = () => q
      q.single = async () => ({ data: { id: 'T', organizer_id: 'org', course_id: 'c1', status: 'open', hcp_calc_mode: 'whs', courses: null }, error: null })
      q.maybeSingle = async () => perfil
      return q
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
const enrollPlayer = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/tournaments/enrollPlayer', () => ({ enrollPlayer }))

import { POST } from './route'

const alta = () => POST(
  { json: async () => ({ mode: 'registered', userId: '33333333-3333-4333-8333-333333333333' }) } as unknown as NextRequest,
  { params: Promise.resolve({ slug: 's' }) },
)

beforeEach(() => {
  captureError.mockReset()
  enrollPlayer.mockReset().mockResolvedValue({ ok: true, playerId: 'p1' })
})

describe('POST players · índice del jugador con cuenta', () => {
  it('no se pudo leer su perfil: 500 con mensaje, queda registrado y NO se inscribe', async () => {
    perfil = { data: null, error: { message: 'timeout' } }
    const res = await alta()
    expect(res.status).toBe(500)
    expect((await res.json()).message).toBe('No se pudo leer el índice del jugador. Intenta de nuevo.')
    expect(enrollPlayer).not.toHaveBeenCalled()
    expect(captureError).toHaveBeenCalledOnce()
  })

  it('perfil leído: se inscribe con su índice y su género', async () => {
    perfil = { data: { indice: 12.4, genero: 'F' }, error: null }
    expect((await alta()).status).toBe(200)
    expect(enrollPlayer.mock.calls[0][1]).toMatchObject({ handicapAtRegistration: 12.4, genero: 'F' })
  })

  it('perfil leído y sin índice: se inscribe igual, sin hándicap (juega en gross)', async () => {
    perfil = { data: { indice: null, genero: null }, error: null }
    expect((await alta()).status).toBe(200)
    expect(enrollPlayer.mock.calls[0][1]).toMatchObject({ handicapAtRegistration: null })
  })
})

// Duplicar un torneo: la ruta le pasa al armado del borrador TODO lo que lee del origen. El Padre-Hijo del LB Open
// (scramble de 9 por el 10) se duplicaba en «Hoyos 1-9» porque la ruta leía `hoyo_inicio` pero no lo pasaba.
import { describe, it, expect, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const ORIGEN = {
  id: 't1', name: 'Padre-Hijo', format: 'scramble', modo_juego: 'neto', hcp_pct: 35, team_config: null, description: null,
  hole_count: 9, hoyo_inicio: 10, first_tee_time: '08:30', tees: 'blanco', use_handicap: true, course_id: 'c1', organizer_id: 'u1', total_rounds: 1,
  date_start: '2026-12-10',
}
const chain = (resultado: unknown): Record<string, unknown> => {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'insert', 'upsert', 'eq']) q[m] = () => q
  q.single = async () => resultado
  q.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r)
  return q
}
let userId = 'u1'
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
    from: (t: string) => chain(t === 'tournaments' ? { data: ORIGEN, error: null } : { data: { id: 'd1' }, error: null }),
  }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({}) }))
const access = vi.hoisted(() => ({ admins: { t1: { adm: 'admin' }, t2: { ajeno: 'admin' } } as Record<string, Record<string, string>>, error: null as Error | null }))
vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withTestAccess(await orig(), access))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/data/tournaments/rounds', () => ({ fetchAllRoundPlayConfigs: async () => [] }))
const mockConfig = vi.fn((..._a: unknown[]) => ({}))
// `sourceDeLaFila` (fila → origen) va real: es justo lo que se prueba que no pierda campos.
vi.mock('@/lib/draft/duplicate-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/draft/duplicate-config')>()),
  configFromTournament: (...a: unknown[]) => mockConfig(...a),
}))

import { POST } from './route'

describe('POST duplicate-from', () => {
  it('pasa la salida por el 10 y la primera salida del origen al borrador', async () => {
    const res = await POST({} as NextRequest, { params: Promise.resolve({ tournamentId: 't1' }) })
    expect(res.status).toBe(200)
    expect(mockConfig).toHaveBeenCalledWith(expect.objectContaining({ hoyo_inicio: 10, hcp_pct: 35, first_tee_time: '08:30' }), [], [])
  })

  it('un admin del origen lo duplica; el de otro torneo → 403; acceso ilegible → 503', async () => {
    const duplicar = () => POST({} as NextRequest, { params: Promise.resolve({ tournamentId: 't1' }) })
    try {
      userId = 'adm'
      expect((await duplicar()).status).toBe(200)
      userId = 'ajeno'
      expect((await duplicar()).status).toBe(403)
      access.error = new Error('down')
      expect((await duplicar()).status).toBe(503)
    } finally {
      userId = 'u1'
      access.error = null
    }
  })
})

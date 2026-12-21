// Cierre forzado de rondas abandonadas: también avanza la llave de los cruces que cierra, después de responder.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { afterTasks, avanzar, cerradas } = vi.hoisted(() => ({
  afterTasks: [] as Array<() => unknown>,
  avanzar: vi.fn(async () => undefined),
  cerradas: [] as Array<Record<string, unknown>>,
}))
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => unknown) => { afterTasks.push(task) },
}))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) } }),
}))
vi.mock('@/lib/admin', () => ({ isAdmin: async () => true }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/push/round-update', () => ({ pushRoundUpdate: vi.fn(async () => ({})) }))
vi.mock('@/lib/data/tournaments/llave-reconciliar', () => ({ avanzarLlaveTrasCerrarTarjetas: avanzar }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => ({
      update: () => ({ eq: () => ({ lt: () => ({ select: async () => ({ data: cerradas, error: null }) }) }) }),
      insert: async () => ({ error: null }),
    }),
  }),
}))

import { POST } from './route'

beforeEach(() => { afterTasks.length = 0; avanzar.mockClear(); cerradas.length = 0 })

describe('POST /api/admin/actions/force-close', () => {
  it('las tarjetas cerradas van a avanzar la llave después de responder', async () => {
    cerradas.push({ id: 'r1', codigo: 'AAA', formato_juego: 'match_play' }, { id: 'r2', codigo: 'BBB', formato_juego: null })
    const res = await POST()
    expect(await res.json()).toEqual({ closed: 2 })
    expect(avanzar).not.toHaveBeenCalled()
    for (const t of afterTasks.splice(0)) await t()
    expect(avanzar).toHaveBeenCalledWith(expect.anything(), [
      { rondaId: 'r1', formato: 'match_play', estado: 'finalizada' },
      { rondaId: 'r2', formato: null, estado: 'finalizada' },
    ])
  })
})

// Cierre forzado de rondas abandonadas: cierra las rondas en curso de más de 24 h, salvo las tarjetas de cruces de una
// llave (`cerrarRondasAbandonadas`), y avisa el «Resultado final» de las que cerró.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { cerrar, push, inserts } = vi.hoisted(() => ({
  cerrar: vi.fn(),
  push: vi.fn(async () => ({})),
  inserts: [] as unknown[],
}))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'admin-1' } } }) } }),
}))
vi.mock('@/lib/admin', () => ({ isAdmin: async () => true }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/push/round-update', () => ({ pushRoundUpdate: push }))
vi.mock('@/lib/data/ronda-libre-cierre-forzado', () => ({ cerrarRondasAbandonadas: cerrar }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: () => ({ insert: async (fila: unknown) => { inserts.push(fila); return { error: null } } }) }),
}))

import { POST } from './route'

beforeEach(() => { cerrar.mockReset(); push.mockClear(); inserts.length = 0 })

describe('POST /api/admin/actions/force-close', () => {
  it('cierra lo que devuelve el cierre forzado, avisa a cada una y registra los cruces que no tocó', async () => {
    cerrar.mockResolvedValue({ cerradas: [{ id: 'r1', codigo: 'AAA', formato_juego: 'match_play' }, { id: 'r2', codigo: 'BBB', formato_juego: null }], crucesExcluidos: 3 })
    const res = await POST()
    expect(await res.json()).toEqual({ closed: 2 })
    expect(cerrar).toHaveBeenCalledWith(expect.anything(), expect.any(String))
    expect(push.mock.calls.map((c) => (c as unknown[])[1])).toEqual(['AAA', 'BBB'])
    expect(inserts[0]).toMatchObject({ event_data: { details: { count: 2, crucesExcluidos: 3 } } })
  })

  it('si no se puede saber qué tarjetas son de cruces, no cierra nada: 500', async () => {
    cerrar.mockRejectedValue(new Error('lectura caída'))
    const res = await POST()
    expect(res.status).toBe(500)
    expect(push).not.toHaveBeenCalled()
    expect(inserts).toHaveLength(0)
  })
})

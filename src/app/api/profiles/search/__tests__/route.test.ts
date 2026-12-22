import { describe, it, expect, vi, beforeEach } from 'vitest'

const checkRateLimit = vi.fn(() => ({ allowed: true }))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: (...a: unknown[]) => checkRateLimit(...(a as [])) }))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'comite-1' } } }) } }),
}))
const limit = vi.fn(async () => ({ data: [{ id: 'p1', name: 'Juan Sim', email: 'j@x.cl', indice: 8.4 }], error: null }))
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: () => ({ select: () => ({ or: () => ({ limit }) }) }) }),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { GET } from '../route'

const pedir = (q: string) => GET(new Request(`http://localhost/api/profiles/search?q=${encodeURIComponent(q)}`))

// Revisión 09-dic (simulación LB Open): el comité inscribe 28 seguidos; una letra suelta no debe gastar cupo del
// límite de 30 por minuto, porque eso deja al buscador sin responder a mitad del armado.
describe('GET /api/profiles/search', () => {
  beforeEach(() => { checkRateLimit.mockClear(); limit.mockClear() })

  it('una consulta bajo el mínimo responde vacío sin descontar del límite', async () => {
    const res = await pedir('J')
    expect(await res.json()).toEqual({ results: [] })
    expect(checkRateLimit).not.toHaveBeenCalled()
    expect(limit).not.toHaveBeenCalled()
  })

  it('una consulta válida descuenta del límite y busca', async () => {
    const res = await pedir('Juan')
    expect(res.status).toBe(200)
    expect(checkRateLimit).toHaveBeenCalledTimes(1)
    expect((await res.json()).results).toHaveLength(1)
  })

  it('con el límite agotado responde 429 sin buscar', async () => {
    checkRateLimit.mockReturnValueOnce({ allowed: false })
    const res = await pedir('Juan')
    expect(res.status).toBe(429)
    expect(limit).not.toHaveBeenCalled()
  })
})

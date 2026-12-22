import { describe, it, expect, vi, beforeEach } from 'vitest'

const leer = vi.fn()
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/data/tarjeta-nombre-publico', () => ({
  leerTablaStablefordDeTarjetaPublica: (...a: unknown[]) => leer(...a),
}))

import { GET } from './route'

const llamar = () => GET(new Request('http://x/api/tarjeta/r1/puntos'), { params: Promise.resolve({ id: 'r1' }) })
const PROPIA = { albatross_or_better: 9, eagle: 7, birdie: 5, par: 2, bogey: 0, double_or_worse: -1 }

beforeEach(() => leer.mockReset())

describe('GET /api/tarjeta/[id]/puntos', () => {
  it('responde SOLO { stableford_points } y se cachea en la CDN', async () => {
    leer.mockResolvedValue({ tabla: PROPIA })
    const res = await llamar()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ stableford_points: PROPIA })
    expect(res.headers.get('Cache-Control')).toContain('s-maxage')
    expect(leer).toHaveBeenCalledWith(expect.anything(), 'r1')
  })

  it('sin tabla propia, privada o inexistente → { stableford_points: null }', async () => {
    leer.mockResolvedValue({ tabla: null })
    const res = await llamar()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ stableford_points: null })
  })

  it('error de la base → 503 sin caché (la tarjeta no puede puntuar con la oficial por minutos)', async () => {
    leer.mockResolvedValue({ error: true })
    const res = await llamar()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })
})

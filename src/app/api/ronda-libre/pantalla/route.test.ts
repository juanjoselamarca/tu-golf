import { describe, it, expect, vi, beforeEach } from 'vitest'

const m = vi.hoisted(() => ({ pantalla: vi.fn(), sesion: vi.fn(), captureError: vi.fn() }))
vi.mock('@/lib/data/interruptores', () => ({ pantallaDeNuevaRonda: m.pantalla }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getClaims: m.sesion } }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: m.captureError }))

import { GET } from './route'

beforeEach(() => {
  m.pantalla.mockReset().mockResolvedValue('a_pedido')
  m.sesion.mockReset().mockResolvedValue({ data: { claims: { sub: 'u1' } } })
  m.captureError.mockReset()
})

describe('GET /api/ronda-libre/pantalla', () => {
  it('con sesión traduce el valor, sin caché', async () => {
    const res = await GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pantalla: 'a_pedido' })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('sin sesión: 401 y apagado, sin leer la base', async () => {
    m.sesion.mockResolvedValue({ data: null })
    const res = await GET()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ pantalla: 'apagado' })
    expect(m.pantalla).not.toHaveBeenCalled()
  })

  it('si no se puede leer la sesión: apagado y reportado', async () => {
    m.sesion.mockRejectedValue(new TypeError('fetch failed'))
    const res = await GET()
    expect(await res.json()).toEqual({ pantalla: 'apagado' })
    expect(m.captureError).toHaveBeenCalledTimes(1)
  })
})

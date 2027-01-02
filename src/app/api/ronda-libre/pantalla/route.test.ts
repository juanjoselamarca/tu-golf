import { describe, it, expect, vi } from 'vitest'

const pantallaDeNuevaRonda = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/interruptores', () => ({ pantallaDeNuevaRonda }))

import { GET } from './route'

describe('GET /api/ronda-libre/pantalla', () => {
  it('traduce el valor, sin caché', async () => {
    pantallaDeNuevaRonda.mockResolvedValue('a_pedido')
    const res = await GET()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ pantalla: 'a_pedido' })
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })
})

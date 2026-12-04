// Actividad de las salidas: solo el organizador (401/403/404), privada y sin caché.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

let authUser: { id: string } | null
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: authUser } }) } }) }))

let torneo: { id: string; organizer_id: string } | null
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => {
      const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: torneo, error: null }) }
      return b
    },
  }),
}))

let falla: boolean
const lecturas: string[] = []
vi.mock('@/lib/data/tournaments/actividad-de-salidas', () => ({
  leerActividadDeSalidas: async (_svc: unknown, id: string) => {
    lecturas.push(id)
    if (falla) throw new Error('db caída')
    return { ahora: '2026-12-10T14:00:00.000Z', tarjetas: [{ grupoId: 'g1', hoyosJugados: 3, totalHoyos: 9, ultimaAnotacion: null, equipoIds: [] }] }
  },
}))

import { GET } from './route'

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })
const pedir = (slug = 'lb-open') => GET(new NextRequest('http://x/api'), params(slug))

beforeEach(() => {
  authUser = { id: `org-${Math.random()}` }
  torneo = { id: 't1', organizer_id: authUser.id }
  falla = false
  lecturas.length = 0
  captureError.mockReset()
})

describe('GET actividad-de-salidas', () => {
  it('el organizador recibe la actividad, sin caché', async () => {
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect((await res.json()).tarjetas[0]).toMatchObject({ grupoId: 'g1', hoyosJugados: 3 })
    expect(lecturas).toEqual(['t1'])
  })
  it('sin sesión 401; otro usuario 403; sin torneo 404 (y no lee nada)', async () => {
    authUser = null
    expect((await pedir()).status).toBe(401)
    authUser = { id: 'otro' }
    expect((await pedir()).status).toBe(403)
    torneo = null
    expect((await pedir()).status).toBe(404)
    expect(lecturas).toEqual([])
  })
  it('la base falla: 500 con copy, reportado', async () => {
    falla = true
    const res = await pedir()
    expect(res.status).toBe(500)
    expect(captureError).toHaveBeenCalled()
  })
  it('frena un bucle: más de 60 lecturas en 10 min → 429', async () => {
    let ultimo = 200
    for (let i = 0; i < 61; i++) ultimo = (await pedir()).status
    expect(ultimo).toBe(429)
  })
  it('el límite es por torneo: el organizador de dos torneos sigue viendo el otro', async () => {
    for (let i = 0; i < 61; i++) await pedir('lb-open')
    expect((await pedir('lb-open')).status).toBe(429)
    expect((await pedir('padre-hijo')).status).toBe(200)
  })
})

// Capitán de cada equipo de la copa: solo el organizador; guarda del equipo (409) y migración ausente (503).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const captureError = vi.fn()
const access = vi.hoisted(() => ({ admins: {} as Record<string, Record<string, string>>, error: null as Error | null }))
vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withTestAccess(await orig(), access))
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

let authUser: { id: string } | null
const sesion = { auth: { getUser: async () => ({ data: { user: authUser } }) } }
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => sesion }))

let torneo: { id: string; organizer_id: string } | null
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => {
      const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data: torneo, error: null }) }
      return b
    },
    rpc: async () => ({ data: null, error: null }),
  }),
}))

let escrito: { ok: true } | { ok: false; motivo: 'sin_columna' | 'fuera_del_equipo' | 'no_encontrado' }
let lecturaFalla: Error | null
const escrituras: unknown[] = []
const EQUIPOS = { equipos: [{ id: 'j', nombre: 'Junior', capitanId: null, jugadores: [] }], disponible: true }
vi.mock('@/lib/data/tournaments/capitanes-de-copa', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/capitanes-de-copa')>()),
  escribirCapitanDeEquipo: async (_c: unknown, torneoId: string, categoriaId: string, playerId: string | null) => {
    escrituras.push({ torneoId, categoriaId, playerId })
    return escrito
  },
  leerEquiposConCapitan: async () => { if (lecturaFalla) throw lecturaFalla; return EQUIPOS },
}))

import { GET, PATCH } from './route'

const CAT = '11111111-1111-4111-8111-111111111111'
const JUG = '22222222-2222-4222-8222-222222222222'
const params = { params: Promise.resolve({ slug: 'lb-open' }) }
const patch = (body: unknown) => PATCH(new NextRequest('http://x/api', { method: 'PATCH', body: JSON.stringify(body) }), params)

beforeEach(() => {
  authUser = { id: 'org' }
  torneo = { id: 't1', organizer_id: 'org' }
  escrito = { ok: true }
  lecturaFalla = null
  escrituras.length = 0
  captureError.mockReset()
  access.admins = { t1: { adm: 'admin' }, t2: { ajeno: 'admin' } }
  access.error = null
})

describe('GET capitanes', () => {
  it('el organizador recibe los equipos con su capitán', async () => {
    const res = await GET(new NextRequest('http://x/api'), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(EQUIPOS)
  })
  it('sin sesión 401; otro usuario 403; sin torneo 404', async () => {
    authUser = null
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(401)
    authUser = { id: 'otro' }
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(403)
    torneo = null
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(404)
  })
  it('error de lectura → 500 reportado', async () => {
    lecturaFalla = new Error('timeout')
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(500)
    expect(captureError).toHaveBeenCalledTimes(1)
  })
})

describe('PATCH capitanes', () => {
  it('designa y quita el capitán del equipo del torneo', async () => {
    expect((await patch({ categoriaId: CAT, playerId: JUG })).status).toBe(200)
    expect((await patch({ categoriaId: CAT, playerId: null })).status).toBe(200)
    expect(escrituras).toEqual([
      { torneoId: 't1', categoriaId: CAT, playerId: JUG },
      { torneoId: 't1', categoriaId: CAT, playerId: null },
    ])
  })
  it('cuerpo inválido → 400 sin escribir', async () => {
    for (const body of [{ categoriaId: 'x', playerId: JUG }, { categoriaId: CAT, playerId: 'x' }, { categoriaId: CAT },
      { categoriaId: CAT, playerId: JUG, extra: 1 }, {}]) {
      expect((await patch(body)).status).toBe(400)
    }
    expect(escrituras).toEqual([])
  })
  it('jugador de otro equipo 409; equipo ajeno 404; sin migración 503', async () => {
    escrito = { ok: false, motivo: 'fuera_del_equipo' }
    expect((await patch({ categoriaId: CAT, playerId: JUG })).status).toBe(409)
    escrito = { ok: false, motivo: 'no_encontrado' }
    expect((await patch({ categoriaId: CAT, playerId: JUG })).status).toBe(404)
    escrito = { ok: false, motivo: 'sin_columna' }
    expect((await patch({ categoriaId: CAT, playerId: JUG })).status).toBe(503)
  })
  it('sin sesión 401 y otro usuario 403, sin escribir', async () => {
    authUser = null
    expect((await patch({ categoriaId: CAT, playerId: JUG })).status).toBe(401)
    authUser = { id: 'otro' }
    expect((await patch({ categoriaId: CAT, playerId: JUG })).status).toBe(403)
    expect(escrituras).toEqual([])
  })
})

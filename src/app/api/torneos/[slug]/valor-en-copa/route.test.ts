// Valor por match de la copa: solo el organizador, bloqueo al primer hoyo (409) y migración ausente (503).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { CAMBIOS_POR_VENTANA } from '@/lib/api/gestion-en-juego'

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

let bloqueado: boolean | null
let escrito: { ok: true } | { ok: false; motivo: 'sin_columnas' | 'bloqueado' | 'no_encontrado' }
const escrituras: unknown[] = []
vi.mock('@/lib/data/tournaments/valor-en-copa', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/valor-en-copa')>()),
  copaValoresBloqueados: async () => bloqueado,
  escribirValorEnCopa: async (_c: unknown, torneoId: string, cambio: unknown) => { escrituras.push({ torneoId, cambio }); return escrito },
  leerMatchesConValor: async () => ({ matches: [{ id: 'g1', nombre: 'Match 1', valor: 2, capitanes: true }], disponible: true }),
}))

import { GET, PATCH } from './route'

const GRUPO = '33333333-3333-4333-8333-333333333333'
const params = { params: Promise.resolve({ slug: 'lb-open' }) }
const patch = (body: unknown) => PATCH(new NextRequest('http://x/api', { method: 'PATCH', body: JSON.stringify(body) }), params)

beforeEach(() => {
  authUser = { id: 'org' }
  torneo = { id: 't1', organizer_id: 'org' }
  bloqueado = false
  escrito = { ok: true }
  escrituras.length = 0
  captureError.mockReset()
  access.admins = { t1: { adm: 'admin' }, t2: { ajeno: 'admin' } }
  access.error = null
})

describe('GET valor-en-copa', () => {
  it('el organizador recibe los matches, disponible y bloqueado', async () => {
    bloqueado = true
    const res = await GET(new NextRequest('http://x/api'), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ matches: [{ id: 'g1', nombre: 'Match 1', valor: 2, capitanes: true }], disponible: true, bloqueado: true })
  })
  it('sin la función de bloqueo (migración sin aplicar) → no disponible', async () => {
    bloqueado = null
    expect(await (await GET(new NextRequest('http://x/api'), params)).json()).toMatchObject({ disponible: false, bloqueado: false })
  })
  it('sin sesión 401; otro usuario 403; sin torneo 404', async () => {
    authUser = null
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(401)
    authUser = { id: 'otro' }
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(403)
    torneo = null
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(404)
  })
})

describe('PATCH valor-en-copa', () => {
  it('cambia un match y restablece todo', async () => {
    expect((await patch({ grupoId: GRUPO, valor: 2, capitanes: true })).status).toBe(200)
    expect((await patch({ restablecer: true })).status).toBe(200)
    expect(escrituras).toEqual([
      { torneoId: 't1', cambio: { tipo: 'match', grupoId: GRUPO, valor: 2, capitanes: true } },
      { torneoId: 't1', cambio: { tipo: 'restablecer' } },
    ])
  })
  it('valores fuera de 1, 2 o 3, medios puntos o cuerpo raro → 400 sin escribir', async () => {
    for (const body of [{ grupoId: GRUPO, valor: 4, capitanes: false }, { grupoId: GRUPO, valor: 1.5, capitanes: false },
      { grupoId: GRUPO, valor: 0, capitanes: false }, { grupoId: 'x', valor: 2, capitanes: false }, { restablecer: false }, {}]) {
      expect((await patch(body)).status).toBe(400)
    }
    expect(escrituras).toEqual([])
  })
  it('la copa ya empezó → 409 con mensaje claro, sin escribir', async () => {
    bloqueado = true
    const res = await patch({ grupoId: GRUPO, valor: 2, capitanes: false })
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('La copa ya empezó: el puntaje quedó fijo.')
    expect(escrituras).toEqual([])
  })
  it('el trigger la bloquea en la carrera → 409; sin columnas → 503; grupo ajeno → 404', async () => {
    escrito = { ok: false, motivo: 'bloqueado' }
    expect((await patch({ grupoId: GRUPO, valor: 2, capitanes: false })).status).toBe(409)
    escrito = { ok: false, motivo: 'no_encontrado' }
    expect((await patch({ grupoId: GRUPO, valor: 2, capitanes: false })).status).toBe(404)
    bloqueado = null
    expect((await patch({ grupoId: GRUPO, valor: 2, capitanes: false })).status).toBe(503)
  })
  it('otro usuario → 403 sin escribir', async () => {
    authUser = { id: 'otro' }
    expect((await patch({ restablecer: true })).status).toBe(403)
    expect(escrituras).toEqual([])
  })
  it('un admin del torneo cambia como el dueño; el de otro torneo → 403; acceso ilegible → 503 (GET y PATCH)', async () => {
    authUser = { id: 'adm' }
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(200)
    expect((await patch({ restablecer: true })).status).toBe(200)
    authUser = { id: 'ajeno' }
    expect((await patch({ restablecer: true })).status).toBe(403)
    access.error = new Error('down')
    expect((await GET(new NextRequest('http://x/api'), params)).status).toBe(503)
    expect((await patch({ restablecer: true })).status).toBe(503)
    expect(escrituras).toHaveLength(1)
  })
})

describe('PATCH valor-en-copa: tope de cambios del panel', () => {
  // Comparte el tope de grupo, tee y hándicap de los inscritos. Sin él, un bucle del cliente reescribía la copa sin
  // freno. Organizador propio: el contador es por usuario y no debe gastar el de los demás casos.
  it('deja pasar hasta el tope y desde ahí responde 429 sin escribir', async () => {
    authUser = { id: 'org-bucle' }
    torneo = { id: 't1', organizer_id: 'org-bucle' }
    for (let i = 0; i < CAMBIOS_POR_VENTANA; i++) expect((await patch({ restablecer: true })).status).toBe(200)
    expect(escrituras).toHaveLength(CAMBIOS_POR_VENTANA)
    const res = await patch({ restablecer: true })
    expect(res.status).toBe(429)
    expect((await res.json()).error).toBe('Demasiados cambios seguidos. Espera unos minutos y vuelve a intentar.')
    expect(escrituras).toHaveLength(CAMBIOS_POR_VENTANA)
  })
})

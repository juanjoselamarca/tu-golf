// Actividad de las salidas: solo el organizador (401/403/404), privada y sin caché.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const captureError = vi.fn()
const access = vi.hoisted(() => ({ admins: {} as Record<string, Record<string, string>>, error: null as Error | null }))
vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withTestAccess(await orig(), access))
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

let authUser: { id: string } | null
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: authUser } }) } }) }))

let torneo: { id: string; organizer_id: string } | null
/** Torneos por slug (además de `torneo`, que responde a cualquier slug que no esté acá). */
let porSlug: Record<string, { id: string; organizer_id: string } | null>
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => {
      let slug = ''
      const b = {
        select: () => b,
        eq: (_c: string, v: string) => { slug = v; return b },
        maybeSingle: async () => ({ data: slug in porSlug ? porSlug[slug] : torneo, error: null }),
      }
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
  porSlug = {}
  falla = false
  lecturas.length = 0
  captureError.mockReset()
  access.admins = { t1: { adm: 'admin' }, t2: { ajeno: 'admin' } }
  access.error = null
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
  it('un admin del torneo la ve como el dueño; el de otro torneo → 403; acceso ilegible → 503 (y no lee nada)', async () => {
    authUser = { id: 'adm' }
    expect((await pedir()).status).toBe(200)
    authUser = { id: 'ajeno' }
    expect((await pedir()).status).toBe(403)
    access.error = new Error('down')
    expect((await pedir()).status).toBe(503)
    expect(lecturas).toEqual(['t1'])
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
  it('el límite es por torneo (su id, no el slug): el organizador de dos torneos sigue viendo el otro', async () => {
    porSlug = { 'padre-hijo': { id: 't2', organizer_id: authUser!.id } }
    for (let i = 0; i < 61; i++) await pedir('lb-open')
    expect((await pedir('lb-open')).status).toBe(429)
    expect((await pedir('padre-hijo')).status).toBe(200)
  })
  it('slugs inventados no abren cubos nuevos: el tope por usuario corta antes de leer la base', async () => {
    porSlug = {}
    torneo = null
    let ultimo = 404
    for (let i = 0; i < 400 && ultimo !== 429; i++) ultimo = (await pedir(`inventado-${i}`)).status
    expect(ultimo).toBe(429)
    // Cortado por usuario: tampoco lee su torneo real.
    torneo = { id: 't1', organizer_id: authUser!.id }
    expect((await pedir('lb-open')).status).toBe(429)
    expect(lecturas).toEqual([])
  })
})

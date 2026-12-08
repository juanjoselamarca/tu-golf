// Ruta de corrección del hándicap inscrito: auth (sesión + organizador), forma del body y rango.
// La lógica de la edición se prueba en `editarHandicapInscrito.test.ts`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const mockGetUser = vi.fn()
const access = vi.hoisted(() => ({ admins: {} as Record<string, Record<string, string>>, error: null as Error | null }))
vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withTestAccess(await orig(), access))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mockGetUser } }),
}))
let torneo: { data: unknown; error: unknown }
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: () => {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = () => q
      q.maybeSingle = async () => torneo
      return q
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
const mockEditar = vi.fn()
vi.mock('@/lib/data/tournaments/editarHandicapInscrito', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/editarHandicapInscrito')>()),
  editarHandicapInscrito: (...a: unknown[]) => mockEditar(...a),
}))

const mockRefijar = vi.fn()
vi.mock('@/lib/data/tournaments/tabla-si-del-match', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/tabla-si-del-match')>()),
  refijarTablaDeSiDelInscrito: (...a: unknown[]) => mockRefijar(...a),
}))

import { PUT } from './route'

const P1 = '00000000-0000-4000-8000-000000000001'
const put = (body: unknown, playerId = P1) =>
  PUT({ json: async () => body } as unknown as NextRequest, { params: Promise.resolve({ slug: 's', playerId }) })

beforeEach(() => {
  mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
  torneo = { data: { id: 'T', organizer_id: 'org', hcp_calc_mode: 'whs', courses: null }, error: null }
  mockEditar.mockReset().mockResolvedValue({ ok: true, valor: 12 })
  mockRefijar.mockReset().mockResolvedValue('ok')
  access.admins = { T: { adm: 'admin' }, OTRO: { ajeno: 'admin' } }
  access.error = null
})

describe('PUT /api/torneos/[slug]/players/[playerId]/handicap', () => {
  it('playerId que no es UUID → 404 sin leer el torneo ni escribir (no 500 de Postgres)', async () => {
    torneo = { data: null, error: { code: '22P02' } }
    const res = await put({ value: 12, esperado: null }, 'no-es-uuid')
    expect(res.status).toBe(404)
    expect(mockEditar).not.toHaveBeenCalled()
  })

  it('sin sesión → 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    expect((await put({ value: 12, esperado: null })).status).toBe(401)
  })

  it('no es el organizador → 403 y no escribe', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'otro' } } })
    expect((await put({ value: 12, esperado: null })).status).toBe(403)
    expect(mockEditar).not.toHaveBeenCalled()
  })

  it('un admin del torneo corrige como el dueño; el de otro torneo → 403; acceso ilegible → 503', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'adm' } } })
    expect((await put({ value: 12, esperado: null })).status).toBe(200)
    mockGetUser.mockResolvedValue({ data: { user: { id: 'ajeno' } } })
    expect((await put({ value: 12, esperado: null })).status).toBe(403)
    access.error = new Error('down')
    expect((await put({ value: 12, esperado: null })).status).toBe(503)
    expect(mockEditar).toHaveBeenCalledTimes(1)
  })

  it('sin "esperado" → 400 (el panel siempre dice qué vio)', async () => {
    expect((await put({ value: 12 })).status).toBe(400)
  })

  it('fuera del rango de índice (WHS) → 400 y no escribe', async () => {
    expect((await put({ value: 60, esperado: 10 })).status).toBe(400)
    expect((await put({ value: '12', esperado: 10 })).status).toBe(400)
    expect(mockEditar).not.toHaveBeenCalled()
  })

  it('más de un decimal (la columna es numeric(4,1)) → 400 con el mensaje y no escribe', async () => {
    const res = await put({ value: 12.45, esperado: 10 })
    expect(res.status).toBe(400)
    expect((await res.json()).error).toMatch(/un decimal/)
    expect(mockEditar).not.toHaveBeenCalled()
  })

  it('devuelve el valor guardado', async () => {
    expect(await (await put({ value: 12, esperado: null })).json()).toEqual({ ok: true, value: 12 })
    expect(mockRefijar).toHaveBeenCalledWith(expect.anything(), P1)
  })

  it('Fable #950 P2-a: el índice se guardó pero la tabla de SI no se re-fijó → tablaDeSi: pendiente', async () => {
    mockRefijar.mockResolvedValue('pendiente')
    expect(await (await put({ value: 12, esperado: null })).json()).toEqual({ ok: true, value: 12, tablaDeSi: 'pendiente' })
  })

  it('válido → llama a la edición con esperado y valor', async () => {
    const res = await put({ value: 12, esperado: null })
    expect(res.status).toBe(200)
    expect(mockEditar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 'T' }), P1, null, 12)
  })

  it('conflicto → 409 con código', async () => {
    mockEditar.mockResolvedValue({ ok: false, motivo: 'conflicto' })
    const res = await put({ value: 12, esperado: 10 })
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ codigo: 'conflicto' })
  })

  it('torneo inexistente → 404', async () => {
    torneo = { data: null, error: null }
    expect((await put({ value: 12, esperado: 10 })).status).toBe(404)
  })
})

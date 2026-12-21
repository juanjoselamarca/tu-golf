// Ruta de categoría del inscrito: auth (sesión + organizador), forma del body y respuesta por resultado.
// La escritura se prueba en `categoria-inscrito.test.ts`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mockGetUser } }),
}))
// Auth del organizador y tope: los prueba gestion-en-juego; acá solo importa el resultado que devuelve.
let auth: unknown
vi.mock('@/lib/api/gestion-en-juego', () => ({ torneoDelOrganizador: async () => auth }))
const torneoEn = (status: string) => ({ ok: true, svc: {}, torneo: { id: 't1', status }, userId: 'org' })
const mockAsignar = vi.fn()
vi.mock('@/lib/data/tournaments/categoria-inscrito', () => ({ asignarCategoriaInscrito: (...a: unknown[]) => mockAsignar(...a) }))
const mockAlinear = vi.fn()
vi.mock('@/lib/data/tournaments/tabla-si-del-match', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/tabla-si-del-match')>()),
  alinearTeeYRefijarDelInscrito: (...a: unknown[]) => mockAlinear(...a),
}))

import { PUT } from './route'

const P1 = '00000000-0000-4000-8000-000000000001'
const C1 = '00000000-0000-4000-8000-0000000000c1'
const put = (body: unknown, playerId = P1) =>
  PUT({ json: async () => body } as unknown as NextRequest, { params: Promise.resolve({ slug: 's', playerId }) })

describe('PUT /api/torneos/[slug]/players/[playerId]/categoria', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    auth = torneoEn('open')
    mockAsignar.mockResolvedValue('ok')
    mockAlinear.mockResolvedValue('ok')
  })

  it('el organizador asigna el lado: escribe, alinea el tee y re-fija la tabla de SI', async () => {
    const res = await put({ category_id: C1 })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    expect(mockAsignar).toHaveBeenCalledWith(expect.anything(), 't1', P1, C1)
    expect(mockAlinear).toHaveBeenCalledWith(expect.anything(), P1)
  })

  it('su tee confirmado era el del equipo anterior: avisa que volvió a sugerido (y alinea la tarjeta)', async () => {
    mockAsignar.mockResolvedValue('ok_tee_sugerido')
    expect(await (await put({ category_id: C1 })).json()).toEqual({ ok: true, teeVuelveASugerido: true })
    expect(mockAlinear).toHaveBeenCalledWith(expect.anything(), P1)
  })

  it('en juego, el equipo nuevo lo dejaba sin tee: responde el tee que se le fijó (y alinea la tarjeta)', async () => {
    auth = torneoEn('in_progress')
    mockAsignar.mockResolvedValue({ teeFijado: 'azul-m' })
    const res = await put({ category_id: C1 })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, teeFijado: 'azul-m' })
    expect(mockAlinear).toHaveBeenCalledWith(expect.anything(), P1)
  })

  it('el re-fijado falla: igual OK, con el aviso de tabla de SI pendiente', async () => {
    mockAlinear.mockResolvedValue('pendiente')
    expect(await (await put({ category_id: null })).json()).toEqual({ ok: true, tablaDeSi: 'pendiente' })
    expect(mockAsignar).toHaveBeenCalledWith(expect.anything(), 't1', P1, null)
  })

  it('sin sesión 401; si no es el organizador, la respuesta de torneoDelOrganizador — sin escribir', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } })
    expect((await put({ category_id: C1 })).status).toBe(401)
    auth = { ok: false, respuesta: new Response('{}', { status: 403 }) }
    expect((await put({ category_id: C1 })).status).toBe(403)
    expect(mockAsignar).not.toHaveBeenCalled()
  })

  it('torneo cerrado o publicado: 409 sin escribir (la copa lee el lado en vivo); en juego sí', async () => {
    for (const status of ['closed', 'published']) {
      auth = torneoEn(status)
      expect((await put({ category_id: C1 })).status).toBe(409)
    }
    expect(mockAsignar).not.toHaveBeenCalled()
    auth = torneoEn('in_progress')
    expect((await put({ category_id: C1 })).status).toBe(200)
  })

  it('body inválido o id de jugador que no es uuid: sin escribir', async () => {
    expect((await put({})).status).toBe(400)
    expect((await put({ category_id: 'junior' })).status).toBe(400)
    expect((await put({ category_id: C1 }, 'abc')).status).toBe(404)
    expect(mockAsignar).not.toHaveBeenCalled()
  })

  it('resultados de la escritura → 404 / 409 / 500, sin re-fijar', async () => {
    mockAsignar.mockResolvedValueOnce('no_inscrito')
    expect((await put({ category_id: C1 })).status).toBe(404)
    mockAsignar.mockResolvedValueOnce('categoria_ajena')
    expect((await put({ category_id: C1 })).status).toBe(409)
    mockAsignar.mockResolvedValueOnce('error')
    expect((await put({ category_id: C1 })).status).toBe(500)
    expect(mockAlinear).not.toHaveBeenCalled()
  })
})

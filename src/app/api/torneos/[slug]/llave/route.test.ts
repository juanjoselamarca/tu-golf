// Ruta de la llave: auth (sesión + organizador), forma del body y respuesta por resultado.
// El armado se prueba en `src/lib/data/tournaments/llave.test.ts`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: mockGetUser } }),
}))
let auth: unknown
const mockTorneoDelOrganizador = vi.fn(async () => auth)
vi.mock('@/lib/api/gestion-en-juego', () => ({ torneoDelOrganizador: (...a: unknown[]) => (mockTorneoDelOrganizador as (...x: unknown[]) => unknown)(...a) }))
const mockArmar = vi.fn()
vi.mock('@/lib/data/tournaments/llave', () => ({ armarLaLlave: (...a: unknown[]) => mockArmar(...a) }))

const mockLeerPanel = vi.fn()
vi.mock('@/lib/data/tournaments/llave-del-panel', () => ({ leerLlaveDelPanel: (...a: unknown[]) => mockLeerPanel(...a), MENSAJE_LLAVE_SIN_LEER: 'sin-leer' }))
const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))

import { GET, POST } from './route'

const ID1 = '00000000-0000-4000-8000-000000000001'
const ID2 = '00000000-0000-4000-8000-000000000002'
const post = (body: unknown, json = true) =>
  POST({ json: async () => { if (!json) throw new SyntaxError('x'); return body } } as unknown as NextRequest, { params: Promise.resolve({ slug: 's' }) })

describe('POST /api/torneos/[slug]/llave', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    auth = { ok: true, svc: {}, torneo: { id: 't1', status: 'open' }, userId: 'org' }
    mockArmar.mockResolvedValue({ ok: true, llave: { tamano: 2 } })
  })

  it('arma por índice sin body de orden, con el permiso de grupos', async () => {
    const res = await post({})
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, llave: { tamano: 2 } })
    expect(mockTorneoDelOrganizador).toHaveBeenCalledWith('s', { id: 'org' }, 'groups.manage')
    expect(mockArmar).toHaveBeenCalledWith({}, { id: 't1', status: 'open' }, undefined)
  })

  it('pasa el orden manual', async () => {
    await post({ orden: [ID2, ID1] })
    expect(mockArmar).toHaveBeenCalledWith({}, expect.anything(), [ID2, ID1])
  })

  it('body inválido (ids que no son uuid, JSON roto): 400 sin armar', async () => {
    expect((await post({ orden: ['x'] })).status).toBe(400)
    expect((await post(null, false)).status).toBe(400)
    expect(mockArmar).not.toHaveBeenCalled()
  })

  it('sin sesión: 401; sin permiso: la respuesta de la puerta', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    expect((await post({})).status).toBe(401)
    mockGetUser.mockResolvedValue({ data: { user: { id: 'otro' } } })
    auth = { ok: false, respuesta: NextResponse.json({ error: 'No' }, { status: 403 }) }
    expect((await post({})).status).toBe(403)
    expect(mockArmar).not.toHaveBeenCalled()
  })

  it('el armado dice que no: su estado y su mensaje (409 si empezó)', async () => {
    mockArmar.mockResolvedValue({ ok: false, status: 409, error: 'El torneo ya empezó' })
    const res = await post({})
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'El torneo ya empezó' })
  })
})

describe('GET /api/torneos/[slug]/llave (la pestaña Llave del panel)', () => {
  const get = () => GET({} as NextRequest, { params: Promise.resolve({ slug: 's' }) })
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    auth = { ok: true, svc: {}, torneo: { id: 't1', status: 'in_progress' }, userId: 'org' }
    mockLeerPanel.mockResolvedValue({ llave: null, filas: [], inscritos: [] })
  })

  it('con permiso de ver el torneo y SIN gastar el tope de cambios', async () => {
    const res = await get()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, llave: null, filas: [], inscritos: [] })
    expect(mockTorneoDelOrganizador).toHaveBeenCalledWith('s', { id: 'org' }, 'tournament.view', { limitar: false })
  })

  it('sin sesión → 401; sin permiso → la respuesta del acceso', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } })
    expect((await get()).status).toBe(401)
    auth = { ok: false, respuesta: NextResponse.json({ error: 'no' }, { status: 403 }) }
    expect((await get()).status).toBe(403)
    expect(mockLeerPanel).not.toHaveBeenCalled()
  })

  it('la lectura falla → 503 con el mensaje y a Sentry', async () => {
    mockLeerPanel.mockRejectedValue(new Error('caída'))
    const res = await get()
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'sin-leer' })
    expect(mockCapture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'api.llave.leer' }))
  })
})

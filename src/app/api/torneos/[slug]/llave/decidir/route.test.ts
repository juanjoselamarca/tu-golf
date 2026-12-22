// Ruta de decidir un cruce: body validado, sesión, organizador con `groups.manage` (D1: el anotador no decide) y la
// respuesta de `decidirCruce`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mockGetUser } }) }))
let auth: unknown
const mockTorneoDelOrganizador = vi.fn(async () => auth)
vi.mock('@/lib/api/gestion-en-juego', () => ({ torneoDelOrganizador: (...a: unknown[]) => (mockTorneoDelOrganizador as (...x: unknown[]) => unknown)(...a) }))
const mockDecidir = vi.fn()
vi.mock('@/lib/data/tournaments/llave-decidir', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/tournaments/llave-decidir')>()),
  decidirCruce: (...a: unknown[]) => mockDecidir(...a),
}))

import { POST } from './route'

const CRUCE = '11111111-1111-4111-8111-111111111111'
const JUGADOR = '22222222-2222-4222-8222-222222222222'
const post = (body: unknown) => POST({ json: async () => body } as unknown as NextRequest, { params: Promise.resolve({ slug: 's' }) })
const adjudicar = { accion: 'adjudicar', cruceId: CRUCE, decision: 'walkover', ganador: JUGADOR }

describe('POST /api/torneos/[slug]/llave/decidir', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    auth = { ok: true, svc: { svc: 1 }, torneo: { id: 't1' }, userId: 'org' }
    mockDecidir.mockResolvedValue({ ok: true, cambio: true, llaveAlDia: true })
  })

  it('body inválido (sin acción, decisión desconocida, jugado a mano, ids no uuid, sin JSON) → 400 sin tocar nada', async () => {
    for (const body of [{}, { ...adjudicar, decision: 'jugado' }, { ...adjudicar, decision: 'bye' }, { ...adjudicar, ganador: 'x' }, { accion: 'deshacer', cruceId: 'x' }, { accion: 'confirmar', cruceId: CRUCE }, null]) {
      expect((await post(body)).status).toBe(400)
    }
    const sinJson = await POST({ json: async () => { throw new Error('no') } } as unknown as NextRequest, { params: Promise.resolve({ slug: 's' }) })
    expect(sinJson.status).toBe(400)
    expect(mockTorneoDelOrganizador).not.toHaveBeenCalled()
    expect(mockDecidir).not.toHaveBeenCalled()
  })

  it('sin sesión → 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    expect((await post(adjudicar)).status).toBe(401)
    expect(mockDecidir).not.toHaveBeenCalled()
  })

  it('pide groups.manage (el permiso de la llave, no el de anotar); sin él, su respuesta', async () => {
    auth = { ok: false, respuesta: NextResponse.json({ error: 'x' }, { status: 403 }) }
    expect((await post(adjudicar)).status).toBe(403)
    expect(mockTorneoDelOrganizador).toHaveBeenCalledWith('s', { id: 'org' }, 'groups.manage')
    expect(mockDecidir).not.toHaveBeenCalled()
  })

  it('organizador → decide con el cliente de servicio y su id', async () => {
    const res = await post(adjudicar)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(mockDecidir).toHaveBeenCalledWith({ svc: 1 }, { id: 't1' }, adjudicar, 'org')
    await post({ accion: 'deshacer', cruceId: CRUCE })
    expect(mockDecidir).toHaveBeenLastCalledWith({ svc: 1 }, { id: 't1' }, { accion: 'deshacer', cruceId: CRUCE }, 'org')
    const confirmar = { accion: 'confirmar', cruceId: CRUCE, ganador: JUGADOR }
    expect((await post(confirmar)).status).toBe(200)
    expect(mockDecidir).toHaveBeenLastCalledWith({ svc: 1 }, { id: 't1' }, confirmar, 'org')
  })

  it('el rechazo de la decisión → su estado y su mensaje; si lanza → 500 con aviso en Sentry', async () => {
    mockDecidir.mockResolvedValueOnce({ ok: false, status: 409, error: 'ya tiene ganador' })
    const r409 = await post(adjudicar)
    expect(r409.status).toBe(409)
    expect(await r409.json()).toEqual({ error: 'ya tiene ganador' })
    mockDecidir.mockRejectedValueOnce(new Error('caída'))
    expect((await post(adjudicar)).status).toBe(500)
    const { captureError } = await import('@/lib/error-tracking')
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'api.llave.decidir' }))
  })
})

// Ruta de borrar la inscripción: auth (sesión + players.manage) y respuesta por resultado. La lógica, en borrar-inscrito.test.ts.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextResponse } from 'next/server'

const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mockGetUser } }) }))
let auth: unknown
const mockAcceso = vi.fn(async (..._a: unknown[]) => auth)
vi.mock('@/lib/api/gestion-en-juego', () => ({ torneoDelOrganizador: (...a: unknown[]) => mockAcceso(...a) }))
const mockBorrar = vi.fn()
vi.mock('@/lib/data/tournaments/borrar-inscrito', () => ({ borrarInscrito: (...a: unknown[]) => mockBorrar(...a) }))
const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))

import { DELETE } from './route'

const ID = '00000000-0000-4000-8000-000000000001'
const borrar = (playerId = ID) => DELETE(new Request('http://x', { method: 'DELETE' }), { params: Promise.resolve({ slug: 's', playerId }) })

describe('DELETE /api/torneos/[slug]/players/[playerId]/inscripcion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    auth = { ok: true, svc: { s: 1 }, torneo: { id: 'T', status: 'open' }, userId: 'org' }
    mockBorrar.mockResolvedValue({ ok: true, llaveDesarmada: true })
  })

  it('borra con players.manage y dice si desarmó la llave', async () => {
    const res = await borrar()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, llaveDesarmada: true })
    expect(mockAcceso).toHaveBeenCalledWith('s', { id: 'org' }, 'players.manage')
    expect(mockBorrar).toHaveBeenCalledWith({ s: 1 }, { id: 'T', status: 'open' }, ID)
  })

  it('id inválido: 400 sin tocar nada', async () => {
    expect((await borrar('x')).status).toBe(400)
    expect(mockBorrar).not.toHaveBeenCalled()
  })

  it('sin sesión: 401', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    expect((await borrar()).status).toBe(401)
  })

  it('sin permiso: la respuesta del acceso', async () => {
    auth = { ok: false, respuesta: NextResponse.json({ error: 'no' }, { status: 403 }) }
    expect((await borrar()).status).toBe(403)
    expect(mockBorrar).not.toHaveBeenCalled()
  })

  it('rechazo (409/404): status y texto tal cual', async () => {
    mockBorrar.mockResolvedValue({ ok: false, status: 409, error: 'empezó' })
    const res = await borrar()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'empezó' })
  })

  it('falla de la base: 500 y Sentry', async () => {
    mockBorrar.mockRejectedValue(new Error('boom'))
    expect((await borrar()).status).toBe(500)
    expect(mockCapture).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'api.inscripcion.borrar' }))
  })
})

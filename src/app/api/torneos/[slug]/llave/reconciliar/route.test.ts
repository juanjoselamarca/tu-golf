// Ruta de reconciliar la llave: sesión, organizador con permiso de juego y la respuesta de `reconciliarLaLlave`.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mockGetUser } }) }))
let auth: unknown
const mockTorneoDelOrganizador = vi.fn(async () => auth)
vi.mock('@/lib/api/gestion-en-juego', () => ({ torneoDelOrganizador: (...a: unknown[]) => (mockTorneoDelOrganizador as (...x: unknown[]) => unknown)(...a) }))
const mockReconciliar = vi.fn()
vi.mock('@/lib/data/tournaments/llave-reconciliar', () => ({ reconciliarLaLlave: (...a: unknown[]) => mockReconciliar(...a) }))

import { POST } from './route'

const post = () => POST({} as NextRequest, { params: Promise.resolve({ slug: 's' }) })

describe('POST /api/torneos/[slug]/llave/reconciliar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    auth = { ok: true, svc: { svc: 1 }, torneo: { id: 't1' }, userId: 'org' }
    mockReconciliar.mockResolvedValue({ ok: true, avanzados: 1, gruposCreados: 1, tarjetasCreadas: 1, paraElComite: 0 })
  })

  it('sin sesión → 401 y no reconcilia', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } })
    expect((await post()).status).toBe(401)
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('sin permiso → la respuesta del organizador, sin reconciliar', async () => {
    auth = { ok: false, respuesta: NextResponse.json({ error: 'x' }, { status: 403 }) }
    expect((await post()).status).toBe(403)
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('organizador → reconcilia el torneo con el cliente de servicio y devuelve el resumen', async () => {
    const res = await post()
    expect(mockTorneoDelOrganizador).toHaveBeenCalledWith('s', { id: 'org' }, 'play.run')
    expect(mockReconciliar).toHaveBeenCalledWith({ svc: 1 }, 't1')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, avanzados: 1, gruposCreados: 1, tarjetasCreadas: 1, paraElComite: 0 })
  })

  it('error del reconciliar → su status y mensaje', async () => {
    mockReconciliar.mockResolvedValue({ ok: false, status: 409, error: 'Este torneo no se juega con llave.' })
    const res = await post()
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'Este torneo no se juega con llave.' })
  })
})

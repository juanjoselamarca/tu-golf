// LB-13 (QA inscripción 29-nov): el link de invitación de un torneo en borrador respondía 404 y la pantalla
// decía «Este torneo no existe o el link es incorrecto». Ahora join-info distingue «existe pero sigue en
// borrador» (200 `{ estado: 'borrador' }`, sin datos del torneo: el borrador sigue oculto) de «no existe» (404).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

let user: { id: string } | null = null
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({ admin: true }) }))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))

const joinFlow = vi.hoisted(() => ({
  fetchJoinInfoPublica: vi.fn(),
  condicionesInscripcionPublica: vi.fn(),
  fetchJoinInfo: vi.fn(),
  torneoEnBorradorPorSlug: vi.fn(),
}))
vi.mock('@/lib/data/tournaments/joinFlow', () => joinFlow)

import { GET } from '../route'

const params = { params: Promise.resolve({ slug: 'copa' }) }
const req = () => new NextRequest('https://golfersplus.vercel.app/api/torneos/copa/join-info')

beforeEach(() => {
  vi.clearAllMocks()
  user = null
})

describe('GET join-info · torneo en borrador', () => {
  it('sin sesión: 200 { estado: "borrador" } sin datos del torneo ni cupo', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(null)
    joinFlow.torneoEnBorradorPorSlug.mockResolvedValueOnce(true)
    const res = await GET(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ estado: 'borrador' })
    expect(joinFlow.torneoEnBorradorPorSlug).toHaveBeenCalledWith({ admin: true }, 'copa')
    expect(joinFlow.condicionesInscripcionPublica).not.toHaveBeenCalled()
  })

  it('con sesión (no organizador): mismo 200 { estado: "borrador" }', async () => {
    user = { id: 'u1' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce(null)
    joinFlow.torneoEnBorradorPorSlug.mockResolvedValueOnce(true)
    const res = await GET(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ estado: 'borrador' })
  })

  it('slug que no existe sigue siendo 404, con y sin sesión', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(null)
    joinFlow.torneoEnBorradorPorSlug.mockResolvedValueOnce(false)
    expect((await GET(req(), params)).status).toBe(404)

    user = { id: 'u1' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce(null)
    joinFlow.torneoEnBorradorPorSlug.mockResolvedValueOnce(false)
    expect((await GET(req(), params)).status).toBe(404)
  })

  it('si no se pudo preguntar por el borrador: 500 reintentable, nunca «no existe»', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(null)
    joinFlow.torneoEnBorradorPorSlug.mockRejectedValueOnce({ code: '57014' })
    const res = await GET(req(), params)
    expect(res.status).toBe(500)
    expect((await res.json()).error).toBe('lookup_failed')
    expect(captureError).toHaveBeenCalledWith({ code: '57014' }, expect.objectContaining({ context: 'join-info.borrador' }))
  })
})

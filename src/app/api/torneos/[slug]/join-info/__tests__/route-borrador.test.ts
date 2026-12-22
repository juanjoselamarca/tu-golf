// LB-13 (QA inscripción 29-nov): el link de invitación de un torneo en borrador respondía 404 y la pantalla
// decía «Este torneo no existe o el link es incorrecto». Ahora join-info distingue «existe pero sigue en
// borrador» (200 `{ estado: 'borrador' }`, sin datos del torneo: el borrador sigue oculto) de «no existe» (404).
// La distinción sale de la MISMA lectura de la ficha (Fable E v1: sin segunda consulta ni carrera).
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
  fetchJoinInfo: vi.fn(),
  FICHA_EN_BORRADOR: 'borrador' as const,
}))
vi.mock('@/lib/data/tournaments/joinFlow', () => joinFlow)
const tournamentCapacity = vi.hoisted(() => vi.fn())
vi.mock('@/lib/data/tournaments/enrollPlayer', () => ({ tournamentCapacity }))

import { GET } from '../route'

const params = { params: Promise.resolve({ slug: 'copa' }) }
const req = () => new NextRequest('https://golfersplus.vercel.app/api/torneos/copa/join-info')

beforeEach(() => {
  vi.clearAllMocks()
  user = null
})

describe('GET join-info · torneo en borrador', () => {
  it('sin sesión: 200 { estado: "borrador" } sin datos del torneo ni cupo', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce('borrador')
    const res = await GET(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ estado: 'borrador' })
    expect(tournamentCapacity).not.toHaveBeenCalled()
  })

  it('con sesión (no organizador): mismo 200 { estado: "borrador" }', async () => {
    user = { id: 'u1' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce('borrador')
    const res = await GET(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ estado: 'borrador' })
  })

  it('el organizador abre el link de su borrador: recibe la ficha con esOrganizador', async () => {
    user = { id: 'o1' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce({
      tournament: { id: 't1', status: 'draft', organizer_id: 'o1' }, profile: null, alreadyRegistered: false, capacity: null, esOrganizador: true,
    })
    expect((await (await GET(req(), params)).json()).esOrganizador).toBe(true)

    user = { id: 'u2' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce({
      tournament: { id: 't1', status: 'open', organizer_id: 'o1' }, profile: null, alreadyRegistered: false, capacity: null, esOrganizador: false,
    })
    expect((await (await GET(req(), params)).json()).esOrganizador).toBe(false)
  })

  it('slug que no existe sigue siendo 404, con y sin sesión', async () => {
    joinFlow.fetchJoinInfoPublica.mockResolvedValueOnce(null)
    expect((await GET(req(), params)).status).toBe(404)
    user = { id: 'u1' }
    joinFlow.fetchJoinInfo.mockResolvedValueOnce(null)
    expect((await GET(req(), params)).status).toBe(404)
  })
})

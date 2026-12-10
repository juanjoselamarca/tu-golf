import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

const USER = '11111111-1111-4111-8111-111111111111'
const OTRO = '22222222-2222-4222-8222-222222222222'
const ESTE = '33333333-3333-4333-8333-333333333333'

let usuario: { id: string } | null = { id: USER }
let torneo: { id: string; organizer_id: string; date_start: string } | null = { id: ESTE, organizer_id: USER, date_start: '2026-12-10' }

vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: usuario } }) },
    from: () => {
      const b: Record<string, unknown> = {}
      for (const m of ['select', 'eq']) b[m] = () => b
      b.maybeSingle = async () => ({ data: torneo, error: null })
      return b
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({}) }))
const ADMIN = '44444444-4444-4444-8444-444444444444'
let accessError: Error | null = null
const memberTournamentIdsWith = vi.fn()
vi.mock('@/lib/data/tournaments/access', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/access')>()),
  memberTournamentIdsWith: (...a: unknown[]) => memberTournamentIdsWith(...a),
  getTournamentAccess: async (svc: unknown, t: { id: string; organizer_id?: string | null }, userId: string) => {
    if (accessError) throw accessError
    const { ownerOnlyAccess, accessByTournament } = await import('@/lib/data/tournaments/__fixtures__/tournament-access')
    return userId === ADMIN ? accessByTournament({ [ESTE]: { [ADMIN]: 'admin' } })(svc, t, userId) : ownerOnlyAccess(svc, t, userId)
  },
}))

const evento = {
  id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', organizer_id: USER,
  primero: { id: ESTE, slug: 'ryder', name: 'Ryder', status: 'open' },
  segundo: { id: OTRO, slug: 'ph', name: 'Padre-Hijo', status: 'draft' },
}
const fetchEventoDelTorneo = vi.fn()
const crearVinculo = vi.fn()
const actualizarVinculo = vi.fn()
const borrarVinculo = vi.fn()
const listarTorneosVinculables = vi.fn()
const ambosSinEmpezar = vi.fn()
vi.mock('@/lib/data/torneos-dos-formatos', async (orig) => {
  const real = await orig<typeof import('@/lib/data/torneos-dos-formatos')>()
  return {
    ...real,
    fetchEventoDelTorneo: (...a: unknown[]) => fetchEventoDelTorneo(...a),
    crearVinculo: (...a: unknown[]) => crearVinculo(...a),
    actualizarVinculo: (...a: unknown[]) => actualizarVinculo(...a),
    borrarVinculo: (...a: unknown[]) => borrarVinculo(...a),
    listarTorneosVinculables: (...a: unknown[]) => listarTorneosVinculables(...a),
    ambosSinEmpezar: (...a: unknown[]) => ambosSinEmpezar(...a),
  }
})

import { GET, POST, PATCH, DELETE } from './route'
import { captureError } from '@/lib/error-tracking'

const props = { params: Promise.resolve({ slug: 'ryder' }) }
const req = (body?: unknown) => ({ json: async () => body } as unknown as NextRequest)

beforeEach(() => {
  usuario = { id: USER }
  torneo = { id: ESTE, organizer_id: USER, date_start: '2026-12-10' }
  vi.clearAllMocks()
  accessError = null
  fetchEventoDelTorneo.mockResolvedValue(null)
  ambosSinEmpezar.mockResolvedValue(true)
  memberTournamentIdsWith.mockResolvedValue([OTRO])
  listarTorneosVinculables.mockResolvedValue([{ id: OTRO, slug: 'ph', name: 'Padre-Hijo', status: 'draft', date_start: '2026-12-10', mismaFecha: true }])
})

describe('/api/torneos/[slug]/dos-formatos', () => {
  it('sin sesión 401; torneo ajeno 403; inexistente 404', async () => {
    usuario = null
    expect((await GET(req(), props)).status).toBe(401)
    usuario = { id: USER }
    torneo = { id: ESTE, organizer_id: OTRO, date_start: '2026-12-10' }
    expect((await POST(req({ otroTorneoId: OTRO, nombre: 'X', esteArriba: true }), props)).status).toBe(403)
    torneo = null
    expect((await DELETE(req(), props)).status).toBe(404)
    expect(crearVinculo).not.toHaveBeenCalled()
  })

  it('GET sin vínculo trae los candidatos', async () => {
    const res = await GET(req(), props)
    const json = await res.json()
    expect(json.vinculo).toBeNull()
    expect(json.candidatos).toHaveLength(1)
    expect(listarTorneosVinculables.mock.calls[0][1]).toBe(USER)
    expect(listarTorneosVinculables.mock.calls[0][3]).toBeUndefined()
    expect(memberTournamentIdsWith).not.toHaveBeenCalled()
  })

  it('a un admin solo se le ofrecen los torneos del dueño donde puede vincular (edit + members.manage)', async () => {
    usuario = { id: ADMIN }
    await GET(req(), props)
    expect(memberTournamentIdsWith).toHaveBeenCalledWith(expect.anything(), ADMIN, ['tournament.edit', 'members.manage'])
    expect(listarTorneosVinculables.mock.calls[0][1]).toBe(USER)
    expect(listarTorneosVinculables.mock.calls[0][3]).toEqual([OTRO])
  })

  it('GET con vínculo: compartible solo con los dos públicos', async () => {
    fetchEventoDelTorneo.mockResolvedValue(evento)
    const json = await (await GET(req(), props)).json()
    expect(json.vinculo).toMatchObject({ slug: 'lb-open-x', compartible: false })
    expect(listarTorneosVinculables).not.toHaveBeenCalled()
    fetchEventoDelTorneo.mockResolvedValue({ ...evento, segundo: { ...evento.segundo, status: 'open' } })
    expect((await (await GET(req(), props)).json()).vinculo.compartible).toBe(true)
  })

  it('POST arma el orden explícito según esteArriba', async () => {
    crearVinculo.mockResolvedValue({ ok: true, slug: 'lb-open-x' })
    await POST(req({ otroTorneoId: OTRO, nombre: 'LB Open', esteArriba: false }), props)
    expect(crearVinculo.mock.calls[0][1]).toMatchObject({ organizerId: USER, nombre: 'LB Open', primeroId: OTRO, segundoId: ESTE })
  })

  it('un admin del torneo vincula a nombre del dueño; la lectura del acceso caída es 503', async () => {
    usuario = { id: ADMIN }
    crearVinculo.mockResolvedValue({ ok: true, slug: 'lb-open-x' })
    await POST(req({ otroTorneoId: OTRO, nombre: 'LB Open', esteArriba: true }), props)
    expect(crearVinculo.mock.calls[0][1]).toMatchObject({ organizerId: USER })
    await GET(req(), props)
    expect(listarTorneosVinculables.mock.calls[0][1]).toBe(USER)
    accessError = new Error('down')
    expect((await GET(req(), props)).status).toBe(503)
  })

  it('POST valida cuerpo y rechaza vincularse consigo mismo', async () => {
    expect((await POST(req({ otroTorneoId: 'x', nombre: 'A', esteArriba: true }), props)).status).toBe(400)
    expect((await POST(req({ otroTorneoId: OTRO, nombre: '   ', esteArriba: true }), props)).status).toBe(400)
    expect((await POST(req({ otroTorneoId: ESTE, nombre: 'A', esteArriba: true }), props)).status).toBe(400)
    expect(crearVinculo).not.toHaveBeenCalled()
  })

  it('POST no une un torneo empezado o cerrado: 409 empezado, sin crear el vínculo', async () => {
    ambosSinEmpezar.mockResolvedValue(false)
    const r = await POST(req({ otroTorneoId: OTRO, nombre: 'LB Open', esteArriba: true }), props)
    expect(r.status).toBe(409)
    expect((await r.json()).error).toBe('empezado')
    expect(ambosSinEmpezar.mock.calls[0][1]).toEqual([ESTE, OTRO])
    expect(crearVinculo).not.toHaveBeenCalled()
  })

  it('POST traduce ya_vinculado a 409', async () => {
    crearVinculo.mockResolvedValue({ ok: false, motivo: 'ya_vinculado' })
    const res = await POST(req({ otroTorneoId: OTRO, nombre: 'LB', esteArriba: true }), props)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('ya_vinculado')
  })

  it('POST maps tope_admins to 409 without reporting a failure', async () => {
    crearVinculo.mockResolvedValue({ ok: false, motivo: 'tope_admins' })
    const res = await POST(req({ otroTorneoId: OTRO, nombre: 'LB', esteArriba: true }), props)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('tope_admins')
    expect(captureError).not.toHaveBeenCalled()
  })

  it('PATCH invierte el orden guardado', async () => {
    fetchEventoDelTorneo.mockResolvedValue(evento)
    actualizarVinculo.mockResolvedValue({ ok: true, slug: 'lb-open-x' })
    await PATCH(req({ nombre: 'LB Open', invertirOrden: true }), props)
    expect(actualizarVinculo.mock.calls[0][1]).toEqual({ id: 'e1', nombre: 'LB Open', primeroId: OTRO, segundoId: ESTE })
  })

  it('PATCH maps tope_admins to 409 without reporting a failure', async () => {
    fetchEventoDelTorneo.mockResolvedValue(evento)
    actualizarVinculo.mockResolvedValue({ ok: false, motivo: 'tope_admins' })
    const res = await PATCH(req({ nombre: 'LB Open', invertirOrden: true }), props)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('tope_admins')
    expect(captureError).not.toHaveBeenCalled()
  })

  it('PATCH sin vínculo 404', async () => {
    expect((await PATCH(req({ nombre: 'LB', invertirOrden: false }), props)).status).toBe(404)
  })

  it('DELETE borra el evento del torneo y devuelve el panel sin vínculo', async () => {
    fetchEventoDelTorneo.mockResolvedValueOnce(evento).mockResolvedValueOnce(null)
    borrarVinculo.mockResolvedValue({ ok: true })
    const json = await (await DELETE(req(), props)).json()
    expect(borrarVinculo.mock.calls[0][1]).toBe('e1')
    expect(json.vinculo).toBeNull()
  })

  it.each(['in_progress', 'closed'])('DELETE con un torneo ya empezado (%s) no separa: 409 ya_empezo', async (status) => {
    fetchEventoDelTorneo.mockResolvedValueOnce({ ...evento, segundo: { ...evento.segundo, status } })
    borrarVinculo.mockClear()
    const res = await DELETE(req(), props)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('ya_empezo')
    expect(borrarVinculo).not.toHaveBeenCalled()
  })
})

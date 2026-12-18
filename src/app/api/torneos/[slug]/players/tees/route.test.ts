// Ruta de lote de «Confirmar los N sugeridos»: auth, una unidad del tope, permisos del organizador y respuesta por
// resultado. La escritura se prueba en `confirmar-tees.test.ts`.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGetUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mockGetUser } }) }))
let torneo: { data: unknown; error: unknown }
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => torneo; return q } }),
}))
const mockDeny = vi.fn()
vi.mock('@/lib/api/tournament-access', () => ({ denyWithoutPermission: (...a: unknown[]) => mockDeny(...a) }))
const mockRate = vi.fn()
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: (...a: unknown[]) => mockRate(...a), rateLimitHeaders: () => ({}) }))
const mockConfirmar = vi.fn()
vi.mock('@/lib/data/tournaments/confirmar-tees', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/confirmar-tees')>()),
  confirmarTeesDelTorneo: (...a: unknown[]) => mockConfirmar(...a),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { POST } from './route'
import { MENSAJE_NO_SE_CONFIRMARON } from '@/lib/data/tournaments/confirmar-tees'
import { MENSAJE_TEES_TORNEO_YA_EMPEZO } from '@/lib/torneo/confirmar-tees'
import { MENSAJE_DEMASIADOS_CAMBIOS } from '@/lib/api/gestion-en-juego'
import { MENSAJE_TEE_AJENO, MENSAJE_TEE_SIN_RATING } from '@/lib/data/tournaments/tee-del-inscrito'

const P1 = '00000000-0000-4000-8000-000000000001'
const P2 = '00000000-0000-4000-8000-000000000002'
const TA = '00000000-0000-4000-8000-0000000000a1'
const post = (body: unknown) => POST(new Request('http://x', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ slug: 's' }) })
const dos = { tees: [{ player_id: P1, tee_id: TA }, { player_id: P2, tee_id: TA }] }
const TN = '00000000-0000-4000-8000-0000000000b2'

describe('POST /api/torneos/[slug]/players/tees', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetUser.mockResolvedValue({ data: { user: { id: 'org' } } })
    torneo = { data: { id: 't1', course_id: 'cancha', organizer_id: 'org', status: 'open' }, error: null }
    mockDeny.mockResolvedValue(null)
    mockRate.mockReturnValue({ allowed: true })
    mockConfirmar.mockResolvedValue({ estado: 'ok', tees: [{ playerId: P1, teeId: TA }, { playerId: P2, teeId: TN }], tablaDeSi: 'ok' })
  })

  it('confirma todos en una petición con UNA unidad del tope de tees y el permiso de gestionar inscritos', async () => {
    const res = await post(dos)
    expect(res.status).toBe(200)
    // Devuelve el tee REAL de cada uno (P2 ya lo tenía elegido por otro organizador), no el pedido.
    expect(await res.json()).toEqual({ ok: true, tees: [{ player_id: P1, tee_id: TA }, { player_id: P2, tee_id: TN }] })
    expect(mockRate).toHaveBeenCalledTimes(1)
    expect(mockRate.mock.calls[0][0]).toBe('tee-assign:org')
    expect(mockDeny).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 't1' }), 'org', 'players.manage', expect.anything())
    expect(mockConfirmar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: 't1', course_id: 'cancha' }), [
      { playerId: P1, teeId: TA }, { playerId: P2, teeId: TA },
    ])
  })

  it('tarjeta sin re-fijar: ok con el aviso', async () => {
    mockConfirmar.mockResolvedValue({ estado: 'ok', tees: [{ playerId: P1, teeId: TA }], tablaDeSi: 'pendiente' })
    expect(await (await post(dos)).json()).toEqual({ ok: true, tees: [{ player_id: P1, tee_id: TA }], tablaDeSi: 'pendiente' })
  })

  it('parcial: 500 con el mensaje Y los tees que sí quedaron guardados (el panel los aplica)', async () => {
    mockConfirmar.mockResolvedValue({ estado: 'parcial', tees: [{ playerId: P1, teeId: TA }], tablaDeSi: 'ok' })
    const res = await post(dos)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: MENSAJE_NO_SE_CONFIRMARON, tees: [{ player_id: P1, tee_id: TA }] })
  })

  it('el torneo ya empezó: 409 con su mensaje, sin escribir (P2-1)', async () => {
    torneo = { data: { id: 't1', course_id: 'cancha', organizer_id: 'org', status: 'in_progress' }, error: null }
    const res = await post(dos)
    expect([res.status, (await res.json()).error]).toEqual([409, MENSAJE_TEES_TORNEO_YA_EMPEZO])
    expect(mockConfirmar).not.toHaveBeenCalled()
  })

  it('tope agotado: 429 con el mensaje real, sin escribir', async () => {
    mockRate.mockReturnValue({ allowed: false })
    const res = await post(dos)
    expect(res.status).toBe(429)
    expect(await res.json()).toEqual({ error: MENSAJE_DEMASIADOS_CAMBIOS })
    expect(mockConfirmar).not.toHaveBeenCalled()
  })

  it('sin sesión 401; sin permiso, la respuesta del permiso; sin escribir', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } })
    expect((await post(dos)).status).toBe(401)
    mockDeny.mockResolvedValueOnce(new Response('{}', { status: 403 }))
    expect((await post(dos)).status).toBe(403)
    expect(mockConfirmar).not.toHaveBeenCalled()
  })

  it('cuerpo inválido (vacío, ids que no son uuid, jugador repetido): 400', async () => {
    expect((await post({ tees: [] })).status).toBe(400)
    expect((await post({ tees: [{ player_id: 'x', tee_id: TA }] })).status).toBe(400)
    expect((await post({ tees: [{ player_id: P1, tee_id: TA }, { player_id: P1, tee_id: TA }] })).status).toBe(400)
    expect(mockConfirmar).not.toHaveBeenCalled()
  })

  it('torneo inexistente 404; tee ajeno 409 con su mensaje; error 500 con mensaje para el organizador', async () => {
    torneo = { data: null, error: null }
    expect((await post(dos)).status).toBe(404)
    torneo = { data: { id: 't1', course_id: 'cancha', status: 'open' }, error: null }
    mockConfirmar.mockResolvedValueOnce({ estado: 'tee_invalido', motivo: 'otra_cancha' })
    const ajeno = await post(dos)
    expect([ajeno.status, (await ajeno.json()).error]).toEqual([409, MENSAJE_TEE_AJENO])
    mockConfirmar.mockResolvedValueOnce({ estado: 'tee_invalido', motivo: 'sin_rating' })
    const sinRating = await post(dos)
    expect([sinRating.status, (await sinRating.json()).error]).toEqual([409, MENSAJE_TEE_SIN_RATING])
    mockConfirmar.mockResolvedValueOnce({ estado: 'error' })
    const caida = await post(dos)
    expect([caida.status, (await caida.json()).error]).toEqual([500, MENSAJE_NO_SE_CONFIRMARON])
  })
})

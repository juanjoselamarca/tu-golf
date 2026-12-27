// El reclamo legítimo que SIGUE vivo: el invitado de un TORNEO que crea cuenta
// reclama su jugador con el `guestId` de su propio dispositivo
// (`players.pending_user_id`), nunca por nombre. Fija que apagar el reclamo de
// ronda libre por nombre (02-oct-2026) no lo tocó.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const getUser = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser } })),
}))

// Token del invitado: "tok-<guestId>" es el válido (el real es un HMAC con la service key).
vi.mock('@/lib/guest-token', () => ({
  verifyGuestToken: (id: string, tok: string) => !!id && tok === `tok-${id}`,
}))

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: () => ({ allowed: true }),
  rateLimitHeaders: () => ({}),
}))

// Workflow que lleva las tarjetas cerradas al historial.
const start = vi.hoisted(() => vi.fn())
const after = vi.hoisted(() => vi.fn())
const captureError = vi.hoisted(() => vi.fn())
vi.mock('workflow/api', () => ({ start }))
vi.mock('next/server', async (original) => ({ ...(await original<typeof import('next/server')>()), after }))
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/data/tournaments/historial-del-cierre', () => ({ historialDelReclamo: vi.fn(), guardarRondasDelReclamo: vi.fn() }))

// Admin client fake: respuestas por tabla + registro de filtros y updates.
type Filtro = [string, unknown]
const updates: Array<{ table: string; values: Record<string, unknown>; filtros: Filtro[] }> = []
let tournament: { id: string } | null
let guestPlayer: { id: string; player_name: string | null; user_id: string | null } | null
let existingPlayer: { id: string } | null
let profile: { name: string | null } | null
/** Otra cuenta lo reclamó entre la lectura y la escritura: el update no toca ninguna fila. */
let carreraPerdida = false
let fallaLectura: string | null
const playerLookups: Filtro[][] = []

function builder(table: string) {
  const filtros: Filtro[] = []
  let update: Record<string, unknown> | null = null
  const b = {
    select: () => b,
    eq: (col: string, val: unknown) => {
      filtros.push([col, val])
      return b
    },
    update: (values: Record<string, unknown>) => {
      update = values
      return b
    },
    maybeSingle: async () => {
      if (table === fallaLectura) return { data: null, error: { message: 'timeout' } }
      if (table === 'tournaments') return { data: tournament }
      if (table === 'profiles') return { data: profile }
      if (table === 'players') {
        playerLookups.push([...filtros])
        const porGuest = filtros.some(([c]) => c === 'pending_user_id')
        return { data: porGuest ? guestPlayer : existingPlayer }
      }
      return { data: null }
    },
    then: (resolve: (v: { data?: unknown; error: unknown }) => void) => {
      if (update) updates.push({ table, values: update, filtros: [...filtros] })
      resolve({ data: carreraPerdida ? [] : [{ id: 'p1' }], error: null })
    },
  }
  return b
}
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({ from: (t: string) => builder(t) }),
}))

import { POST } from '../route'
import { guardarRondasDelReclamo, historialDelReclamo } from '@/lib/data/tournaments/historial-del-cierre'

const USER = '11111111-1111-4111-8111-111111111111'
const GUEST = '22222222-2222-4222-8222-222222222222'
const TOKEN = `tok-${GUEST}`

function req(body: unknown) {
  return new NextRequest('https://golfersplus.vercel.app/api/torneos/copa/guest-claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}
const params = { params: Promise.resolve({ slug: 'copa' }) }

beforeEach(() => {
  updates.length = 0
  playerLookups.length = 0
  getUser.mockResolvedValue({ data: { user: { id: USER } } })
  tournament = { id: 't1' }
  guestPlayer = { id: 'p1', player_name: 'Juan Pérez', user_id: null }
  existingPlayer = null
  profile = { name: null }
  carreraPerdida = false
  fallaLectura = null
  start.mockReset().mockResolvedValue(undefined)
  after.mockReset()
  captureError.mockReset()
  vi.mocked(guardarRondasDelReclamo).mockReset()
})

describe('POST /api/torneos/[slug]/guest-claim (reclamo por guestId, no por nombre)', () => {
  it('vincula el jugador cuyo pending_user_id es el guestId y limpia el pending', async () => {
    const res = await POST(req({ guestId: GUEST, guestToken: TOKEN }), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, playerId: 'p1' })
    // Se buscó por guestId del dispositivo, nunca por nombre.
    expect(playerLookups[0]).toEqual([['tournament_id', 't1'], ['pending_user_id', GUEST]])
    expect(playerLookups.flat().some(([c]) => c === 'player_name')).toBe(false)
    expect(updates).toContainEqual({
      table: 'players',
      values: { user_id: USER, pending_user_id: null },
      filtros: [['id', 'p1'], ['pending_user_id', GUEST]],
    })
  })

  it('409 si ese jugador ya tiene dueño', async () => {
    guestPlayer = { id: 'p1', player_name: 'Juan Pérez', user_id: 'otro' }
    const res = await POST(req({ guestId: GUEST, guestToken: TOKEN }), params)
    expect(res.status).toBe(409)
    expect(updates).toEqual([])
  })

  it('404 si el guestId no corresponde a ningún invitado del torneo', async () => {
    guestPlayer = null
    const res = await POST(req({ guestId: GUEST, guestToken: TOKEN }), params)
    expect(res.status).toBe(404)
    expect(updates).toEqual([])
  })

  it('403 sin el token del invitado o con uno que no es de ese guestId: no vincula (16-oct)', async () => {
    // El guestId se leía de players con la anon key: con sólo él, cualquier cuenta
    // se quedaba con la tarjeta de cualquier invitado.
    for (const body of [{ guestId: GUEST }, { guestId: GUEST, guestToken: 'tok-otro' }, { guestId: GUEST, guestToken: 42 }]) {
      const res = await POST(req(body), params)
      expect(res.status).toBe(403)
      expect((await res.json()).error).toBe('invalid_guest_token')
    }
    expect(updates).toEqual([])
    expect(playerLookups).toEqual([])
  })

  it('401 sin sesión y 400 con guestId inválido', async () => {
    expect((await POST(req({ guestId: 'no-uuid' }), params)).status).toBe(400)
    getUser.mockResolvedValue({ data: { user: null } })
    expect((await POST(req({ guestId: GUEST, guestToken: TOKEN }), params)).status).toBe(401)
  })
})

describe('guest-claim: las tarjetas cerradas siendo invitado llegan al historial (27-dic)', () => {
  const reclamar = () => POST(req({ guestId: GUEST, guestToken: TOKEN }), params)

  it('arranca el workflow del jugador, ya vinculado', async () => {
    start.mockImplementation(async () => { expect(updates.some(u => u.table === 'players')).toBe(true) })
    expect((await reclamar()).status).toBe(200)
    expect(start).toHaveBeenCalledWith(historialDelReclamo, ['p1'])
    expect(after).not.toHaveBeenCalled()
  })

  it('si el workflow no arranca, las guarda después de responder', async () => {
    start.mockRejectedValue(new Error('sin workflow'))
    expect((await reclamar()).status).toBe(200)
    expect(captureError).toHaveBeenCalled()
    after.mock.calls[0][0]()
    expect(guardarRondasDelReclamo).toHaveBeenCalledWith('p1')
  })

  it('si otra cuenta lo reclamó entre medio, 409 y no toca su historial', async () => {
    carreraPerdida = true
    const res = await reclamar()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('already_claimed')
    expect(start).not.toHaveBeenCalled()
  })

  it.each(['tournaments', 'players'])('una lectura fallida de %s es 500, no «no existe», y no vincula', async (tabla) => {
    fallaLectura = tabla
    expect((await reclamar()).status).toBe(500)
    expect(updates).toEqual([])
  })
})

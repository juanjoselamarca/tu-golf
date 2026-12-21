// Alta de invitado por el organizador con su tee de salida: se valida antes de inscribir, se escribe después, y si la
// escritura falla el invitado queda inscrito con aviso (nunca un error que invite a repetir el alta).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { NextRequest } from 'next/server'

vi.mock('@/lib/data/tournaments/access', async (orig) =>
  (await import('@/lib/data/tournaments/__fixtures__/tournament-access')).withOwnerOnlyAccess(await orig()))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'org' } } }) } }),
}))
/** Orden real de lo que pasa: el tee va después del alta y antes de colocarlo en su grupo. */
const pasos: unknown[] = []
let teeError: { message: string } | null
let tee: { data: { course_id: string; rating?: number | null; slope?: number | null } | null; error: { message: string } | null }
vi.mock('@/lib/supabaseAdmin', () => ({
  createAdminClient: () => ({
    from: (t: string) => {
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = () => q
      q.update = (v: unknown) => { pasos.push([t, v]); return q }
      q.single = async () => ({ data: { id: 'T', organizer_id: 'org', course_id: 'c1', status: 'open', hcp_calc_mode: 'whs', courses: null }, error: null })
      q.maybeSingle = async () => tee
      q.then = (r: (v: unknown) => void) => r({ error: teeError })
      return q
    },
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: () => ({ allowed: true }), rateLimitHeaders: () => ({}) }))
const captureError = vi.hoisted(() => vi.fn())
vi.mock('@/lib/error-tracking', () => ({ captureError }))
vi.mock('@/lib/data/tournaments/enrollPlayer', () => ({
  enrollPlayer: async () => { pasos.push('alta'); return { ok: true, playerId: 'p1' } },
}))
vi.mock('@/lib/api/gestion-en-juego', async (orig) => ({ ...(await orig<object>()), leerTorneoParaColocar: async () => ({ id: 'T' }) }))
vi.mock('@/lib/data/tournaments/colocarInscrito', () => ({
  prechequearAltaConGrupo: async () => null,
  colocarInscrito: async () => { pasos.push('grupo'); return { ok: true } },
}))
/** Carta hermana (LB-24): el único tee de otra ficha que vale. */
const HERMANO = '55555555-5555-4555-8555-555555555555'
vi.mock('@/lib/data/tournaments/tabla-si-del-match', () => ({
  avisoDeTablaDeSi: () => ({}),
  alinearTeeYRefijarDelInscrito: async () => 'ok',
  contextoTeesDelTorneo: async () => ({ cartaPorTee: new Map([[HERMANO, 'c2']]) }),
}))

import { POST } from './route'

const TEE = '33333333-3333-4333-8333-333333333333'
const alta = (extra: object) => POST(
  { json: async () => ({ mode: 'guest', guestName: 'Ana', handicapIndex: 12, ...extra }) } as unknown as NextRequest,
  { params: Promise.resolve({ slug: 's' }) },
)

beforeEach(() => {
  pasos.length = 0
  teeError = null
  tee = { data: { course_id: 'c1', rating: 71.2, slope: 128 }, error: null }
  captureError.mockReset()
})

describe('POST players · tee del invitado', () => {
  it('válido: inscribe y guarda el tee', async () => {
    const res = await alta({ teeId: TEE })
    expect(await res.json()).toEqual({ ok: true, playerId: 'p1' })
    expect(pasos).toEqual(['alta', ['players', { tee_id: TEE }]])
  })

  it('con grupo: el tee se escribe ANTES de colocarlo (su tarjeta nace con él)', async () => {
    expect((await alta({ teeId: TEE, groupId: HERMANO })).status).toBe(200)
    expect(pasos).toEqual(['alta', ['players', { tee_id: TEE }], 'grupo'])
  })

  it('de la carta hermana («rojo · Damas»): vale', async () => {
    tee = { data: { course_id: 'c2', rating: 72.4, slope: 131 }, error: null }
    expect((await alta({ teeId: HERMANO })).status).toBe(200)
  })

  it.each([
    ['de otra cancha', TEE, { course_id: 'c9' }],
    ['que no existe', TEE, null],
    ['que no es un id', 'azul', null],
  ])('%s: 400 en español y no inscribe', async (_n, teeId, data) => {
    tee = { data, error: null }
    const res = await alta({ teeId })
    expect(res.status).toBe(400)
    expect((await res.json()).message).toBe('Ese tee no es de la cancha del torneo. Elige otro.')
    expect(pasos).toEqual([])
  })

  it('del torneo pero sin slope: 400 con su mensaje y no inscribe', async () => {
    tee = { data: { course_id: 'c1', rating: 71.2, slope: null }, error: null }
    const res = await alta({ teeId: TEE })
    expect(res.status).toBe(400)
    expect((await res.json()).message).toBe('Ese tee no tiene rating ni slope. Elige otro.')
    expect(pasos).toEqual([])
  })

  it('no se pudo leer el tee: 500 y no inscribe', async () => {
    tee = { data: null, error: { message: 'timeout' } }
    expect((await alta({ teeId: TEE })).status).toBe(500)
    expect(pasos).toEqual([])
  })

  it.each([{}, { teeId: null }])('ausente %j: inscribe sin tocar el tee', async (extra) => {
    expect((await alta(extra)).status).toBe(200)
    expect(pasos).toEqual(['alta'])
  })

  it('falla al escribir el tee: queda inscrito, con aviso, y se registra', async () => {
    teeError = { message: 'timeout' }
    const res = await alta({ teeId: TEE })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, playerId: 'p1', teeSinGuardar: true })
    expect(captureError).toHaveBeenCalledWith(teeError, expect.objectContaining({ context: 'api.organizador.players.tee' }))
  })
})

// LB Open (simulación 6-dic): el jugador CON cuenta quedaba sin tee porque la ruta descartaba el teeId en 'registered'.
describe('POST players · tee del jugador con cuenta', () => {
  const USER = '44444444-4444-4444-8444-444444444444'
  const altaConCuenta = (extra: object) => POST(
    { json: async () => ({ mode: 'registered', userId: USER, ...extra }) } as unknown as NextRequest,
    { params: Promise.resolve({ slug: 's' }) },
  )

  it('válido: inscribe y guarda el tee', async () => {
    const res = await altaConCuenta({ teeId: TEE })
    expect(await res.json()).toEqual({ ok: true, playerId: 'p1' })
    expect(pasos).toEqual(['alta', ['players', { tee_id: TEE }]])
  })

  it('de otra cancha: 400 y no inscribe', async () => {
    tee = { data: { course_id: 'c9' }, error: null }
    expect((await altaConCuenta({ teeId: TEE })).status).toBe(400)
    expect(pasos).toEqual([])
  })

  it('sin tee: inscribe sin tocarlo', async () => {
    expect((await altaConCuenta({})).status).toBe(200)
    expect(pasos).toEqual(['alta'])
  })

  it('falla al escribir el tee: queda inscrito con aviso', async () => {
    teeError = { message: 'timeout' }
    expect(await (await altaConCuenta({ teeId: TEE })).json()).toEqual({ ok: true, playerId: 'p1', teeSinGuardar: true })
  })
})

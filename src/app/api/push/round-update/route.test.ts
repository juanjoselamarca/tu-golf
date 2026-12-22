/**
 * POST /api/push/round-update — orden de las comprobaciones y señal de
 * reintento (review #449 M1 / M2).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const getUser = vi.fn()
/** `is_ronda_manager` asked with the caller's client. */
const rpc = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser }, rpc })),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({}) }))

const loadRoundAccess = vi.fn()
const loadRoundForPush = vi.fn()
vi.mock('@/lib/push/round-snapshot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/push/round-snapshot')>()),
  loadRoundAccess: (...a: unknown[]) => loadRoundAccess(...a),
  loadRoundForPush: (...a: unknown[]) => loadRoundForPush(...a),
}))

const pushRoundUpdate = vi.fn()
vi.mock('@/lib/push/round-update', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/push/round-update')>()),
  pushRoundUpdate: (...a: unknown[]) => pushRoundUpdate(...a),
}))

const checkRateLimit = vi.fn()
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/rate-limit')>()),
  checkRateLimit: (...a: unknown[]) => checkRateLimit(...a),
}))

const avanzarLlaveTrasCerrarTarjeta = vi.fn()
vi.mock('@/lib/data/tournaments/llave-reconciliar', () => ({
  avanzarLlaveTrasCerrarTarjeta: (...a: unknown[]) => avanzarLlaveTrasCerrarTarjeta(...a),
}))

const afterTasks: Array<() => unknown> = []
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => unknown) => { afterTasks.push(task) },
}))
/** Corre lo que la ruta dejó para después de responder. */
async function correrAfter() {
  for (const task of afterTasks.splice(0)) await task()
}

import { POST } from './route'

const CODIGO = 'ABC123'
const SCORER = '11111111-1111-4111-8111-111111111111'
const STRANGER = '22222222-2222-4222-8222-222222222222'
const JUGADOR_ID = '33333333-3333-4333-8333-333333333333'

const ACCESS = {
  rondaId: 'r1',
  estado: 'en_curso',
  participants: { creadorId: SCORER, adminUserId: null, playerUserIds: [], playerIds: [JUGADOR_ID], teamScorerUserIds: [] },
}
const SNAPSHOT = { ...ACCESS, codigo: CODIGO, courseName: 'Los Leones', holes: 18, players: [] }

function post(body: unknown, ip = '10.0.0.1') {
  return POST(new NextRequest('http://localhost/api/push/round-update', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  }))
}

const roundBucketCalls = () => checkRateLimit.mock.calls.filter(([key]) => String(key).startsWith('push-round-codigo:'))

beforeEach(() => {
  vi.clearAllMocks()
  checkRateLimit.mockReturnValue({ allowed: true, remaining: 10, resetAt: Date.now() + 60_000 })
  loadRoundAccess.mockResolvedValue(ACCESS)
  loadRoundForPush.mockResolvedValue(SNAPSHOT)
  rpc.mockResolvedValue({ data: false, error: null, status: 200 })
  pushRoundUpdate.mockResolvedValue({ status: 'sent', sent: 1, failed: 0, transientFailed: 0, cleaned: 0, finished: false })
  avanzarLlaveTrasCerrarTarjeta.mockReset().mockResolvedValue(undefined)
  afterTasks.length = 0
})

describe('llave de match play al cerrar la tarjeta', () => {
  const cerrada = () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    loadRoundAccess.mockResolvedValue({ ...ACCESS, estado: 'finalizada' })
    loadRoundForPush.mockResolvedValue({ ...SNAPSHOT, formato: 'match_play' })
  }

  it('primero el aviso y la respuesta; la llave avanza después de responder (after), con la tarjeta', async () => {
    cerrada()
    const orden: string[] = []
    pushRoundUpdate.mockImplementation(async () => { orden.push('aviso'); return { status: 'sent', sent: 1, failed: 0, transientFailed: 0, cleaned: 0, finished: true } })
    avanzarLlaveTrasCerrarTarjeta.mockImplementation(async () => { orden.push('llave') })
    const res = await post({ codigo: CODIGO })
    orden.push('respuesta')
    expect(res.status).toBe(200)
    expect(avanzarLlaveTrasCerrarTarjeta).not.toHaveBeenCalled()
    await correrAfter()
    expect(orden).toEqual(['aviso', 'respuesta', 'llave'])
    expect(avanzarLlaveTrasCerrarTarjeta).toHaveBeenCalledWith({}, { rondaId: 'r1', formato: 'match_play', estado: 'finalizada' })
  })

  it('una llave que tarda o falla no frena ni cambia el aviso', async () => {
    cerrada()
    avanzarLlaveTrasCerrarTarjeta.mockImplementation(() => new Promise(() => {}))
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    expect(pushRoundUpdate).toHaveBeenCalled()
    avanzarLlaveTrasCerrarTarjeta.mockRejectedValue(new Error('red'))
    expect((await post({ codigo: CODIGO })).status).toBe(200)
  })

  it('un aviso que falla no salta la llave', async () => {
    cerrada()
    pushRoundUpdate.mockRejectedValue(new Error('push'))
    expect((await post({ codigo: CODIGO })).status).toBe(500)
    await correrAfter()
    expect(avanzarLlaveTrasCerrarTarjeta).toHaveBeenCalledTimes(1)
  })

  it('quien no participa no la dispara', async () => {
    getUser.mockResolvedValue({ data: { user: { id: STRANGER } } })
    await post({ codigo: CODIGO })
    await correrAfter()
    expect(avanzarLlaveTrasCerrarTarjeta).not.toHaveBeenCalled()
  })
})

describe('presupuesto por ronda — sólo lo gasta quien participa (M2)', () => {
  it('un usuario que NO participa recibe 403 sin consumir el bucket de la ronda ni cargar el snapshot', async () => {
    getUser.mockResolvedValue({ data: { user: { id: STRANGER } } })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(403)
    expect(roundBucketCalls()).toHaveLength(0)
    expect(loadRoundForPush).not.toHaveBeenCalled()
    expect(pushRoundUpdate).not.toHaveBeenCalled()
  })

  it('un jugadorId inventado sin sesión recibe 403 sin consumir el bucket de la ronda', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const res = await post({ codigo: CODIGO, jugadorId: STRANGER })
    expect(res.status).toBe(403)
    expect(roundBucketCalls()).toHaveLength(0)
  })

  it('el creador consume el bucket de la ronda y empuja', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    expect(roundBucketCalls()).toEqual([[`push-round-codigo:${CODIGO}`, 12, 60_000]])
    expect(loadRoundForPush).toHaveBeenCalledTimes(1)
    expect(pushRoundUpdate).toHaveBeenCalledTimes(1)
  })

  it('el invitado con su jugadorId real también', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const res = await post({ codigo: CODIGO, jugadorId: JUGADOR_ID })
    expect(res.status).toBe(200)
    expect(roundBucketCalls()).toHaveLength(1)
  })

  it('con el bucket de la ronda agotado, el participante recibe 429 antes del snapshot', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    checkRateLimit.mockImplementation((key: string) => ({ allowed: !key.startsWith('push-round-codigo:'), remaining: 0, resetAt: Date.now() + 1000 }))
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(429)
    expect(loadRoundForPush).not.toHaveBeenCalled()
  })

  it('una ronda finalizada no pasa por el bucket de la ronda', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    loadRoundAccess.mockResolvedValue({ ...ACCESS, estado: 'finalizada' })
    pushRoundUpdate.mockResolvedValue({ status: 'sent', sent: 1, failed: 0, transientFailed: 0, cleaned: 0, finished: true })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    expect(roundBucketCalls()).toHaveLength(0)
  })
})

describe('resultado final con fallos transitorios → 502 para que el cliente reintente (M1)', () => {
  it('finished && fallo transitorio → 502 con los conteos', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    pushRoundUpdate.mockResolvedValue({ status: 'sent', sent: 2, failed: 1, transientFailed: 1, cleaned: 0, finished: true })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(502)
    await expect(res.json()).resolves.toMatchObject({ sent: 2, failed: 1, transientFailed: 1, finished: true })
  })

  it('finished con SÓLO suscripciones muertas (410, ya borradas) → 200: reintentar no alcanza a nadie (review 5, I-2)', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    pushRoundUpdate.mockResolvedValue({ status: 'sent', sent: 2, failed: 1, transientFailed: 0, cleaned: 1, finished: true })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ failed: 1, transientFailed: 0, cleaned: 1, finished: true })
  })

  it('en curso con fallos → 200 (el próximo guardado trae el estado nuevo)', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    pushRoundUpdate.mockResolvedValue({ status: 'sent', sent: 2, failed: 1, transientFailed: 1, cleaned: 0, finished: false })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
  })

  it('finalizada entregada a todos → 200', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    pushRoundUpdate.mockResolvedValue({ status: 'sent', sent: 3, failed: 0, transientFailed: 0, cleaned: 1, finished: true })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
  })
})

describe('entradas', () => {
  it('sin sesión ni jugadorId → 401 sin leer la ronda', async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(401)
    expect(loadRoundAccess).not.toHaveBeenCalled()
  })

  it('ronda inexistente → 404', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    loadRoundAccess.mockResolvedValue(null)
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(404)
    expect(roundBucketCalls()).toHaveLength(0)
  })

  it('la lectura de la ronda falla → 500 reportado, no un 404 silencioso', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    loadRoundAccess.mockRejectedValue(new Error('loadRoundAccess: 42703 column does not exist'))
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(500)
    expect(roundBucketCalls()).toHaveLength(0)
  })
})

describe('ronda en curso sin puntajes (primer aviso con el primer puntaje, 23-oct-2026)', () => {
  it('→ 200 con skipped y sin reintento', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    pushRoundUpdate.mockResolvedValue({ status: 'skipped', reason: 'sin_puntajes' })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({ skipped: 'sin_puntajes', sent: 0, finished: false })
  })
})

describe('un celular por equipo: el anotador de un equipo no es jugador de la ronda', () => {
  const ANOTADOR = '44444444-4444-4444-8444-444444444444'
  const CON_ANOTADOR = { ...ACCESS, participants: { ...ACCESS.participants, teamScorerUserIds: [ANOTADOR] } }

  it('quien anota un equipo puede avisar a los seguidores', async () => {
    loadRoundAccess.mockResolvedValue(CON_ANOTADOR)
    getUser.mockResolvedValue({ data: { user: { id: ANOTADOR } } })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    expect(pushRoundUpdate).toHaveBeenCalledTimes(1)
  })

  it('una cuenta que no anota nada sigue recibiendo 403', async () => {
    loadRoundAccess.mockResolvedValue(CON_ANOTADOR)
    getUser.mockResolvedValue({ data: { user: { id: STRANGER } } })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(403)
    expect(pushRoundUpdate).not.toHaveBeenCalled()
  })
})

describe('a tournament admin with play.run (is_ronda_manager)', () => {
  it('may notify the followers of a card it scores without being a participant', async () => {
    getUser.mockResolvedValue({ data: { user: { id: STRANGER } } })
    rpc.mockResolvedValue({ data: true, error: null, status: 200 })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('is_ronda_manager', { p_ronda_id: 'r1' })
    expect(pushRoundUpdate).toHaveBeenCalledTimes(1)
  })

  it('a base without the migration keeps the 403', async () => {
    getUser.mockResolvedValue({ data: { user: { id: STRANGER } } })
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' }, status: 404 })
    const res = await post({ codigo: CODIGO })
    expect(res.status).toBe(403)
    expect(pushRoundUpdate).not.toHaveBeenCalled()
  })

  it('unable to ask the base (network, expired session) → 500, never a silent 403 or a push', async () => {
    getUser.mockResolvedValue({ data: { user: { id: STRANGER } } })
    for (const answer of [{ error: { code: '' }, status: 0 }, { error: { code: 'PGRST301' }, status: 401 }]) {
      rpc.mockResolvedValue({ data: null, ...answer })
      expect((await post({ codigo: CODIGO })).status).toBe(500)
    }
    expect(pushRoundUpdate).not.toHaveBeenCalled()
  })

  it('a participant or a guest never asks', async () => {
    getUser.mockResolvedValue({ data: { user: { id: SCORER } } })
    expect((await post({ codigo: CODIGO })).status).toBe(200)
    getUser.mockResolvedValue({ data: { user: null } })
    expect((await post({ codigo: CODIGO, jugadorId: JUGADOR_ID })).status).toBe(200)
    expect(rpc).not.toHaveBeenCalled()
  })
})

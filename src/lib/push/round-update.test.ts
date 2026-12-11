/**
 * pushRoundUpdate — limpieza de watchers y señal de reintento (review #449 M1).
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { after } from 'next/server'
import { buildRoundUpdatePayload, pushRoundUpdate, needsRetry } from './round-update'
import { pushTournamentUpdate } from './tournament-update'
import { captureError } from '@/lib/error-tracking'
import type { RoundPushSnapshot } from './round-snapshot'
import type { PushSender } from './deliver'
import { createFakeAdmin, filterValue, opsOf, type FakeOp, type FakeResponse } from './__tests__/fake-admin'

vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('./tournament-update', () => ({ pushTournamentUpdate: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => undefined) }))

beforeEach(() => {
  vi.mocked(pushTournamentUpdate).mockReset().mockResolvedValue({ status: 'skipped', reason: 'no_watchers' })
  vi.mocked(captureError).mockClear()
  vi.mocked(after).mockClear()
})

/** Runs what `pushRoundUpdate` left for after the response. */
async function runAfterResponse() {
  for (const [task] of vi.mocked(after).mock.calls) await (task as () => Promise<void>)()
}

const CODIGO = 'ABC123'
const EP = 'https://fcm.googleapis.com/fcm/send/dev-1'

function snapshot(estado: 'en_curso' | 'finalizada'): RoundPushSnapshot {
  return {
    rondaId: 'r1', codigo: CODIGO, courseName: 'Los Leones', holes: 18, estado, formato: 'stroke_play',
    // El grupo cerró 3 hoyos: con cero hoyos cerrados el push en curso no sale (shouldNotifySpectators).
    players: [{ nombre: 'Ana', vsPar: 1, holesCompleted: 3, totalHoles: 18 }],
    hoyosCerrados: 3,
    participants: { creadorId: 'u9', adminUserId: null, playerUserIds: [], playerIds: ['j1'], teamScorerUserIds: [] },
  }
}

/**
 * `rondas_libres.push_hoyos_avisados` de la ronda: el UPDATE condicional del candado (`... WHERE avisados < n`) como lo
 * resuelve la base. JS corre cada respuesta entera antes de la siguiente, así que es atómico como en Postgres.
 */
function candado(op: FakeOp, avisados: { value: number }): FakeResponse | undefined {
  if (op.table !== 'rondas_libres' || op.verb !== 'update') return undefined
  const n = (op.payload as { push_hoyos_avisados: number }).push_hoyos_avisados
  if (filterValue(op, 'id') !== 'r1' || filterValue(op, 'push_hoyos_avisados') !== n) throw new Error('candado mal armado')
  if (avisados.value >= n) return { data: [] }
  avisados.value = n
  return { data: [{ id: 'r1' }] }
}

/** Un usuario u1 sigue la ronda con un solo dispositivo (endpoint EP). */
function adminWithOneUserWatcher(avisados = { value: 0 }) {
  return createFakeAdmin((op: FakeOp) => {
    const claim = candado(op, avisados)
    if (claim) return claim
    if (op.table === 'round_watchers' && op.verb === 'select') return { data: [{ user_id: 'u1', push_subscription_id: null }] }
    if (op.table === 'push_subscriptions' && op.verb === 'select') {
      return { data: [{ id: 's1', user_id: 'u1', endpoint: EP, p256dh: 'p', auth: 'a' }] }
    }
    return undefined
  })
}

const gone: PushSender = async () => { throw Object.assign(new Error('Gone'), { statusCode: 410 }) }
const transient: PushSender = async () => { throw Object.assign(new Error('Service Unavailable'), { statusCode: 503 }) }
const ok: PushSender = async () => {}

describe('pushRoundUpdate — ronda en curso, la única suscripción del usuario murió (410)', () => {
  it('borra la suscripción Y el watcher del usuario: no queda una fila de round_watchers sin destino', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    const result = await pushRoundUpdate(admin, CODIGO, gone, snapshot('en_curso'))
    expect(result).toEqual({ status: 'sent', sent: 0, failed: 1, transientFailed: 0, cleaned: 1, finished: false })

    const subDeletes = opsOf(ops, 'push_subscriptions', 'delete')
    expect(subDeletes).toHaveLength(1)
    expect(filterValue(subDeletes[0], 'endpoint')).toEqual([EP])

    const watcherDeletes = opsOf(ops, 'round_watchers', 'delete')
    expect(watcherDeletes).toHaveLength(1)
    expect(filterValue(watcherDeletes[0], 'ronda_codigo')).toBe(CODIGO)
    expect(filterValue(watcherDeletes[0], 'user_id')).toEqual(['u1'])
  })

  it('un fallo transitorio no borra nada', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    const result = await pushRoundUpdate(admin, CODIGO, transient, snapshot('en_curso'))
    expect(result).toEqual({ status: 'sent', sent: 0, failed: 1, transientFailed: 1, cleaned: 0, finished: false })
    expect(opsOf(ops, 'push_subscriptions', 'delete')).toHaveLength(0)
    expect(opsOf(ops, 'round_watchers', 'delete')).toHaveLength(0)
  })
})

describe('pushRoundUpdate — resultado final', () => {
  it('entregado: se retira el watcher del usuario y no hace falta reintentar', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    const result = await pushRoundUpdate(admin, CODIGO, ok, snapshot('finalizada'))
    expect(result).toEqual({ status: 'sent', sent: 1, failed: 0, transientFailed: 0, cleaned: 0, finished: true })
    expect(needsRetry(result)).toBe(false)
    // Se retira por las dos vías: el dispositivo que recibió y el usuario dueño.
    const watcherDeletes = opsOf(ops, 'round_watchers', 'delete')
    expect(watcherDeletes.map(o => filterValue(o, 'push_subscription_id') ?? filterValue(o, 'user_id'))).toEqual([['s1'], ['u1']])
  })

  it('fallo transitorio: el watcher queda en pie y el resultado pide reintento (502 en la ruta)', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    const result = await pushRoundUpdate(admin, CODIGO, transient, snapshot('finalizada'))
    expect(result).toEqual({ status: 'sent', sent: 0, failed: 1, transientFailed: 1, cleaned: 0, finished: true })
    expect(needsRetry(result)).toBe(true)
    expect(opsOf(ops, 'round_watchers', 'delete')).toHaveLength(0)
  })

  it('sólo suscripciones muertas (410): se limpian, el watcher se va y NO se reintenta (review 5, I-2)', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    const result = await pushRoundUpdate(admin, CODIGO, gone, snapshot('finalizada'))
    expect(result).toEqual({ status: 'sent', sent: 0, failed: 1, transientFailed: 0, cleaned: 1, finished: true })
    expect(needsRetry(result)).toBe(false)
    expect(opsOf(ops, 'push_subscriptions', 'delete')).toHaveLength(1)
    expect(opsOf(ops, 'round_watchers', 'delete').map(o => filterValue(o, 'push_subscription_id') ?? filterValue(o, 'user_id'))).toEqual([['s1'], ['u1']])
  })

  it('un DELETE de round_watchers que falla se lanza, no se traga (review 5, M-a)', async () => {
    const { admin } = createFakeAdmin((op: FakeOp) => {
      if (op.table === 'round_watchers' && op.verb === 'select') return { data: [{ user_id: 'u1', push_subscription_id: null }] }
      if (op.table === 'push_subscriptions' && op.verb === 'select') return { data: [{ id: 's1', user_id: 'u1', endpoint: EP, p256dh: 'p', auth: 'a' }] }
      if (op.table === 'round_watchers' && op.verb === 'delete') return { error: { message: 'permission denied' } }
      return undefined
    })
    await expect(pushRoundUpdate(admin, CODIGO, ok, snapshot('finalizada'))).rejects.toThrow(/round_watchers delete/)
  })

  it('sin seguidores no hay nada que reintentar', () => {
    expect(needsRetry({ status: 'sent', sent: 0, failed: 0, transientFailed: 0, cleaned: 0, finished: true })).toBe(false)
    expect(needsRetry({ status: 'not_found' })).toBe(false)
  })

  it('en curso con fallos no pide reintento (el próximo guardado trae el estado nuevo)', () => {
    expect(needsRetry({ status: 'sent', sent: 2, failed: 1, transientFailed: 1, cleaned: 0, finished: false })).toBe(false)
  })
})

describe('pushRoundUpdate — ronda en curso sin ningún hoyo cerrado por el grupo', () => {
  const sinPuntajes = (estado: 'en_curso' | 'finalizada'): RoundPushSnapshot => ({
    ...snapshot(estado),
    players: [
      { nombre: 'Alberto Chadwick', vsPar: 0, holesCompleted: 0, totalHoles: 9 },
      { nombre: 'Papa', vsPar: 0, holesCompleted: 0, totalHoles: 9 },
    ],
    hoyosCerrados: 0,
  })

  it('no empuja nada, no lee watchers ni suscripciones y no toca la BD', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    let sends = 0
    const counting: PushSender = async () => { sends++ }
    const result = await pushRoundUpdate(admin, CODIGO, counting, sinPuntajes('en_curso'))
    expect(result).toEqual({ status: 'skipped', reason: 'sin_puntajes' })
    expect(sends).toBe(0)
    expect(ops).toHaveLength(0)
    expect(needsRetry(result)).toBe(false)
  })

  it('UN jugador terminó el hoyo: no empuja hasta que lo cierra todo el grupo', async () => {
    const { admin } = adminWithOneUserWatcher()
    let sends = 0
    const counting: PushSender = async () => { sends++ }
    const snap = sinPuntajes('en_curso')
    snap.players[0].holesCompleted = 1
    expect(await pushRoundUpdate(admin, CODIGO, counting, snap)).toEqual({ status: 'skipped', reason: 'sin_puntajes' })
    snap.players[1].holesCompleted = 1
    expect(await pushRoundUpdate(admin, CODIGO, counting, { ...snap, hoyosCerrados: 1 })).toMatchObject({ status: 'sent', sent: 1 })
    expect(sends).toBe(1)
  })

  it('finalizada sin puntajes: el resultado final sale igual y retira el watcher', async () => {
    const { admin, ops } = adminWithOneUserWatcher()
    const result = await pushRoundUpdate(admin, CODIGO, ok, sinPuntajes('finalizada'))
    expect(result).toEqual({ status: 'sent', sent: 1, failed: 0, transientFailed: 0, cleaned: 0, finished: true })
    expect(opsOf(ops, 'round_watchers', 'delete').length).toBeGreaterThan(0)
  })
})

describe('buildRoundUpdatePayload — juegos con plata (Timba y Skins) sin ranking por golpes', () => {
  const dos = (estado: 'en_curso' | 'finalizada', formato: string): RoundPushSnapshot => ({
    ...snapshot(estado),
    formato,
    // Beto va mejor en golpes; en skins o puntos puede ir perdiendo: el aviso no los ordena por golpes.
    players: [{ nombre: 'Ana Pérez', vsPar: 4, holesCompleted: 9, totalHoles: 18 }, { nombre: 'Beto Soto', vsPar: -1, holesCompleted: 9, totalHoles: 18 }],
  })
  const cuerpo = (s: RoundPushSnapshot) => JSON.parse(buildRoundUpdatePayload(s).payload) as { title: string; body: string }

  it('skins: el resultado final no anuncia a nadie por golpes', () => {
    const p = cuerpo(dos('finalizada', 'skins'))
    expect(p.title).toBe('Resultado final · Los Leones')
    expect(p.body).toBe('Skins: toca para ver el resultado.')
    expect(p.body).not.toMatch(/Soto|Pérez|-1|\+4/)
  })
  it('skins y Timba en curso: sin ranking, invita a la tabla', () => {
    expect(cuerpo(dos('en_curso', 'skins')).body).toBe('Skins: toca para ver la tabla.')
    expect(cuerpo(dos('en_curso', 'personalizado')).body).toBe('Timba libre: toca para ver la tabla.')
  })
  it('stroke play, stableford y scramble siguen igual (ordenados por vs-par)', () => {
    for (const f of ['stroke_play', 'stableford', 'scramble']) {
      expect(cuerpo(dos('finalizada', f)).body).toBe('Soto -1 | Pérez +4')
    }
  })
})

describe('pushRoundUpdate — un resumen por hoyo cerrado por el grupo (LB Open, 10-dic-2026)', () => {
  const enCurso = (hoyosCerrados: number): RoundPushSnapshot => ({ ...snapshot('en_curso'), hoyosCerrados })
  const contar = () => {
    const sent = { n: 0 }
    const sender: PushSender = async () => { sent.n++ }
    return { sent, sender }
  }

  it('cuatro guardados del mismo hoyo dan un aviso', async () => {
    const { admin } = adminWithOneUserWatcher()
    const { sent, sender } = contar()
    const results = []
    for (let i = 0; i < 4; i++) results.push(await pushRoundUpdate(admin, CODIGO, sender, enCurso(1)))
    expect(sent.n).toBe(1)
    expect(results.slice(1)).toEqual(Array(3).fill({ status: 'skipped', reason: 'hoyo_ya_avisado' }))
  })

  it('dos pedidos simultáneos del mismo hoyo dan un aviso', async () => {
    const { admin } = adminWithOneUserWatcher()
    const { sent, sender } = contar()
    await Promise.all([pushRoundUpdate(admin, CODIGO, sender, enCurso(2)), pushRoundUpdate(admin, CODIGO, sender, enCurso(2))])
    expect(sent.n).toBe(1)
  })

  it('corregir un hoyo ya cerrado no reenvía; el hoyo siguiente sí avisa', async () => {
    const avisados = { value: 3 }
    const { admin, ops } = adminWithOneUserWatcher(avisados)
    const { sent, sender } = contar()
    expect(await pushRoundUpdate(admin, CODIGO, sender, enCurso(3))).toEqual({ status: 'skipped', reason: 'hoyo_ya_avisado' })
    expect(opsOf(ops, 'round_watchers', 'select')).toHaveLength(0)
    expect(await pushRoundUpdate(admin, CODIGO, sender, enCurso(4))).toMatchObject({ status: 'sent', sent: 1 })
    expect(sent.n).toBe(1)
    expect(avisados.value).toBe(4)
  })

  it('el resultado final sale siempre, sin pasar por el candado', async () => {
    const { admin, ops } = adminWithOneUserWatcher({ value: 18 })
    const { sent, sender } = contar()
    const result = await pushRoundUpdate(admin, CODIGO, sender, { ...snapshot('finalizada'), hoyosCerrados: 18 })
    expect(result).toMatchObject({ status: 'sent', sent: 1, finished: true })
    expect(sent.n).toBe(1)
    expect(opsOf(ops, 'rondas_libres', 'update')).toHaveLength(0)
  })

  it('sin la migración (columna inexistente) avisa como antes del candado', async () => {
    const { admin } = createFakeAdmin((op: FakeOp) => {
      if (op.table === 'rondas_libres' && op.verb === 'update') return { error: { message: 'column does not exist', code: '42703' } }
      if (op.table === 'round_watchers' && op.verb === 'select') return { data: [{ user_id: 'u1', push_subscription_id: null }] }
      if (op.table === 'push_subscriptions' && op.verb === 'select') return { data: [{ id: 's1', user_id: 'u1', endpoint: EP, p256dh: 'p', auth: 'a' }] }
      return undefined
    })
    const { sent, sender } = contar()
    expect(await pushRoundUpdate(admin, CODIGO, sender, enCurso(1))).toMatchObject({ status: 'sent', sent: 1 })
    expect(sent.n).toBe(1)
  })
})

describe('pushRoundUpdate — the tournament of the card', () => {
  const enCurso = (hoyosCerrados: number): RoundPushSnapshot => ({ ...snapshot('en_curso'), hoyosCerrados })

  it('a newly closed hole pushes the tournament once, with this card and the same sender', async () => {
    const { admin } = adminWithOneUserWatcher()
    for (let i = 0; i < 3; i++) await pushRoundUpdate(admin, CODIGO, ok, enCurso(4))
    await runAfterResponse()
    expect(vi.mocked(pushTournamentUpdate).mock.calls).toEqual([[admin, 'r1', ok]])
  })

  it('the tournament goes after the response: the group never waits for it', async () => {
    const { admin } = adminWithOneUserWatcher()
    expect(await pushRoundUpdate(admin, CODIGO, ok, enCurso(4))).toMatchObject({ status: 'sent', sent: 1 })
    expect(pushTournamentUpdate).not.toHaveBeenCalled()
    expect(after).toHaveBeenCalledTimes(1)
  })

  it('a hole nobody closed yet does not touch the tournament', async () => {
    const { admin } = adminWithOneUserWatcher()
    await pushRoundUpdate(admin, CODIGO, ok, enCurso(0))
    expect(after).not.toHaveBeenCalled()
  })

  it('the finished card pushes the tournament too, even without followers of the round', async () => {
    const { admin } = createFakeAdmin(() => ({ data: [] }))
    await pushRoundUpdate(admin, CODIGO, ok, snapshot('finalizada'))
    await runAfterResponse()
    expect(pushTournamentUpdate).toHaveBeenCalledWith(admin, 'r1', ok)
  })

  it('skipTournamentFanOut leaves the tournament out (closeTournament sends its own final)', async () => {
    const { admin } = adminWithOneUserWatcher()
    await pushRoundUpdate(admin, CODIGO, ok, snapshot('finalizada'), { skipTournamentFanOut: true })
    expect(after).not.toHaveBeenCalled()
  })

  it('a failed tournament push is reported and the group keeps its result', async () => {
    const { admin } = adminWithOneUserWatcher()
    vi.mocked(pushTournamentUpdate).mockRejectedValue(new Error('board down'))
    expect(await pushRoundUpdate(admin, CODIGO, ok, snapshot('finalizada')))
      .toEqual({ status: 'sent', sent: 1, failed: 0, transientFailed: 0, cleaned: 0, finished: true })
    await runAfterResponse()
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'push.tournament-update' }))
  })
})

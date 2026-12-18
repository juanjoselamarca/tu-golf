// La inscripción del invitado es dos pasos: el RPC crea al jugador con un
// pending_user_id aleatorio y la route lo reescribe con el guestId del dispositivo.
// Si el segundo paso falla, el token no apunta a ningún jugador: se deshace la
// inscripción para que el reintento no deje un duplicado en el leaderboard.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { webcrypto } from 'node:crypto'

// jsdom (entorno de los tests) no trae `crypto.subtle`; el navegador en HTTPS y Node sí.
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true })
import { NextRequest } from 'next/server'

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: () => ({ allowed: true }),
  rateLimitHeaders: () => ({}),
}))
vi.mock('@/lib/guest-token', () => ({
  signGuestToken: (id: string) => `tok-${id}`,
  // Como el real, lee el token con charCodeAt: lo que no es string revienta.
  verifyGuestToken: (id: string, tok: string) => tok.charCodeAt(0) >= 0 && tok === `tok-${id}`,
}))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))
const enrollPlayer = vi.fn()
vi.mock('@/lib/data/tournaments/enrollPlayer', () => ({ enrollPlayer: (...a: unknown[]) => enrollPlayer(...a) }))

type Op = { table: string; op: 'update' | 'delete'; values?: Record<string, unknown>; filtros: Array<[string, unknown]> }
const ops: Op[] = []
let linkError: { message: string; code?: string } | null
// Falla solo el update que lleva tee_id.
let teeError: { message: string; code?: string } | null = null
// Filas que toca el update del tee (0 = el comité le puso uno entre medio).
let filasTee = 1
const alinear = vi.fn()
vi.mock('@/lib/data/tournaments/tabla-si-del-match', () => ({ alinearTeeYRefijarDelInscrito: (...a: unknown[]) => alinear(...a) }))
let undoError: { message: string } | null
// Respuestas sucesivas al lookup de players por guestId EN ESTE torneo (1º: ¿ya inscrito?, 2º: tras un 23505).
let lookups: Array<{ id: string; tee_id?: string | null } | null>
// El lookup del guestId en cualquier torneo (sin filtro por tournament_id).
let torneoStatus = 'open'
// Error de la base en el lookup del torneo / en el «¿ya inscrito?» de este torneo.
let torneoError: { message: string } | null = null
let yaInscritoError: { message: string } | null = null
let enOtroTorneo: { data: { id: string } | null; error: { message: string } | null }

function builder(table: string) {
  const filtros: Array<[string, unknown]> = []
  let op: Op | null = null
  const b = {
    select: () => b,
    limit: () => b,
    is: (col: string, val: unknown) => { filtros.push([`is:${col}`, val]); return b },
    eq: (col: string, val: unknown) => { filtros.push([col, val]); return b },
    update: (values: Record<string, unknown>) => { op = { table, op: 'update', values, filtros }; return b },
    delete: () => { op = { table, op: 'delete', filtros }; return b },
    maybeSingle: async () => {
      if (table === 'tournaments') return torneoError ? { data: null, error: torneoError } : { data: { id: 't1', status: torneoStatus, organizer_id: 'o1', course_id: 'c1' } }
      if (table === 'players' && !filtros.some(([col]) => col === 'tournament_id')) return enOtroTorneo
      if (table === 'players') return yaInscritoError ? { data: null, error: yaInscritoError } : { data: lookups.shift() ?? null }
      return { data: null }
    },
    then: (resolve: (v: { error: unknown }) => void) => {
      if (op) ops.push(op)
      const deTee = op?.op === 'update' && 'tee_id' in (op.values ?? {})
      resolve({ error: op?.op === 'update' ? (deTee && teeError) || linkError : op?.op === 'delete' ? undoError : null, ...(deTee && !teeError ? { data: Array(filasTee).fill({ id: 'p-viejo' }) } : {}) } as { error: unknown })
    },
  }
  return b
}
const validarTee = vi.fn()
vi.mock('@/lib/data/tournaments/tee-del-inscrito', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/data/tournaments/tee-del-inscrito')>()),
  validarTeeDelTorneo: (...a: unknown[]) => validarTee(...a),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }))

import { POST } from '../route'
import { guestIdDePrueba, nuevaPruebaDeInvitado } from '@/lib/guest-identity'

const GUEST = '22222222-2222-4222-8222-222222222222'
const params = { params: Promise.resolve({ slug: 'copa' }) }
const req = (guestToken?: string, extra: { guestId?: string; guestProof?: unknown; soloRecuperar?: unknown; teeId?: unknown } = {}) => new NextRequest('https://golfersplus.vercel.app/api/torneos/copa/guest-join', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ guestId: GUEST, name: 'Juan Pérez', handicap: 18, guestToken, ...extra }),
})

beforeEach(() => {
  ops.length = 0
  linkError = null
  undoError = null
  teeError = null
  filasTee = 1
  alinear.mockReset().mockResolvedValue('ok')
  validarTee.mockReset().mockResolvedValue('ok')
  lookups = []
  torneoStatus = 'open'
  torneoError = null
  yaInscritoError = null
  enOtroTorneo = { data: null, error: null }
  captureError.mockReset()
  enrollPlayer.mockReset().mockResolvedValue({ ok: true, playerId: 'p-nuevo' })
})

describe('POST /api/torneos/[slug]/guest-join', () => {
  it('vincula el guestId al jugador creado y devuelve el token', async () => {
    const res = await POST(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, playerId: 'p-nuevo', guestToken: `tok-${GUEST}` })
    expect(ops).toEqual([{ table: 'players', op: 'update', values: { pending_user_id: GUEST }, filtros: [['id', 'p-nuevo']] }])
  })

  it('si el vínculo falla, deshace la inscripción y NO entrega token', async () => {
    linkError = { message: 'timeout' }
    const res = await POST(req(), params)
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('link_failed')
    expect(body.guestToken).toBeUndefined()
    expect(ops.at(-1)).toEqual({ table: 'players', op: 'delete', filtros: [['id', 'p-nuevo']] })
    expect(captureError).toHaveBeenCalledOnce()
  })

  it('si además falla el DELETE, lo reporta con el playerId (jugador sin vínculo a limpiar)', async () => {
    linkError = { message: 'timeout' }
    undoError = { message: 'timeout' }
    const res = await POST(req(), params)
    expect(res.status).toBe(500)
    expect(captureError).toHaveBeenCalledWith(undoError, expect.objectContaining({
      context: 'guest-join.undo', meta: { playerId: 'p-nuevo', tournamentId: 't1' },
    }))
  })

  it('doble submit (23505): borra su propio jugador y responde con el que ganó la carrera', async () => {
    linkError = { message: 'duplicate key', code: '23505' }
    lookups = [null, { id: 'p-ganador' }]
    const res = await POST(req(), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, playerId: 'p-ganador', guestToken: `tok-${GUEST}`, alreadyRegistered: true })
    expect(ops.at(-1)).toEqual({ table: 'players', op: 'delete', filtros: [['id', 'p-nuevo']] })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('ya inscrito y con su token: lo reemite sin volver a inscribir', async () => {
    lookups = [{ id: 'p-viejo' }]
    const res = await POST(req(`tok-${GUEST}`), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, playerId: 'p-viejo', guestToken: `tok-${GUEST}`, alreadyRegistered: true })
    expect(enrollPlayer).not.toHaveBeenCalled()
    expect(ops).toEqual([])
  })

  // El endpoint no requiere auth (es la razón de ser del guest scoring), así que lo único que
  // separa al invitado de quien conozca su guestId es el token. Si se reemitía sin pedirlo, con
  // un guestId cualquiera se obtenía el token del invitado: anotar por él (/api/game) y
  // reclamar su jugador con una cuenta propia (/guest-claim).
  it.each([
    ['sin token', undefined],
    ['con el token de otro guestId', 'tok-11111111-1111-4111-8111-111111111111'],
    ['con un token inventado', 'tok-falso'],
  ])('ya inscrito %s: 403 y NO entrega token', async (_caso, token) => {
    lookups = [{ id: 'p-viejo' }]
    const res = await POST(req(token), params)
    expect(res.status).toBe(403)
    const body = await res.json()
    // Ya inscrito en ESTE torneo: un código propio para que el cliente NO se inscriba con otro guestId.
    expect(body.error).toBe('guest_access_lost')
    expect(body.guestToken).toBeUndefined()
    expect(body.playerId).toBeUndefined()
    expect(enrollPlayer).not.toHaveBeenCalled()
    expect(ops).toEqual([])
  })

  // Bug (18-nov): la respuesta del primer POST se perdió en la señal de la cancha y el teléfono nunca
  // guardó el token; el reintento recibía 403 y el cliente se inscribía con un invitado nuevo: la misma
  // persona dos veces. Con la prueba de la que se derivó el guestId, recupera su jugador.
  it('ya inscrito sin token pero con la prueba de su guestId: reemite el token del MISMO jugador', async () => {
    const prueba = nuevaPruebaDeInvitado()
    const guestId = await guestIdDePrueba(prueba)
    lookups = [{ id: 'p-viejo' }]
    const res = await POST(req(undefined, { guestId, guestProof: prueba }), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ playerId: 'p-viejo', guestToken: `tok-${guestId}`, alreadyRegistered: true })
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  // Fable #833 v2 P1: la recuperación ocurre desde el scorer, con el torneo EN JUEGO.
  it('torneo en juego: el ya inscrito con su prueba recupera su token igual', async () => {
    torneoStatus = 'in_progress'
    const prueba = nuevaPruebaDeInvitado()
    const guestId = await guestIdDePrueba(prueba)
    lookups = [{ id: 'p-viejo' }]
    const res = await POST(req(undefined, { guestId, guestProof: prueba }), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ playerId: 'p-viejo', guestToken: `tok-${guestId}`, alreadyRegistered: true })
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it('soloRecuperar y el guestId no está en el torneo: 404, nunca inscribe', async () => {
    const prueba = nuevaPruebaDeInvitado()
    const guestId = await guestIdDePrueba(prueba)
    const res = await POST(req(undefined, { guestId, guestProof: prueba, soloRecuperar: true }), params)
    expect(res.status).toBe(404)
    expect((await res.json()).guestToken).toBeUndefined()
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it.each([
    ['la prueba de otro guestId', () => nuevaPruebaDeInvitado()],
    ['una prueba mal formada', () => 'no-es-hex'],
    ['una prueba que no es string', () => 42],
  ])('ya inscrito con %s: 403 guest_access_lost, sin token', async (_caso, prueba) => {
    lookups = [{ id: 'p-viejo' }]
    const res = await POST(req(undefined, { guestProof: prueba() }), params)
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('guest_access_lost')
    expect(body.guestToken).toBeUndefined()
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it('guestId con jugador en otro torneo, sin token y con su prueba: inscribe', async () => {
    const prueba = nuevaPruebaDeInvitado()
    const guestId = await guestIdDePrueba(prueba)
    enOtroTorneo = { data: { id: 'p-de-otro-torneo' }, error: null }
    const res = await POST(req(undefined, { guestId, guestProof: prueba }), params)
    expect(res.status).toBe(200)
    expect(enrollPlayer).toHaveBeenCalledOnce()
  })

  // El token firma sólo el guestId: si inscribir el guestId ajeno en OTRO torneo abierto lo
  // devolvía, con él se anotaba y reclamaba en el torneo original de la víctima.
  it('guestId con jugador en otro torneo y sin su token: 403, no inscribe ni entrega token', async () => {
    enOtroTorneo = { data: { id: 'p-de-otro-torneo' }, error: null }
    const res = await POST(req(), params)
    expect(res.status).toBe(403)
    const body = await res.json()
    expect(body.error).toBe('guest_token_required')
    expect(body.guestToken).toBeUndefined()
    expect(enrollPlayer).not.toHaveBeenCalled()
    expect(ops).toEqual([])
  })

  it('un guestToken que no es string se trata como sin token, no revienta', async () => {
    lookups = [{ id: 'p-viejo' }]
    const res = await POST(req(Array(64).fill('a') as unknown as string), params)
    expect(res.status).toBe(403)
    expect((await res.json()).error).toBe('guest_access_lost')
  })

  it('guestId con jugador en otro torneo y con su token: inscribe (el mismo dispositivo en dos torneos)', async () => {
    enOtroTorneo = { data: { id: 'p-de-otro-torneo' }, error: null }
    const res = await POST(req(`tok-${GUEST}`), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, playerId: 'p-nuevo', guestToken: `tok-${GUEST}` })
    expect(enrollPlayer).toHaveBeenCalledOnce()
  })

  it('si falla el lookup en otros torneos, no inscribe ni entrega token (falla cerrado)', async () => {
    enOtroTorneo = { data: null, error: { message: 'timeout' } }
    const res = await POST(req(), params)
    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('lookup_failed')
    expect(body.guestToken).toBeUndefined()
    expect(enrollPlayer).not.toHaveBeenCalled()
    expect(captureError).toHaveBeenCalledWith(enOtroTorneo.error, expect.objectContaining({ context: 'guest-join.lookup' }))
  })
})

// 25-nov-2026: un error de la base al buscar el torneo o la inscripción se leía como «no existe». «Recuperar mi
// tarjeta» (soloRecuperar) respondía 404 not_registered y el scorer le decía al invitado que se la mostrara al
// organizador, cuando bastaba reintentar; y la inscripción normal seguía y creaba OTRO jugador.
describe('POST guest-join · lecturas que fallan no se leen como «no existe»', () => {
  it('error al buscar la inscripción en «Recuperar mi tarjeta» → 5xx reintentable, no 404', async () => {
    yaInscritoError = { message: 'timeout' }
    const res = await POST(req(`tok-${GUEST}`, { soloRecuperar: true }), params)
    expect(res.status).toBeGreaterThanOrEqual(500)
    expect((await res.json()).error).toBe('lookup_failed')
  })

  it('error al buscar la inscripción al inscribirse → no crea otro jugador', async () => {
    yaInscritoError = { message: 'timeout' }
    const res = await POST(req(`tok-${GUEST}`), params)
    expect(res.status).toBeGreaterThanOrEqual(500)
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it('error al buscar el torneo → 5xx, no «Torneo no encontrado»', async () => {
    torneoError = { message: 'timeout' }
    const res = await POST(req(`tok-${GUEST}`, { soloRecuperar: true }), params)
    expect(res.status).toBeGreaterThanOrEqual(500)
    expect((await res.json()).error).toBe('lookup_failed')
  })
})

describe('guest-join · tee de salida', () => {
  const TEE = '33333333-3333-4333-8333-333333333333'

  it('válido: se escribe en el MISMO update del vínculo', async () => {
    const res = await POST(req(undefined, { teeId: TEE }), params)
    expect(res.status).toBe(200)
    expect(validarTee).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ course_id: 'c1' }), TEE)
    expect(ops.map(o => o.values)).toEqual([{ pending_user_id: GUEST, tee_id: TEE }])
  })

  it.each(['otra_cancha', 'no_existe'])('%s: 400 en español y no inscribe', async (v) => {
    validarTee.mockResolvedValue(v)
    const res = await POST(req(undefined, { teeId: TEE }), params)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_tee', message: 'Ese tee no es de la cancha del torneo. Elige otro.' })
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it('sin_rating: 400 con su propio mensaje en español y no inscribe', async () => {
    validarTee.mockResolvedValue('sin_rating')
    const res = await POST(req(undefined, { teeId: TEE }), params)
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_tee', message: 'Ese tee no tiene rating ni slope. Elige otro.' })
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it('cancha sin ningún tee con rating: el formulario no manda tee y el invitado entra igual, sin tee', async () => {
    const res = await POST(req(undefined, {}), params)
    expect(res.status).toBe(200)
    expect(validarTee).not.toHaveBeenCalled()
    expect(ops.map(o => o.values)).toEqual([{ pending_user_id: GUEST }])
  })

  it('no se pudo leer el tee: 500 reintentable y no inscribe', async () => {
    validarTee.mockRejectedValue({ code: '57014' })
    expect((await POST(req(undefined, { teeId: TEE }), params)).status).toBe(500)
    expect(enrollPlayer).not.toHaveBeenCalled()
  })

  it('ausente (cliente viejo): inscribe sin validar ni escribir tee', async () => {
    expect((await POST(req(), params)).status).toBe(200)
    expect(validarTee).not.toHaveBeenCalled()
    expect(ops.map(o => o.values)).toEqual([{ pending_user_id: GUEST }])
  })

  it('falla al escribir el tee: entra igual con su token, sin deshacer ni duplicar, y se registra', async () => {
    teeError = { message: 'fk', code: '23503' }
    const res = await POST(req(undefined, { teeId: TEE }), params)
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, playerId: 'p-nuevo', guestToken: `tok-${GUEST}`, teeSinGuardar: true })
    expect(ops.map(o => [o.op, o.values])).toEqual([
      ['update', { pending_user_id: GUEST, tee_id: TEE }], ['update', { pending_user_id: GUEST }],
    ])
    expect(enrollPlayer).toHaveBeenCalledOnce()
    expect(captureError).toHaveBeenCalledWith(teeError, expect.objectContaining({ context: 'guest-join.tee-sin-guardar' }))
  })

  it.each([
    ['otro tee', 'otro-tee', { teeId: TEE }, true],
    ['el mismo tee', TEE, { teeId: TEE }, undefined],
    ['sin tee en el reintento', 'otro-tee', {}, undefined],
  ])('ya inscrito que reintenta con %s: no se pisa el suyo, y se avisa solo si difiere', async (_n, guardado, extra, aviso) => {
    lookups = [{ id: 'p-viejo', tee_id: guardado }]
    const body = await (await POST(req(`tok-${GUEST}`, extra), params)).json()
    expect(body.playerId).toBe('p-viejo')
    expect(body.teeSinGuardar).toBe(aviso)
    expect(ops).toEqual([])
  })

  it.each([
    ['sin empezar: se guarda', 'open', null, 1, undefined],
    ['en juego: no se toca y se avisa', 'in_progress', null, 0, true],
    ['falla la escritura: se avisa', 'open', { message: 'x' }, 1, true],
  ])('ya inscrito sin tee que manda uno, %s', async (_n, status, error, escrituras, aviso) => {
    torneoStatus = status
    teeError = error
    lookups = [{ id: 'p-viejo', tee_id: null }]
    const body = await (await POST(req(`tok-${GUEST}`, { teeId: TEE }), params)).json()
    expect(body).toMatchObject({ ok: true, playerId: 'p-viejo' })
    expect(body.teeSinGuardar).toBe(aviso)
    expect(ops.map(o => o.values)).toEqual(Array(escrituras).fill({ tee_id: TEE }))
    if (escrituras) expect(ops[0].filtros).toContainEqual(['is:tee_id', null])
    expect(alinear).toHaveBeenCalledTimes(aviso ? 0 : 1)
    if (!aviso) expect(alinear).toHaveBeenCalledWith(expect.anything(), 'p-viejo')
  })

  it('ya inscrito sin tee: si el comité le puso uno entre medio, queda ese y se avisa', async () => {
    filasTee = 0
    lookups = [{ id: 'p-viejo', tee_id: null }]
    const body = await (await POST(req(`tok-${GUEST}`, { teeId: TEE }), params)).json()
    expect(body.teeSinGuardar).toBe(true)
    expect(alinear).not.toHaveBeenCalled()
    expect(captureError).not.toHaveBeenCalled()
  })

  it('ya inscrito sin tee que manda uno de otra cancha: no escribe y avisa', async () => {
    validarTee.mockResolvedValue('otra_cancha')
    lookups = [{ id: 'p-viejo', tee_id: null }]
    const body = await (await POST(req(`tok-${GUEST}`, { teeId: TEE }), params)).json()
    expect(body.teeSinGuardar).toBe(true)
    expect(ops).toEqual([])
  })

  it('ya inscrito sin tee y la validación del tee falla: avisa y lo registra', async () => {
    validarTee.mockRejectedValue({ code: '57014' })
    lookups = [{ id: 'p-viejo', tee_id: null }]
    const body = await (await POST(req(`tok-${GUEST}`, { teeId: TEE }), params)).json()
    expect(body.teeSinGuardar).toBe(true)
    expect(ops).toEqual([])
    expect(captureError).toHaveBeenCalledWith({ code: '57014' }, expect.objectContaining({ context: 'guest-join.tee-del-reintento' }))
  })

  it('si tampoco entra el vínculo solo: se deshace como siempre', async () => {
    linkError = { message: 'timeout' }
    expect((await POST(req(undefined, { teeId: TEE }), params)).status).toBe(500)
    expect(ops.map(o => o.op)).toEqual(['update', 'update', 'delete'])
  })

  it('doble submit con tee (23505): sin reintento, deshace y responde con el ganador', async () => {
    linkError = { message: 'duplicate key', code: '23505' }
    lookups = [null, { id: 'p-ganador' }]
    const res = await POST(req(undefined, { teeId: TEE }), params)
    expect(await res.json()).toMatchObject({ playerId: 'p-ganador', alreadyRegistered: true })
    expect(ops.map(o => o.op)).toEqual(['update', 'delete'])
  })
})

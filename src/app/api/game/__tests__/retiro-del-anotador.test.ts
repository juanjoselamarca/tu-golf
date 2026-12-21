import { beforeEach, describe, expect, it, vi } from 'vitest'

const anota = vi.fn()
vi.mock('@/lib/data/tournaments/anotador-del-inscrito', () => ({ anotaLasTarjetasDeLosInscritos: (...a: unknown[]) => anota(...a) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
/** El tope del equipo que la ruta le pasa a la RPC (lo calcula `leerTopeDelEquipoAlVolver`, probado aparte). */
const tope = vi.fn()
vi.mock('@/lib/data/tournaments/tope-del-equipo-al-volver', () => ({ leerTopeDelEquipoAlVolver: (...a: unknown[]) => tope(...a) }))

import { disqualifyPlayer, reinstatePlayer, withdrawPlayer } from '../player-status-actions'
import type { TournamentAccess } from '@/lib/data/tournaments/access'
import { REINTENTOS_RPC_LLAVE } from '@/lib/data/tournaments/llave-reconciliar'

type Fila = { id: string; user_id: string | null; status: string | null }
let filas: Fila[]
let updates: Array<{ cambios: Record<string, unknown>; filtros: Array<[string, unknown]> }>
let estadoEnLaEscritura: Record<string, string>
let rpcs: Array<{ fn: string; args: Record<string, unknown> }>
/** Error que devuelve la RPC sin mirar las filas (torneo cerrado en el intertanto, caída de la base). */
let errorDeLaRpc: { code: string; hint?: string; message: string } | null
/** El trigger aprobar_en_juego está activo (torneo en juego): corta el UPDATE directo a 'approved'. */
let triggerEnJuego: boolean
/** Llamadas a la RPC que chocan en deadlock (40P01) antes de que una pase. */
let deadlocks: number

/**
 * La RPC `deshacer_retiro` falsa, con la regla de la real: todo o nada sobre quien está en WD
 * (`estadoEnLaEscritura` simula el estado al momento de escribir).
 */
function rpcFalsa(fn: string, args: Record<string, unknown>) {
  rpcs.push({ fn, args })
  if (deadlocks > 0) {
    deadlocks--
    return Promise.resolve({ data: null, error: { code: '40P01', message: 'deadlock detected' } })
  }
  if (errorDeLaRpc) return Promise.resolve({ data: null, error: errorDeLaRpc })
  const ids = args.p_player_ids as string[]
  const enWd = filas.filter(f => ids.includes(f.id) && (estadoEnLaEscritura[f.id] ?? f.status) === 'withdrawn')
  return Promise.resolve(enWd.length === ids.length
    ? { data: ids.length, error: null }
    : { data: null, error: { code: 'P0003', hint: 'estado_cambio', message: 'deshacer_retiro: no todos están retirados' } })
}

/** Supabase falso: lee `players` y registra el UPDATE con sus filtros. */
function svcFalso() {
  return {
    rpc: rpcFalsa,
    from: () => ({
      select: () => ({ in: (_c: string, ids: string[]) => ({ eq: async () => ({ data: filas.filter(f => ids.includes(f.id)), error: null }) }) }),
      update: (cambios: Record<string, unknown>) => {
        const reg = { cambios, filtros: [] as Array<[string, unknown]> }
        updates.push(reg)
        // Devuelve las filas que el UPDATE tocaría con sus filtros (id + status); `estadoEnLaEscritura`
        // simula que alguien cambió el estado entre la lectura y la escritura.
        const tocadas = () => filas.filter(f => reg.filtros.every(([c, v]) =>
          c === 'id' ? (v as string[]).includes(f.id)
            : c === 'status' ? (estadoEnLaEscritura[f.id] ?? f.status) === v
            : true))
        // El trigger aprobar_en_juego: con el torneo en juego, service_role no pone 'approved' con un UPDATE directo.
        const errorDelTrigger = cambios.status === 'approved' && triggerEnJuego
          ? { code: 'P0001', hint: 'grupos_fijos', message: 'El torneo ya empezó: asigna al jugador a un grupo para sumarlo' }
          : null
        const q = {
          in: (c: string, v: unknown) => { reg.filtros.push([c, v]); return q },
          eq: (c: string, v: unknown) => { reg.filtros.push([c, v]); return q },
          select: () => ({ then: (r: (x: unknown) => unknown) => r(errorDelTrigger
            ? { data: null, error: errorDelTrigger }
            : { data: tocadas().map(f => ({ id: f.id })), error: null }) }),
        }
        return q
      },
    }),
  } as never
}

const ORG = 'org'
const ADMIN = 'admin-del-torneo'
/** The owner and an admin hold every permission; anyone else none. */
const accessOf = (userId: string): TournamentAccess =>
  userId === ORG || userId === ADMIN ? { role: userId === ORG ? 'owner' : 'admin', can: () => true } : { role: null, can: () => false }
beforeEach(() => {
  anota.mockReset()
  updates = []
  estadoEnLaEscritura = {}
  rpcs = []
  errorDeLaRpc = null
  triggerEnJuego = true
  deadlocks = 0
  tope.mockReset()
  tope.mockResolvedValue(null)
  filas =[{ id: 'p1', user_id: 'u1', status: 'approved' }, { id: 'p2', user_id: null, status: 'approved' }]
})

describe('retiro (WD) desde el scorer de torneo', () => {
  it('el anotador de las dos tarjetas retira a la pareja en un solo UPDATE', async () => {
    anota.mockResolvedValue(true)
    const res = await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p2'] })
    expect(res.status).toBe(200)
    expect(updates).toHaveLength(1)
    expect(updates[0].cambios.status).toBe('withdrawn')
    expect(updates[0].filtros).toContainEqual(['id', ['p1', 'p2']])
  })
  it('quien no anota la tarjeta: 403 y no se escribe nada', async () => {
    anota.mockResolvedValue(false)
    const res = await withdrawPlayer(svcFalso(), 'otro', 'T1', accessOf('otro'), 'in_progress', { player_ids: ['p1', 'p2'] })
    expect(res.status).toBe(403)
    expect(updates).toHaveLength(0)
  })
  it('la base cae al verificar: 503 (reintentable), nunca 403', async () => {
    anota.mockRejectedValue(new Error('timeout'))
    const res = await withdrawPlayer(svcFalso(), 'otro', 'T1', accessOf('otro'), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(503)
  })
  it('el organizador y el propio jugador no pasan por el chequeo del anotador', async () => {
    expect((await withdrawPlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect((await withdrawPlayer(svcFalso(), 'u1', 'T1', accessOf('u1'), 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect(anota).not.toHaveBeenCalled()
  })
  it('carrera: el organizador pone DQ entre la lectura y la escritura → el anotador no lo pisa (409)', async () => {
    anota.mockResolvedValue(true)
    estadoEnLaEscritura = { p2: 'disqualified' }
    const res = await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p2'] })
    expect(res.status).toBe(409)
    expect(updates[0].filtros).toContainEqual(['status', 'approved'])
  })
  it('carrera al deshacer: uno de la pareja ya no está en WD → 409, nunca éxito parcial', async () => {
    anota.mockResolvedValue(true)
    filas = filas.map(f => ({ ...f, status: 'withdrawn' }))
    estadoEnLaEscritura = { p1: 'approved' }
    const res = await reinstatePlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p2'] })
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('El estado de un jugador cambió recién. Recarga la tarjeta y revisa.')
  })
  it('el organizador retira sin guard de estado (puede retirar a un inscrito pendiente)', async () => {
    const res = await withdrawPlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(updates[0].filtros.some(([c]) => c === 'status')).toBe(false)
  })
  it('un admin del torneo descalifica como el dueño', async () => {
    expect((await disqualifyPlayer(svcFalso(), ADMIN, 'T1', accessOf(ADMIN), 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect(anota).not.toHaveBeenCalled()
  })
  it('el anotador no descalifica', async () => {
    anota.mockResolvedValue(true)
    expect((await disqualifyPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_id: 'p1' })).status).toBe(403)
  })
  it('deshacer con el torneo en juego: va por la RPC deshacer_retiro (el UPDATE directo lo corta el trigger)', async () => {
    anota.mockResolvedValue(true)
    filas = filas.map(f => ({ ...f, status: 'withdrawn' }))
    const res = await reinstatePlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p2'] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, status: 'approved' })
    expect(rpcs).toEqual([{ fn: 'deshacer_retiro', args: { p_tournament_id: 'T1', p_player_ids: ['p1', 'p2'], p_tope_equipo: null } }])
    expect(updates).toHaveLength(0)
  })
  it('deshacer choca en deadlock con adjudicar_por_retiro (orden de candados inverso): reintenta y vuelve', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    deadlocks = 2
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(rpcs.map(r => r.fn)).toEqual(['deshacer_retiro', 'deshacer_retiro', 'deshacer_retiro'])
  })
  it('deadlock en todos los intentos: 503 con mensaje propio (sin el texto crudo) y no más llamadas que el tope', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    deadlocks = 99
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({ error: 'Hubo un choque al guardar. Intenta de nuevo.' })
    expect(rpcs).toHaveLength(REINTENTOS_RPC_LLAVE)
  })
  it('otro error de la base (no deadlock) sigue en 500 sin reintentar', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    errorDeLaRpc = { code: 'XX000', message: 'internal' }
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(500)
    expect(rpcs).toHaveLength(1)
  })
  it('deshacer antes del inicio también va por la RPC: un solo camino', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'open', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(rpcs).toHaveLength(1)
    expect(updates).toHaveLength(0)
  })
  it('el torneo se cerró entre la lectura y la RPC: 409 con el mensaje de torneo cerrado', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    errorDeLaRpc = { code: 'P0003', hint: 'torneo_cerrado', message: 'deshacer_retiro: el torneo está cerrado' }
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('No se puede modificar jugadores de un torneo cerrado')
  })
  it('en juego le pasa a la RPC el tope del equipo de su grupo (lo que exige colocar)', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    tope.mockResolvedValue(2)
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect(tope).toHaveBeenCalledWith(expect.anything(), 'T1', ['p1'])
    expect(rpcs[0].args.p_tope_equipo).toBe(2)
  })
  it('no se pudo leer el tope del equipo: 503 (reintentable) y no llama a la RPC', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    tope.mockRejectedValue(new Error('timeout'))
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(503)
    expect(rpcs).toHaveLength(0)
    expect(updates).toHaveLength(0)
  })
  it.each([
    ['sin_tarjeta', 'Ya no tiene tarjeta en juego, así que no se puede reincorporar.'],
    ['equipo_lleno', 'Ese equipo ya está completo.'],
    ['estado_cambio', 'El estado de un jugador cambió recién. Recarga la tarjeta y revisa.'],
    ['un_hint_nuevo', 'El estado de un jugador cambió recién. Recarga la tarjeta y revisa.'],
  ])('en juego la RPC rechaza con %s: 409 con su mensaje y nada se escribe', async (hint, mensaje) => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    errorDeLaRpc = { code: 'P0003', hint, message: 'deshacer_retiro: ' + hint }
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(mensaje)
    expect(updates).toHaveLength(0)
  })
  it.each(['PGRST202', '42883'])('sin la migración (%s) antes del inicio: cae al UPDATE directo de antes y deshace', async (code) => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    errorDeLaRpc = { code, message: 'Could not find the function public.deshacer_retiro' }
    triggerEnJuego = false
    const res = await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'open', { player_id: 'p1' })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ success: true, status: 'approved' })
    expect(updates).toHaveLength(1)
    expect(updates[0].cambios).toMatchObject({ status: 'approved', status_reason: null })
    expect(updates[0].filtros).toContainEqual(['status', 'withdrawn'])
    expect(updates[0].filtros).toContainEqual(['tournament_id', 'T1'])
  })
  it('sin la migración, en juego: el UPDATE directo lo corta el trigger (el 500 de antes, no peor)', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    errorDeLaRpc = { code: 'PGRST202', message: 'Could not find the function public.deshacer_retiro' }
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(500)
    expect(updates).toHaveLength(1)
  })
  it('sin la migración, la pareja a medias en la escritura: 409, no un éxito parcial', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }, { id: 'p2', user_id: null, status: 'withdrawn' }]
    estadoEnLaEscritura = { p2: 'disqualified' }
    errorDeLaRpc = { code: 'PGRST202', message: 'Could not find the function public.deshacer_retiro' }
    triggerEnJuego = false
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'open', { player_ids: ['p1', 'p2'] })).status).toBe(409)
  })
  it('la base cae en la RPC: 500 (reintentable), no un 409 que corte el reintento', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    errorDeLaRpc = { code: '57014', message: 'canceling statement due to statement timeout' }
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(500)
  })
  it('torneo cerrado: 409; ids inválidos: 400; inscrito de otro torneo: 404', async () => {
    anota.mockResolvedValue(true)
    expect((await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'closed', { player_id: 'p1' })).status).toBe(409)
    expect((await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: [] })).status).toBe(400)
    expect((await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p1'] })).status).toBe(400)
    filas = []
    expect((await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_id: 'p9' })).status).toBe(404)
  })
})

describe('nadie deshace una salida que no le toca (Fable D2 v1, P1)', () => {
  it('el DQ no se retira a sí mismo (DQ → WD) ni el anotador lo convierte en WD: 409 y nada escrito', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'disqualified' }]
    expect((await withdrawPlayer(svcFalso(), 'u1', 'T1', accessOf('u1'), 'in_progress', { player_id: 'p1' })).status).toBe(409)
    anota.mockResolvedValue(true)
    expect((await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_id: 'p1' })).status).toBe(409)
    expect(updates).toHaveLength(0)
  })
  it('el propio jugador no deshace su WD (lo haya puesto él o el organizador): 403, ni pregunta si anota', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    anota.mockResolvedValue(false)
    expect((await reinstatePlayer(svcFalso(), 'u1', 'T1', accessOf('u1'), 'in_progress', { player_id: 'p1' })).status).toBe(403)
    expect(updates).toHaveLength(0)
  })
  it('el jugador que además anota su tarjeta sí deshace (entra como anotador, no por ser él)', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }]
    anota.mockResolvedValue(true)
    expect((await reinstatePlayer(svcFalso(), 'u1', 'T1', accessOf('u1'), 'in_progress', { player_id: 'p1' })).status).toBe(200)
    expect(anota).toHaveBeenCalledTimes(1)
  })
  it('deshacer sobre quien no está en WD (approved, DQ, o una pareja a medias): 409, nunca «success» con 0 filas', async () => {
    anota.mockResolvedValue(true)
    filas = [{ id: 'p1', user_id: 'u1', status: 'approved' }]
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(409)
    filas = [{ id: 'p1', user_id: 'u1', status: 'disqualified' }]
    expect((await reinstatePlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(409)
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }, { id: 'p2', user_id: null, status: 'approved' }]
    expect((await reinstatePlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p2'] })).status).toBe(409)
    expect(updates).toHaveLength(0)
    expect(rpcs).toHaveLength(0)
  })
  it('un no-organizador solo retira a quien compite: un WD ya puesto (pareja a medias) da 409', async () => {
    anota.mockResolvedValue(true)
    filas = [{ id: 'p1', user_id: 'u1', status: 'withdrawn' }, { id: 'p2', user_id: null, status: 'approved' }]
    expect((await withdrawPlayer(svcFalso(), 'anotador', 'T1', accessOf('anotador'), 'in_progress', { player_ids: ['p1', 'p2'] })).status).toBe(409)
    expect(updates).toHaveLength(0)
  })
  it('el organizador sigue pudiendo retirar a un DQ o a un pendiente (decide él)', async () => {
    filas = [{ id: 'p1', user_id: 'u1', status: 'pending' }]
    expect((await withdrawPlayer(svcFalso(), ORG, 'T1', accessOf(ORG), 'in_progress', { player_id: 'p1' })).status).toBe(200)
  })
  it('torneo publicado o finalizado (no solo «closed»): 409 para todos, organizador incluido', async () => {
    for (const status of ['published', 'finished']) {
      expect((await withdrawPlayer(svcFalso(), ORG, 'T1', accessOf(ORG), status, { player_id: 'p1' })).status).toBe(409)
      expect((await disqualifyPlayer(svcFalso(), ORG, 'T1', accessOf(ORG), status, { player_id: 'p1' })).status).toBe(409)
    }
    expect(updates).toHaveLength(0)
  })
})

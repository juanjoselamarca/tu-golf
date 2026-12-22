import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import {
  armarLaLlave, esJugadorEnLaLlave, leerCrucesDeLaLlave, MENSAJE_LLAVE_CAMBIARON_LOS_INSCRITOS, MENSAJE_LLAVE_ERROR,
  MENSAJE_LLAVE_TORNEO_EMPEZADO, MENSAJE_TORNEO_SIN_LLAVE, planDeArmado, REINTENTOS_ARMAR_LLAVE, tieneLlaveArmada,
} from './llave'
import { llaveDesdeFilas } from '@/golf/torneo/llave'
import { captureError } from '@/lib/error-tracking'

const aprobado = (n: number, indice: number | null) => ({ id: `j${n}`, nombre: `Jugador ${n}`, indice })

describe('planDeArmado', () => {
  it('5 por índice: 7 filas, un grupo «Match 1» para el 4 contra el 5, los byes sin grupo', () => {
    const plan = planDeArmado([aprobado(5, 14), aprobado(1, 2), aprobado(3, 8), aprobado(2, 5), aprobado(4, 11)])
    if ('motivo' in plan) throw new Error(plan.motivo)
    expect(plan.filas).toHaveLength(7)
    expect(plan.grupos).toEqual([{ posicion: 1, nombre: 'Match 1', sort_order: 0 }])
    const match = plan.filas.find((f) => f.ronda === 1 && f.posicion === 1)!
    expect([match.player_a_id, match.player_b_id]).toEqual(['j4', 'j5'])
    expect(plan.filas.filter((f) => f.decision === 'bye').map((f) => f.player_a_id)).toEqual(['j1', 'j2', 'j3'])
  })

  it('4 jugadores: dos grupos numerados en el orden del cuadro', () => {
    const plan = planDeArmado([aprobado(1, 1), aprobado(2, 2), aprobado(3, 3), aprobado(4, 4)])
    if ('motivo' in plan) throw new Error(plan.motivo)
    expect(plan.grupos).toEqual([
      { posicion: 0, nombre: 'Match 1', sort_order: 0 },
      { posicion: 1, nombre: 'Match 2', sort_order: 1 },
    ])
  })

  it('las filas que manda son una llave válida (llaveDesdeFilas no lanza con ellas)', () => {
    const plan = planDeArmado(Array.from({ length: 11 }, (_, i) => aprobado(i + 1, i)))
    if ('motivo' in plan) throw new Error(plan.motivo)
    expect(() => llaveDesdeFilas(plan.filas.map((f) => ({
      ronda: f.ronda, posicion: f.posicion, a: f.player_a_id, b: f.player_b_id, siembraA: f.siembra_a,
      siembraB: f.siembra_b, ganador: f.ganador_player_id, decision: f.decision,
    })))).not.toThrow()
  })

  it('orden manual: el primero es la siembra 1, aunque tenga peor índice', () => {
    const plan = planDeArmado([aprobado(1, 1), aprobado(2, 2), aprobado(3, 3), aprobado(4, 4)], ['j4', 'j3', 'j2', 'j1'])
    if ('motivo' in plan) throw new Error(plan.motivo)
    const primero = plan.filas.find((f) => f.ronda === 1 && f.posicion === 0)!
    expect([primero.player_a_id, primero.siembra_a]).toEqual(['j4', 1])
  })

  it('orden manual con un id ajeno o repetido: motivo, sin plan', () => {
    const aprobados = [aprobado(1, 1), aprobado(2, 2), aprobado(3, 3)]
    expect(planDeArmado(aprobados, ['j1', 'j2', 'x9'])).toEqual({ motivo: expect.stringContaining('no es un jugador aprobado') })
    expect(planDeArmado(aprobados, ['j1', 'j2', 'j2'])).toEqual({ motivo: expect.stringContaining('repite') })
  })

  it('menos de 2 aprobados: motivo', () => {
    expect('motivo' in planDeArmado([aprobado(1, 1)])).toBe(true)
  })
})

// ─── Escritura, contra una base simulada ────────────────────────────────────────────────────────────────────

interface Simulada {
  bracketMode?: string | null
  bracketModeError?: { code: string; message: string } | null
  jugadores?: Array<Record<string, unknown>>
  rpc?: Array<{ code: string; message: string } | null>
}

function baseSimulada(s: Simulada) {
  const llamadas: Array<Record<string, unknown>> = []
  const respuestas = [...(s.rpc ?? [null])]
  const svc = {
    from(tabla: string) {
      const q: Record<string, unknown> = {}
      const fin = () => {
        if (tabla === 'tournaments') {
          return s.bracketModeError ? { data: null, error: s.bracketModeError } : { data: { bracket_mode: s.bracketMode ?? null }, error: null }
        }
        return { data: s.jugadores ?? [], error: null }
      }
      Object.assign(q, {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => fin(),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(fin()).then(ok),
      })
      return q
    },
    rpc: async (nombre: string, args: Record<string, unknown>) => {
      llamadas.push({ nombre, ...args })
      return { data: null, error: respuestas.length > 1 ? respuestas.shift() : respuestas[0] }
    },
  }
  return { svc: svc as unknown as SupabaseClient, llamadas }
}

const inscrito = (n: number, status = 'approved') => ({
  id: `j${n}`, user_id: null, player_name: `Jugador ${n}`, handicap_at_registration: n, status, tee_id: null,
  genero: null, category_id: null, profiles: null, categories: null,
})
const torneo = { id: 't1', status: 'open', hcp_calc_mode: null }

describe('armarLaLlave', () => {
  it('arma con los aprobados (los pendientes no entran) y llama a la RPC con filas y grupos', async () => {
    const { svc, llamadas } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2), inscrito(3), inscrito(9, 'pending')] })
    const r = await armarLaLlave(svc, torneo)
    expect(r.ok).toBe(true)
    expect(llamadas).toHaveLength(1)
    expect(llamadas[0]).toMatchObject({ nombre: 'armar_llave', p_torneo: 't1' })
    const ids = (llamadas[0].p_filas as Array<{ player_a_id: string | null; player_b_id: string | null }>)
      .flatMap((f) => [f.player_a_id, f.player_b_id]).filter(Boolean)
    expect(ids).not.toContain('j9')
  })

  it('torneo empezado: 409 sin tocar la base', async () => {
    const { svc, llamadas } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2)] })
    expect(await armarLaLlave(svc, { ...torneo, status: 'in_progress' })).toEqual({ ok: false, status: 409, error: MENSAJE_LLAVE_TORNEO_EMPEZADO })
    expect(llamadas).toHaveLength(0)
  })

  it('torneo sin llave (o la base sin la columna): 409 sin tocar la base', async () => {
    for (const s of [{ bracketMode: null }, { bracketMode: 'one_vs_one' }, { bracketModeError: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } }]) {
      const { svc, llamadas } = baseSimulada({ ...s, jugadores: [inscrito(1), inscrito(2)] })
      expect(await armarLaLlave(svc, torneo)).toEqual({ ok: false, status: 409, error: MENSAJE_TORNEO_SIN_LLAVE })
      expect(llamadas).toHaveLength(0)
    }
  })

  it('orden manual con un id ajeno: 400 sin llamar a la RPC', async () => {
    const { svc, llamadas } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2)] })
    const r = await armarLaLlave(svc, torneo, ['j1', 'otro'])
    expect(r).toMatchObject({ ok: false, status: 400 })
    expect(llamadas).toHaveLength(0)
  })

  it('reintenta un deadlock y arma', async () => {
    const deadlock = { code: '40P01', message: 'deadlock detected' }
    const { svc, llamadas } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2)], rpc: [deadlock, null] })
    expect((await armarLaLlave(svc, torneo)).ok).toBe(true)
    expect(llamadas).toHaveLength(2)
  })

  it('deadlock en todos los intentos: 500 tras el tope', async () => {
    const { svc, llamadas } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2)], rpc: [{ code: '40P01', message: 'deadlock' }] })
    expect(await armarLaLlave(svc, torneo)).toMatchObject({ ok: false, status: 500 })
    expect(llamadas).toHaveLength(REINTENTOS_ARMAR_LLAVE)
  })

  it('traduce los errores de la RPC: empezó (P0003), jugador en otro grupo (23505), inscritos cambiaron (22023)', async () => {
    const casos: Array<[{ code: string; message: string }, unknown]> = [
      [{ code: 'P0003', message: 'armar_llave: el torneo ya empezó' }, { ok: false, status: 409, error: MENSAJE_LLAVE_TORNEO_EMPEZADO }],
      [{ code: '23505', message: 'armar_llave: el jugador j2 ya está en otro grupo del torneo' }, { ok: false, status: 409, error: expect.stringContaining('Jugador 2 ya está en otro grupo') }],
      [{ code: '22023', message: 'armar_llave: un jugador de la llave no es un aprobado del torneo' }, { ok: false, status: 409, error: MENSAJE_LLAVE_CAMBIARON_LOS_INSCRITOS }],
    ]
    for (const [error, esperado] of casos) {
      const { svc } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2)], rpc: [error] })
      expect(await armarLaLlave(svc, torneo)).toEqual(esperado)
    }
  })

  it('un 23505 que no nombra a un aprobado (otro UNIQUE, otro id): 500 y a Sentry', async () => {
    for (const message of [
      'duplicate key value violates unique constraint "tournament_bracket_matches_group_id_key"',
      'armar_llave: el jugador j9 ya está en otro grupo del torneo',
    ]) {
      vi.mocked(captureError).mockClear()
      const { svc } = baseSimulada({ bracketMode: 'single_elimination', jugadores: [inscrito(1), inscrito(2)], rpc: [{ code: '23505', message }] })
      expect(await armarLaLlave(svc, torneo)).toEqual({ ok: false, status: 500, error: MENSAJE_LLAVE_ERROR })
      expect(captureError).toHaveBeenCalledWith(expect.objectContaining({ code: '23505' }), expect.objectContaining({ context: 'llave.armar.23505' }))
    }
  })
})

describe('lectura y errores', () => {
  function svcDeCruces(resp: { data: unknown; error: unknown }) {
    const q: Record<string, unknown> = {}
    Object.assign(q, { select: () => q, eq: () => q, order: () => q, limit: () => q, then: (ok: (v: unknown) => unknown) => Promise.resolve(resp).then(ok) })
    return { from: () => q } as unknown as SupabaseClient
  }

  it('la base sin la tabla: sin cruces y sin llave armada', async () => {
    const ausente = { code: '42P01', message: 'relation "public.tournament_bracket_matches" does not exist' }
    expect(await leerCrucesDeLaLlave(svcDeCruces({ data: null, error: ausente }), 't')).toEqual([])
    expect(await tieneLlaveArmada(svcDeCruces({ data: null, error: ausente }), 't')).toBe(false)
  })

  it('otro error de lectura lanza (no inventa una llave vacía)', async () => {
    await expect(leerCrucesDeLaLlave(svcDeCruces({ data: null, error: { code: '57014', message: 'timeout' } }), 't')).rejects.toThrow()
    await expect(tieneLlaveArmada(svcDeCruces({ data: null, error: { code: '57014', message: 'timeout' } }), 't')).rejects.toThrow()
  })

  it('mapea las filas a cruces con su grupo', async () => {
    const fila = { ronda: 1, posicion: 0, player_a_id: 'a', player_b_id: 'b', siembra_a: 1, siembra_b: 2, ganador_player_id: null, decision: null, group_id: 'g' }
    const decidida = { ...fila, posicion: 1, ganador_player_id: 'b', decision: 'jugado', resultado: '4&3' }
    expect(await leerCrucesDeLaLlave(svcDeCruces({ data: [fila, decidida], error: null }), 't')).toEqual([
      { ronda: 1, posicion: 0, a: 'a', b: 'b', siembraA: 1, siembraB: 2, ganador: null, decision: null, resultado: null, groupId: 'g' },
      { ronda: 1, posicion: 1, a: 'a', b: 'b', siembraA: 1, siembraB: 2, ganador: 'b', decision: 'jugado', resultado: '4&3', groupId: 'g' },
    ])
  })

  it('esJugadorEnLaLlave: solo el 23503 de los cruces', () => {
    expect(esJugadorEnLaLlave({ code: '23503', message: 'update or delete on table "players" violates foreign key constraint "tournament_bracket_matches_player_a_id_fkey" on table "tournament_bracket_matches"' })).toBe(true)
    expect(esJugadorEnLaLlave({ code: '23503', message: 'violates foreign key constraint on table "scores"' })).toBe(false)
    expect(esJugadorEnLaLlave({ code: '23505', message: 'tournament_bracket_matches' })).toBe(false)
    expect(esJugadorEnLaLlave(null)).toBe(false)
  })
})

// decidirCruce: lo que el comité decide en un cruce (desempate D1, walkover, retiro, deshacer), siempre por RPC y con
// la llave puesta al día después. Plan de llaves §5 («Decidir»).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

type Cruce = { id: string; ronda: number; posicion: number; a: string | null; b: string | null; ganador: string | null; decision: string | null; groupId: string | null }
let cruces: Cruce[] = []
vi.mock('./llave', () => ({
  leerCrucesDeLaLlave: vi.fn(async () => cruces),
  MENSAJE_TORNEO_SIN_LLAVE: 'Este torneo no se juega con llave.',
}))
let tarjeta: { rondaId: string; codigo: string; estado: string; playerDeFila: Map<string, string> } | undefined
let resultado: unknown
const mockReconciliar = vi.fn()
vi.mock('./llave-reconciliar', () => ({
  leerTarjetasDeLosGrupos: vi.fn(async (_s: unknown, ids: string[]) => new Map(tarjeta ? [[ids[0], tarjeta]] : [])),
  resultadoDeLaTarjeta: vi.fn(async () => ({ resultado, texto: 'AS' })),
  reconciliarLaLlave: (...a: unknown[]) => mockReconciliar(...a),
  rpcDeLaLlave: (llamar: () => unknown) => llamar(),
}))

import { decidirCruce, deshacerLaDecisionAlReabrir, MENSAJES_DECIDIR } from './llave-decidir'

const rpc = vi.fn()
const svc = { rpc } as unknown as SupabaseClient
const torneo = { id: 't1', status: 'in_progress', bracket_mode: 'single_elimination' }
const A = 'pa'
const B = 'pb'
const cruce = (c: Partial<Cruce> = {}): Cruce => ({ id: 'm0', ronda: 1, posicion: 0, a: A, b: B, ganador: null, decision: null, groupId: 'g0', ...c })
const adjudicar = (decision: 'desempate' | 'walkover' | 'retiro', ganador = A) => ({ accion: 'adjudicar' as const, cruceId: 'm0', decision, ganador })
const deshacer = { accion: 'deshacer' as const, cruceId: 'm0' }
const nombres = () => rpc.mock.calls.map(([n]) => n)

beforeEach(() => {
  cruces = [cruce()]
  tarjeta = { rondaId: 'r0', codigo: 'T0', estado: 'finalizada', playerDeFila: new Map() }
  resultado = { estado: 'empate' }
  rpc.mockReset().mockResolvedValue({ data: { cambio: true }, error: null })
  mockReconciliar.mockReset().mockResolvedValue({ ok: true })
})

describe('decidirCruce: el torneo', () => {
  it('sin llave → 409; sin empezar → 409; sin tocar nada', async () => {
    expect(await decidirCruce(svc, { ...torneo, bracket_mode: null }, adjudicar('walkover'), 'org')).toMatchObject({ ok: false, status: 409 })
    expect(await decidirCruce(svc, { ...torneo, status: 'open' }, adjudicar('walkover'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.torneoSinJugar })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('cruce de otra llave → 404', async () => {
    expect(await decidirCruce(svc, torneo, { ...deshacer, cruceId: 'otro' }, 'org')).toMatchObject({ ok: false, status: 404 })
  })

  it('cerrado: se puede decidir igual (el comité cierra la llave después del torneo)', async () => {
    expect(await decidirCruce(svc, { ...torneo, status: 'closed' }, adjudicar('walkover'), 'org')).toMatchObject({ ok: true })
  })
})

describe('decidirCruce: adjudicar', () => {
  it('walkover → avanzar_llave con la decisión y quién decidió, y pone al día la llave', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', B), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(rpc).toHaveBeenCalledWith('avanzar_llave', { p_match_id: 'm0', p_ganador: B, p_decision: 'walkover', p_resultado: null, p_por: 'org' })
    expect(mockReconciliar).toHaveBeenCalledWith(svc, 't1')
  })

  it('retiro → avanzar_llave con decisión retiro', async () => {
    await decidirCruce(svc, torneo, adjudicar('retiro'), 'org')
    expect(rpc).toHaveBeenCalledWith('avanzar_llave', expect.objectContaining({ p_decision: 'retiro', p_ganador: A }))
  })

  it('falta un lado (espera rival) → 409, nunca un cruce con un lado vacío', async () => {
    cruces = [cruce({ b: null })]
    expect(await decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinRival })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('un ganador que no juega el match → 400', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', 'pz'), 'org')).toMatchObject({ ok: false, status: 400 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('ya decidido igual → reintento idempotente; con otro ganador → 409', async () => {
    cruces = [cruce({ ganador: A, decision: 'walkover' })]
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', A), 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', B), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.otroGanador })
    expect(await decidirCruce(svc, torneo, adjudicar('retiro', A), 'org')).toMatchObject({ ok: false, status: 409 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('P0003 (otro decidió entre la lectura y el candado) → 409', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0003', message: 'x' } })
    expect(await decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.llaveCambio })
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('error de base → lanza (la ruta responde 500)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'caída' } })
    await expect(decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).rejects.toThrow('caída')
  })

  it('la llave no se pudo poner al día → la decisión vale igual (llaveAlDia false)', async () => {
    mockReconciliar.mockResolvedValue({ ok: false, status: 500, error: 'x' })
    expect(await decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: false })
  })
})

describe('decidirCruce: desempate (D1)', () => {
  it('AS al último hoyo con la tarjeta cerrada → adjudicar_desempate atado a esa tarjeta', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('desempate', B), 'org')).toMatchObject({ ok: true })
    expect(rpc).toHaveBeenCalledWith('adjudicar_desempate', { p_match_id: 'm0', p_ganador: B, p_ronda_id: 'r0', p_por: 'org' })
  })

  it('sin tarjeta → 409', async () => {
    cruces = [cruce({ groupId: null })]
    expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    tarjeta = undefined
    cruces = [cruce()]
    expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('tarjeta abierta → 409', async () => {
    tarjeta = { ...tarjeta!, estado: 'en_curso' }
    expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaAbierta })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('el match tiene ganador o quedó sin terminar → no hay desempate (409)', async () => {
    for (const r of [{ estado: 'ganado', ganador: A }, { estado: 'sin_terminar' }, null]) {
      resultado = r
      expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinEmpate })
    }
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('decidirCruce: deshacer', () => {
  it('una decisión del comité → deshacer_decision_del_cruce y pone al día la llave', async () => {
    cruces = [cruce({ ganador: A, decision: 'walkover' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(nombres()).toEqual(['deshacer_decision_del_cruce'])
    expect(rpc).toHaveBeenCalledWith('deshacer_decision_del_cruce', { p_match_id: 'm0' })
    expect(mockReconciliar).toHaveBeenCalledTimes(1)
  })

  it('sin ganador → nada que deshacer (idempotente)', async () => {
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('jugado → 409 (se corrige reabriendo la tarjeta); bye → 409', async () => {
    cruces = [cruce({ ganador: A, decision: 'jugado' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.deshacerJugado })
    cruces = [cruce({ b: null, ganador: A, decision: 'bye' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.deshacerBye })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('el siguiente ya se jugó (P0003) → 409; con datos asociados → 409', async () => {
    cruces = [cruce({ ganador: A, decision: 'desempate' })]
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0003', message: 'x' } })
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.siguienteJugado })
    rpc.mockResolvedValueOnce({ data: { cambio: false, grupo_descartado: null, motivo: 'con-datos' }, error: null })
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.conDatos })
    expect(mockReconciliar).not.toHaveBeenCalled()
  })
})

describe('deshacerLaDecisionAlReabrir', () => {
  it('sin cruce, sin ganador, walkover, retiro o bye → nada (la adjudicación manda sobre los golpes)', async () => {
    for (const c of [null, { id: 'm0', ganador_player_id: null, decision: null }, ...['walkover', 'retiro', 'bye'].map((d) => ({ id: 'm0', ganador_player_id: A, decision: d }))]) {
      expect(await deshacerLaDecisionAlReabrir(svc, c)).toBe('sin-cambio')
    }
    expect(rpc).not.toHaveBeenCalled()
  })

  it('jugado o desempate → deshacer_decision_del_cruce', async () => {
    for (const decision of ['jugado', 'desempate']) {
      rpc.mockClear()
      expect(await deshacerLaDecisionAlReabrir(svc, { id: 'm0', ganador_player_id: A, decision })).toBe('deshecha')
      expect(rpc).toHaveBeenCalledWith('deshacer_decision_del_cruce', { p_match_id: 'm0' })
    }
  })

  it('P0003 o con-datos → siguiente-jugado; otro error → lanza', async () => {
    const jugado = { id: 'm0', ganador_player_id: A, decision: 'jugado' }
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'P0003', message: 'x' } })
    expect(await deshacerLaDecisionAlReabrir(svc, jugado)).toBe('siguiente-jugado')
    rpc.mockResolvedValueOnce({ data: { cambio: false, motivo: 'con-datos' }, error: null })
    expect(await deshacerLaDecisionAlReabrir(svc, jugado)).toBe('siguiente-jugado')
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'caída' } })
    await expect(deshacerLaDecisionAlReabrir(svc, jugado)).rejects.toThrow('caída')
  })
})

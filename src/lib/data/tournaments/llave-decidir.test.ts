// decidirCruce: lo que el comité decide en un cruce (desempate D1, walkover, retiro, deshacer), siempre por RPC y con
// la llave puesta al día después. Plan de llaves §5 («Decidir»).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

type Cruce = { id: string; ronda: number; posicion: number; a: string | null; b: string | null; ganador: string | null; decision: string | null; groupId: string | null }
let cruces: Cruce[] = []
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('./llave', () => ({
  leerCrucesDeLaLlave: vi.fn(async () => cruces),
  MENSAJE_TORNEO_SIN_LLAVE: 'Este torneo no se juega con llave.',
}))
let tarjeta: { rondaId: string; codigo: string; estado: string; playerDeFila: Map<string, string> } | undefined
let resultado: unknown
let texto: string | null = 'AS'
const mockReconciliar = vi.fn()
vi.mock('./match-del-grupo', () => ({
  leerTarjetasDeLosGrupos: vi.fn(async (_s: unknown, ids: string[]) => new Map(tarjeta ? [[ids[0], tarjeta]] : [])),
}))
vi.mock('./llave-reconciliar', () => ({
  resultadoDeLaTarjeta: vi.fn(async () => ({ resultado, texto })),
  reconciliarLaLlave: (...a: unknown[]) => mockReconciliar(...a),
  rpcDeLaLlave: (llamar: () => unknown) => llamar(),
}))

import { decidirCruce, decisionDelComiteTrabaReabrir, deshacerAdjudicacionesPorRetiro, siguienteEnJuegoAntesDeReabrir, deshacerLaDecisionAlReabrir, MENSAJES_DECIDIR } from './llave-decidir'
import { captureError } from '@/lib/error-tracking'
import { resultadoDeLaTarjeta } from './llave-reconciliar'
import { leerCrucesDeLaLlave } from './llave'

// Las RPC de la llave (`rpcLlave`); la huella de la tarjeta se responde aparte (`huella`).
const rpcLlave = vi.fn()
let huella: { data: unknown; error: unknown }
const rpc = vi.fn((n: string, a: unknown) => (n === 'huella_de_la_tarjeta' ? Promise.resolve(huella) : rpcLlave(n, a)))
let estadoDelPerdedor: string | null
let estadoDelGanador: string | null
/** La lectura de `players` trae menos filas de las pedidas (una fila borrada o un filtro que no calzó). */
let filasDeJugadores: number | null
const idLeido = vi.fn()
/** Los cruces de un jugador, del más avanzado al primero (`deshacerAdjudicacionesPorRetiro`), y el filtro con que se pidieron. */
let crucesDelJugador: { data: unknown; error: unknown }
const filtroDelCruce = vi.fn()
const from = vi.fn((tabla: string) => (tabla === 'tournament_bracket_matches'
  ? { select: () => ({ eq: () => ({ or: (f: string) => {
      filtroDelCruce(f)
      return { order: async () => crucesDelJugador }
    } }) }) }
  : { select: () => ({ in: async (_c: string, ids: string[]) => {
      idLeido(ids)
      // A gana en los tests: B es el perdedor.
      const filas = ids.map((id) => ({ id, status: id === B ? estadoDelPerdedor : estadoDelGanador }))
      return { data: filasDeJugadores == null ? filas : filas.slice(0, filasDeJugadores), error: null }
    } }) }))
const svc = { rpc, from } as unknown as SupabaseClient
const torneo = { id: 't1', status: 'in_progress', bracket_mode: 'single_elimination' }
const A = 'pa'
const B = 'pb'
const cruce = (c: Partial<Cruce> = {}): Cruce => ({ id: 'm0', ronda: 1, posicion: 0, a: A, b: B, ganador: null, decision: null, groupId: 'g0', ...c })
const adjudicar = (decision: 'desempate' | 'walkover' | 'retiro' | 'comite', ganador = A) => ({ accion: 'adjudicar' as const, cruceId: 'm0', decision, ganador })
const deshacer = { accion: 'deshacer' as const, cruceId: 'm0' }
const nombres = () => rpcLlave.mock.calls.map(([n]) => n)

beforeEach(() => {
  cruces = [cruce()]
  tarjeta = { rondaId: 'r0', codigo: 'T0', estado: 'finalizada', playerDeFila: new Map() }
  resultado = { estado: 'empate' }
  texto = 'AS'
  rpcLlave.mockReset().mockResolvedValue({ data: { cambio: true }, error: null })
  rpc.mockClear()
  huella = { data: 'h0', error: null }
  estadoDelPerdedor = 'approved'
  estadoDelGanador = 'approved'
  filasDeJugadores = null
  idLeido.mockClear()
  mockReconciliar.mockReset().mockResolvedValue({ ok: true })
})

describe('decidirCruce: el torneo', () => {
  it('sin llave → 409; sin empezar → 409; sin tocar nada', async () => {
    expect(await decidirCruce(svc, { ...torneo, bracket_mode: null }, adjudicar('walkover'), 'org')).toMatchObject({ ok: false, status: 409 })
    expect(await decidirCruce(svc, { ...torneo, status: 'open' }, adjudicar('walkover'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.torneoSinJugar })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('cruce de otra llave → 404', async () => {
    expect(await decidirCruce(svc, torneo, { ...deshacer, cruceId: 'otro' }, 'org')).toMatchObject({ ok: false, status: 404 })
  })

  it('cerrado: se puede decidir igual (el comité cierra la llave después del torneo)', async () => {
    estadoDelPerdedor = 'withdrawn'
    expect(await decidirCruce(svc, { ...torneo, status: 'closed' }, adjudicar('walkover'), 'org')).toMatchObject({ ok: true })
  })
})

describe('decidirCruce: adjudicar', () => {
  // Walkover y retiro exigen a alguien fuera: B se retiró (WD).
  beforeEach(() => { estadoDelPerdedor = 'withdrawn' })

  it('walkover → avanzar_llave con la decisión y quién decidió, y pone al día la llave', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', B), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(rpcLlave).toHaveBeenCalledWith('avanzar_llave', { p_match_id: 'm0', p_ganador: B, p_decision: 'walkover', p_resultado: null, p_por: 'org' })
    expect(mockReconciliar).toHaveBeenCalledWith(svc, 't1')
  })

  it('retiro → avanzar_llave con decisión retiro', async () => {
    await decidirCruce(svc, torneo, adjudicar('retiro'), 'org')
    expect(rpcLlave).toHaveBeenCalledWith('avanzar_llave', expect.objectContaining({ p_decision: 'retiro', p_ganador: A }))
  })

  it('falta un lado (espera rival) → 409, nunca un cruce con un lado vacío', async () => {
    cruces = [cruce({ b: null })]
    expect(await decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinRival })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('un ganador que no juega el match → 400', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', 'pz'), 'org')).toMatchObject({ ok: false, status: 400 })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('ya decidido igual → reintento idempotente; con otro ganador → 409', async () => {
    cruces = [cruce({ ganador: A, decision: 'walkover' })]
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', A), 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', B), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.otroGanador })
    expect(await decidirCruce(svc, torneo, adjudicar('retiro', A), 'org')).toMatchObject({ ok: false, status: 409 })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('P0003 (otro decidió entre la lectura y el candado) → relee y decide una vez más; dos veces → 409', async () => {
    rpcLlave.mockResolvedValue({ data: null, error: { code: 'P0003', message: 'x' } })
    vi.mocked(leerCrucesDeLaLlave).mockClear()
    expect(await decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.llaveCambio })
    expect(rpcLlave).toHaveBeenCalledTimes(2)
    expect(leerCrucesDeLaLlave).toHaveBeenCalledTimes(2)
    expect(mockReconciliar).not.toHaveBeenCalled()
  })

  it('P0003 y en la relectura el cruce ya lo decidió otro con lo mismo → idempotente, sin otra RPC', async () => {
    rpcLlave.mockImplementationOnce(async () => {
      cruces = [cruce({ ganador: B, decision: 'walkover' })]
      return { data: null, error: { code: 'P0003', message: 'x' } }
    })
    expect(await decidirCruce(svc, torneo, adjudicar('walkover', B), 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    expect(rpcLlave).toHaveBeenCalledTimes(1)
  })

  it('error de base → lanza (la ruta responde 500)', async () => {
    rpcLlave.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'caída' } })
    await expect(decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).rejects.toThrow('caída')
  })

  it('la llave no se pudo poner al día → la decisión vale igual (llaveAlDia false)', async () => {
    mockReconciliar.mockResolvedValue({ ok: false, status: 500, error: 'x' })
    expect(await decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: false })
  })
})

describe('decidirCruce: comité (el match no terminó, nadie se retiró)', () => {
  // La premisa de 'comite': la tarjeta cerró sin terminar.
  beforeEach(() => { resultado = { estado: 'sin_terminar' }; texto = '1 UP' })

  it('tarjeta cerrada sin terminar, los dos compitiendo → adjudicar_con_la_tarjeta con la huella leída ANTES del motor', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('comite', B), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(rpcLlave).toHaveBeenCalledWith('adjudicar_con_la_tarjeta', {
      p_match_id: 'm0', p_ganador: B, p_decision: 'comite', p_resultado: null, p_ronda_id: 'r0', p_huella: 'h0', p_por: 'org',
    })
    expect(nombres()).toEqual(['adjudicar_con_la_tarjeta'])
    expect(idLeido.mock.calls.map(([ids]) => ids)).toEqual([[A, B]])
    const huellaEn = rpc.mock.invocationCallOrder[rpc.mock.calls.findIndex(([n]) => n === 'huella_de_la_tarjeta')]
    expect(huellaEn).toBeLessThan(vi.mocked(resultadoDeLaTarjeta).mock.invocationCallOrder.at(-1)!)
  })

  it('la tarjeta ya da un resultado (ganado o AS) → 409 sin RPC: se confirma o se desempata', async () => {
    for (const r of [{ estado: 'ganado', ganador: A }, { estado: 'ganado', ganador: B }, { estado: 'empate' }]) {
      resultado = r
      expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaConResultado })
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('el motor no da nada de la tarjeta cerrada (null) → 409 «sin juego», nunca «ya da un resultado»; sin RPC', async () => {
    resultado = null
    expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaSinJuego })
    expect(MENSAJES_DECIDIR.tarjetaSinJuego).toBe('La tarjeta no tiene juego: revísala antes de decidir.')
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('tarjeta abierta (la reabrieron y siguen) → 409 sin huella ni RPC', async () => {
    tarjeta = { rondaId: 'r0', codigo: 'T0', estado: 'en_curso', playerDeFila: new Map() }
    expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaAbierta })
    expect(rpc).not.toHaveBeenCalledWith('huella_de_la_tarjeta', expect.anything())
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('sin tarjeta (el cruce sin grupo, o el grupo sin tarjeta) → 409 sin RPC', async () => {
    tarjeta = undefined
    expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    cruces = [cruce({ groupId: null })]
    expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('la tarjeta cambió tras leerla (P0003 huella) → relee y, si ahora da un ganador, 409', async () => {
    rpcLlave.mockImplementationOnce(async () => {
      resultado = { estado: 'ganado', ganador: B }
      return { data: null, error: { code: 'P0003', message: 'huella', details: 'huella' } }
    })
    expect(await decidirCruce(svc, torneo, adjudicar('comite', A), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaConResultado })
    expect(rpcLlave).toHaveBeenCalledTimes(1)
  })

  it('la lectura de los jugadores trae menos de dos filas → lanza: nunca deja pasar comite a ciegas', async () => {
    for (const n of [0, 1]) {
      filasDeJugadores = n
      await expect(decidirCruce(svc, torneo, adjudicar('comite'), 'org')).rejects.toThrow('dos jugadores')
    }
    estadoDelPerdedor = 'withdrawn'
    filasDeJugadores = 1
    await expect(decidirCruce(svc, torneo, adjudicar('walkover'), 'org')).rejects.toThrow('dos jugadores')
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('walkover o retiro sin nadie fuera → 409 sin RPC: nunca se guarda un retiro que no pasó', async () => {
    for (const d of ['walkover', 'retiro'] as const) {
      expect(await decidirCruce(svc, torneo, adjudicar(d), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.retirosCambiaron })
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('comite con uno fuera (WD o DQ) → 409 sin RPC ni tarjeta: es walkover o retiro', async () => {
    for (const estado of ['withdrawn', 'disqualified']) {
      estadoDelPerdedor = estado
      expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.retirosCambiaron })
    }
    estadoDelPerdedor = 'approved'
    estadoDelGanador = 'withdrawn'
    expect(await decidirCruce(svc, torneo, adjudicar('comite'), 'org')).toMatchObject({ ok: false, status: 409 })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('comite ya guardado igual → reintento idempotente sin leer a nadie', async () => {
    cruces = [cruce({ ganador: A, decision: 'comite' })]
    expect(await decidirCruce(svc, torneo, adjudicar('comite', A), 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    expect(idLeido).not.toHaveBeenCalled()
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('deshacer un comite → deshacer_decision_del_cruce, sin pedir reincorporar a nadie', async () => {
    cruces = [cruce({ ganador: A, decision: 'comite' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(nombres()).toEqual(['deshacer_decision_del_cruce'])
    expect(idLeido).not.toHaveBeenCalled()
  })
})

describe('decidirCruce: desempate (D1)', () => {
  it('AS al último hoyo con la tarjeta cerrada → adjudicar_con_la_tarjeta con la huella leída ANTES del motor', async () => {
    expect(await decidirCruce(svc, torneo, adjudicar('desempate', B), 'org')).toMatchObject({ ok: true })
    expect(rpcLlave).toHaveBeenCalledWith('adjudicar_con_la_tarjeta', {
      p_match_id: 'm0', p_ganador: B, p_decision: 'desempate', p_resultado: null, p_ronda_id: 'r0', p_huella: 'h0', p_por: 'org',
    })
    const huellaEn = rpc.mock.invocationCallOrder[rpc.mock.calls.findIndex(([n]) => n === 'huella_de_la_tarjeta')]
    expect(huellaEn).toBeLessThan(vi.mocked(resultadoDeLaTarjeta).mock.invocationCallOrder.at(-1)!)
  })

  it('la tarjeta cambió tras leerla (P0003 huella) → relee la huella y el motor y adjudica con la nueva', async () => {
    rpcLlave.mockImplementationOnce(async () => {
      huella = { data: 'h1', error: null }
      return { data: null, error: { code: 'P0003', message: 'huella', details: 'huella' } }
    })
    expect(await decidirCruce(svc, torneo, adjudicar('desempate', B), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(rpcLlave.mock.calls.map(([, a]) => (a as { p_huella: string }).p_huella)).toEqual(['h0', 'h1'])
  })

  it('la huella no se pudo leer → lanza, sin adjudicar', async () => {
    huella = { data: null, error: { message: 'caída' } }
    await expect(decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).rejects.toThrow('caída')
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('sin tarjeta → 409', async () => {
    cruces = [cruce({ groupId: null })]
    expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    tarjeta = undefined
    cruces = [cruce()]
    expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('tarjeta abierta → 409', async () => {
    tarjeta = { ...tarjeta!, estado: 'en_curso' }
    expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaAbierta })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('el match tiene ganador o quedó sin terminar → no hay desempate (409)', async () => {
    for (const r of [{ estado: 'ganado', ganador: A }, { estado: 'sin_terminar' }, null]) {
      resultado = r
      expect(await decidirCruce(svc, torneo, adjudicar('desempate'), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinEmpate })
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })
})

describe('decidirCruce: confirmar (el ganador que da la tarjeta, como jugado)', () => {
  const confirmar = (ganador = A) => ({ accion: 'confirmar' as const, cruceId: 'm0', ganador })

  it('la tarjeta cerrada da ese ganador → adjudicar_con_la_tarjeta jugado, con el texto del motor y quién decidió', async () => {
    resultado = { estado: 'ganado', ganador: A }
    texto = '2&1'
    expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(rpcLlave).toHaveBeenCalledWith('adjudicar_con_la_tarjeta', {
      p_match_id: 'm0', p_ganador: A, p_decision: 'jugado', p_resultado: '2&1', p_ronda_id: 'r0', p_huella: 'h0', p_por: 'org',
    })
    expect(mockReconciliar).toHaveBeenCalledWith(svc, 't1')
  })

  it('la tarjeta da otro ganador, empate o sin terminar → 409 sin adjudicar', async () => {
    resultado = { estado: 'ganado', ganador: B }
    expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.otroGanadorEnLaTarjeta })
    for (const r of [{ estado: 'empate' }, { estado: 'sin_terminar' }, null]) {
      resultado = r
      expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinGanadorEnLaTarjeta })
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('tarjeta abierta o sin tarjeta → 409; ya confirmado igual → idempotente; con otra decisión → 409', async () => {
    resultado = { estado: 'ganado', ganador: A }
    tarjeta = { ...tarjeta!, estado: 'en_curso' }
    expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.tarjetaAbierta })
    cruces = [cruce({ groupId: null })]
    expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.sinTarjeta })
    cruces = [cruce({ ganador: A, decision: 'jugado' })]
    expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    cruces = [cruce({ ganador: A, decision: 'desempate' })]
    expect(await decidirCruce(svc, torneo, confirmar(A), 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.otroGanador })
    expect(rpcLlave).not.toHaveBeenCalled()
  })
})

describe('decidirCruce: deshacer', () => {
  it('una decisión del comité → deshacer_decision_del_cruce y pone al día la llave', async () => {
    cruces = [cruce({ ganador: A, decision: 'walkover' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(nombres()).toEqual(['deshacer_decision_del_cruce'])
    expect(rpcLlave).toHaveBeenCalledWith('deshacer_decision_del_cruce', { p_match_id: 'm0' })
    expect(mockReconciliar).toHaveBeenCalledTimes(1)
  })

  it('perdedor fuera y ganador compitiendo → 409 sin deshacer (WD: «reincorpóralo»; DQ: no se puede deshacer)', async () => {
    for (const [decision, estado, error] of [
      ['walkover', 'withdrawn', MENSAJES_DECIDIR.sigueRetirado],
      ['retiro', 'disqualified', MENSAJES_DECIDIR.sigueDescalificado],
    ] as const) {
      cruces = [cruce({ ganador: A, decision })]
      estadoDelPerdedor = estado
      expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error })
    }
    expect(rpcLlave).not.toHaveBeenCalled()
    // Lee a los dos del match, en una consulta.
    expect(from).toHaveBeenCalledWith('players')
    expect(idLeido.mock.calls.map(([ids]) => ids)).toEqual([[A, B], [A, B]])
    expect(MENSAJES_DECIDIR.sigueDescalificado).not.toMatch(/reincorp/i)
  })

  it('cruce desierto (los dos fuera) o ganador fuera → el comité puede deshacer', async () => {
    for (const [perdedor, ganador] of [['withdrawn', 'withdrawn'], ['disqualified', 'withdrawn'], ['approved', 'disqualified']] as const) {
      rpcLlave.mockClear()
      cruces = [cruce({ ganador: A, decision: 'walkover' })]
      estadoDelPerdedor = perdedor
      estadoDelGanador = ganador
      expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: true, cambio: true, llaveAlDia: true })
      expect(rpcLlave).toHaveBeenCalledWith('deshacer_decision_del_cruce', { p_match_id: 'm0' })
    }
  })

  it('desempate: no mira al perdedor (no es un retiro)', async () => {
    cruces = [cruce({ ganador: A, decision: 'desempate' })]
    estadoDelPerdedor = 'withdrawn'
    from.mockClear()
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toMatchObject({ ok: true, cambio: true })
    expect(from).not.toHaveBeenCalled()
  })

  it('sin ganador → nada que deshacer (idempotente)', async () => {
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: true, cambio: false, llaveAlDia: true })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('jugado → 409 (se corrige reabriendo la tarjeta); bye → 409', async () => {
    cruces = [cruce({ ganador: A, decision: 'jugado' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.deshacerJugado })
    cruces = [cruce({ b: null, ganador: A, decision: 'bye' })]
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.deshacerBye })
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('el siguiente ya se jugó (P0003) → 409; con datos asociados → 409', async () => {
    cruces = [cruce({ ganador: A, decision: 'desempate' })]
    rpcLlave.mockResolvedValueOnce({ data: null, error: { code: 'P0003', message: 'x' } })
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.siguienteJugado })
    rpcLlave.mockResolvedValueOnce({ data: { cambio: false, grupo_descartado: null, motivo: 'con-datos' }, error: null })
    expect(await decidirCruce(svc, torneo, deshacer, 'org')).toEqual({ ok: false, status: 409, error: MENSAJES_DECIDIR.conDatos })
    expect(mockReconciliar).not.toHaveBeenCalled()
  })
})

describe('deshacerLaDecisionAlReabrir', () => {
  it('sin cruce, sin ganador, walkover, retiro o bye → nada (la adjudicación manda sobre los golpes)', async () => {
    for (const c of [null, { id: 'm0', ganador_player_id: null, decision: null }, ...['walkover', 'retiro', 'bye'].map((d) => ({ id: 'm0', ganador_player_id: A, decision: d }))]) {
      expect(await deshacerLaDecisionAlReabrir(svc, c)).toBe('sin-cambio')
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('jugado o desempate → deshacer_decision_del_cruce', async () => {
    for (const decision of ['jugado', 'desempate']) {
      rpcLlave.mockClear()
      expect(await deshacerLaDecisionAlReabrir(svc, { id: 'm0', ganador_player_id: A, decision })).toBe('deshecha')
      expect(rpcLlave).toHaveBeenCalledWith('deshacer_decision_del_cruce', { p_match_id: 'm0' })
    }
  })

  it('P0003 o con-datos → siguiente-jugado; otro error → lanza', async () => {
    const jugado = { id: 'm0', ganador_player_id: A, decision: 'jugado' }
    rpcLlave.mockResolvedValueOnce({ data: null, error: { code: 'P0003', message: 'x' } })
    expect(await deshacerLaDecisionAlReabrir(svc, jugado)).toBe('siguiente-jugado')
    rpcLlave.mockResolvedValueOnce({ data: { cambio: false, motivo: 'con-datos' }, error: null })
    expect(await deshacerLaDecisionAlReabrir(svc, jugado)).toBe('siguiente-jugado')
    rpcLlave.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'caída' } })
    await expect(deshacerLaDecisionAlReabrir(svc, jugado)).rejects.toThrow('caída')
  })
})

describe('deshacerAdjudicacionesPorRetiro (deshacer «Se retiró»)', () => {
  const automatico = { id: 'm0', ganador_player_id: B, decision: 'walkover', decidido_por: null }
  beforeEach(() => {
    crucesDelJugador = { data: [automatico], error: null }
    rpcLlave.mockResolvedValue({ data: { cambio: true, grupo_descartado: null, motivo: null }, error: null })
    filtroDelCruce.mockClear()
    vi.mocked(captureError).mockClear()
  })

  it('walkover automático de su cruce → deshacer_adjudicacion_por_retiro con el jugador', async () => {
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 1, alComite: 0 })
    expect(rpcLlave).toHaveBeenCalledWith('deshacer_adjudicacion_por_retiro', { p_match_id: 'm0', p_jugador: A })
    expect(filtroDelCruce).toHaveBeenCalledWith(`player_a_id.eq.${A},player_b_id.eq.${A}`)
  })

  // Defensivo: en eliminación simple quien pierde sale de la llave, así que esta forma no ocurre en una llave real;
  // fija que el recorrido no dependa de la forma del cuadro.
  it('recorre todos sus cruces, no solo el último: el walkover automático de una ronda anterior también se deshace', async () => {
    crucesDelJugador = { data: [
      { id: 'm2', ronda: 2, ganador_player_id: null, decision: null, decidido_por: null },
      { id: 'm1', ronda: 1, ganador_player_id: B, decision: 'walkover', decidido_por: null },
    ], error: null }
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 1, alComite: 0 })
    expect(rpcLlave.mock.calls).toEqual([['deshacer_adjudicacion_por_retiro', { p_match_id: 'm1', p_jugador: A }]])
  })

  it('dos perdidos así: los deshace en el orden de la lectura (del más avanzado al primero)', async () => {
    crucesDelJugador = { data: [
      { id: 'm3', ronda: 3, ganador_player_id: B, decision: 'retiro', decidido_por: null },
      { id: 'm2', ronda: 2, ganador_player_id: A, decision: 'jugado', decidido_por: null },
      { id: 'm1', ronda: 1, ganador_player_id: B, decision: 'walkover', decidido_por: null },
    ], error: null }
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 2, alComite: 0 })
    expect(rpcLlave.mock.calls.map(([, a]) => (a as { p_match_id: string }).p_match_id)).toEqual(['m3', 'm1'])
  })

  it('retiro automático también', async () => {
    crucesDelJugador = { data: [{ ...automatico, decision: 'retiro' }], error: null }
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 1, alComite: 0 })
  })

  it('del comité (decidido_por), jugado, desempate, sin ganador, ganado por él o sin cruce → ni la RPC', async () => {
    for (const data of [
      { ...automatico, decidido_por: 'org' }, { ...automatico, decision: 'jugado' }, { ...automatico, decision: 'desempate' },
      { ...automatico, ganador_player_id: null, decision: null }, { ...automatico, ganador_player_id: A }, null,
    ]) {
      crucesDelJugador = { data: data ? [data] : [], error: null }
      expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 0, alComite: 0 })
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('el siguiente ya se jugó (P0003) o con datos asociados → al comité con aviso en Sentry, sin lanzar', async () => {
    rpcLlave.mockResolvedValueOnce({ data: null, error: { code: 'P0003', message: 'x' } })
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 0, alComite: 1 })
    rpcLlave.mockResolvedValueOnce({ data: { cambio: false, grupo_descartado: null, motivo: 'con-datos' }, error: null })
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 0, alComite: 1 })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.deshacer-retiro.al-comite', level: 'warning' }))
  })

  it('bajo candado ya no era automática o sigue retirado (motivo) → nada, sin aviso', async () => {
    for (const motivo of ['comite', 'retirado', 'sin-adjudicacion']) {
      rpcLlave.mockResolvedValueOnce({ data: { cambio: false, grupo_descartado: null, motivo }, error: null })
      expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 0, alComite: 0 })
    }
    expect(captureError).not.toHaveBeenCalled()
  })

  it('la lectura o la RPC fallan → al comité (aviso al anotador) con el error en Sentry, nunca lanza', async () => {
    crucesDelJugador = { data: null, error: { message: 'caída' } }
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 0, alComite: 1 })
    crucesDelJugador = { data: [automatico], error: null }
    rpcLlave.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'caída' } })
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A])).toEqual({ deshechas: 0, alComite: 1 })
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.deshacer-retiro', level: 'error' }))
  })

  it('la pareja: cada uno por separado', async () => {
    expect(await deshacerAdjudicacionesPorRetiro(svc, 't1', [A, B])).toEqual({ deshechas: 1, alComite: 0 })
  })
})

describe('decisionDelComiteTrabaReabrir (pre-chequeo de «Reabrir tarjeta»)', () => {
  it('solo un cruce con ganador decidido por el comité traba la reapertura', () => {
    expect(decisionDelComiteTrabaReabrir({ id: 'm0', ganador_player_id: A, decision: 'comite' })).toBe(true)
    for (const decision of ['jugado', 'desempate', 'walkover', 'retiro', 'bye', null]) {
      expect(decisionDelComiteTrabaReabrir({ id: 'm0', ganador_player_id: A, decision })).toBe(false)
    }
    expect(decisionDelComiteTrabaReabrir({ id: 'm0', ganador_player_id: null, decision: 'comite' })).toBe(false)
    expect(decisionDelComiteTrabaReabrir(null)).toBe(false)
  })
})

describe('siguienteEnJuegoAntesDeReabrir (pre-chequeo de «Reabrir tarjeta»)', () => {
  it('jugado o desempate con ganador → pregunta a cruce_siguiente_en_juego', async () => {
    for (const decision of ['jugado', 'desempate']) {
      rpcLlave.mockReset().mockResolvedValueOnce({ data: true, error: null })
      expect(await siguienteEnJuegoAntesDeReabrir(svc, { id: 'm0', ganador_player_id: A, decision })).toBe(true)
      expect(rpcLlave).toHaveBeenCalledWith('cruce_siguiente_en_juego', { p_match_id: 'm0' })
    }
    rpcLlave.mockReset().mockResolvedValueOnce({ data: false, error: null })
    expect(await siguienteEnJuegoAntesDeReabrir(svc, { id: 'm0', ganador_player_id: A, decision: 'jugado' })).toBe(false)
  })

  it('sin cruce, sin ganador, walkover o retiro → false sin consultar', async () => {
    rpcLlave.mockReset()
    for (const c of [null, { id: 'm0', ganador_player_id: null, decision: null }, { id: 'm0', ganador_player_id: A, decision: 'walkover' }, { id: 'm0', ganador_player_id: A, decision: 'retiro' }]) {
      expect(await siguienteEnJuegoAntesDeReabrir(svc, c)).toBe(false)
    }
    expect(rpcLlave).not.toHaveBeenCalled()
  })

  it('la base falla → lanza', async () => {
    rpcLlave.mockReset().mockResolvedValueOnce({ data: null, error: { message: 'caída' } })
    await expect(siguienteEnJuegoAntesDeReabrir(svc, { id: 'm0', ganador_player_id: A, decision: 'jugado' })).rejects.toThrow('caída')
  })
})

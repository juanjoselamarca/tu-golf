/**
 * `leerMatchDelGrupo` / `matchDelGrupoDesdeLaTarjeta`: la fuente única del match de un grupo para la copa y la llave.
 * Cadena real del motor (`buildMatchResult` → `calcularMatchPlay`) con los hoyos 1-9 de Los Leones.
 */
import { describe, it, expect, vi } from 'vitest'
import { LEONES_1_9 } from '@/golf/formats/__fixtures__/los-leones-1-9'

const tarjetas = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/data/ronda-libre', () => ({
  cargarRondaLibreEnVivo: vi.fn(async (_sb: unknown, codigo: string) => tarjetas.get(codigo) ?? { status: 'not_found' }),
}))

import { leerMatchDelGrupo, matchDelGrupoDesdeLaTarjeta, type TarjetaLeida } from './match-del-grupo'

const PAR = LEONES_1_9.map((h) => h.par)
const parMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.par]))
const siMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.stroke_index]))
const golpes = (arr: readonly number[]) => Object.fromEntries(arr.map((v, i) => [String(i + 1), v]))
const conDelta = (d: Partial<Record<number, number>>) => PAR.map((p, i) => p + (d[i + 1] ?? 0))

function tarjeta(filas: Array<{ id: string; nombre: string; g: readonly number[] }>, estado = 'finalizada') {
  return {
    ronda: {
      id: 'r1', codigo: 'C1', holes: 9, hoyo_inicio: 1, formato_juego: 'match_play', modo_juego: 'neto', estado,
      ronda_libre_jugadores: filas.map((f) => ({ id: f.id, nombre: f.nombre, scores: golpes(f.g) })),
    },
    parMap, siMap, courseHcpMap: Object.fromEntries(filas.map((f) => [f.id, 0])),
  } as unknown as TarjetaLeida
}

/** Ana (fila fA) contra Bea (fB). */
const ENLACE = new Map([['fA', 'pAna'], ['fB', 'pBea']])
const AS = () => tarjeta([{ id: 'fA', nombre: 'Ana', g: conDelta({ 3: 1, 6: -1 }) }, { id: 'fB', nombre: 'Bea', g: PAR }])
/** Bea gana 5&4 en la tarjeta. */
const BEA_5_Y_4 = () => tarjeta([{ id: 'fA', nombre: 'Ana', g: conDelta({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }).slice(0, 5) }, { id: 'fB', nombre: 'Bea', g: PAR.slice(0, 5) }])

describe('matchDelGrupoDesdeLaTarjeta', () => {
  it('sin cruce: los dos jugadores en el orden de la tarjeta y el resultado del motor', () => {
    const m = matchDelGrupoDesdeLaTarjeta(BEA_5_Y_4(), ENLACE)
    expect(m).toMatchObject({
      filas: 2, esMatch: true, sinEnlace: [], tarjetaCerrada: true, adjudicado: null, decision: null, estado: 'cerrado',
      a: { filaId: 'fA', playerId: 'pAna', nombre: 'Ana' }, b: { filaId: 'fB', playerId: 'pBea', nombre: 'Bea' },
    })
    expect(m.resultado).toMatchObject({ isFinished: true, winner: 'b', display: '5&4' })
  })

  it('tarjeta abierta con el match terminado: por cerrar', () => {
    const t = BEA_5_Y_4()
    t.ronda.estado = 'en_curso'
    expect(matchDelGrupoDesdeLaTarjeta(t, ENLACE)).toMatchObject({ tarjetaCerrada: false, estado: 'por_cerrar' })
  })

  it('AS al último hoyo decidido por desempate (D1): la adjudicación manda, el resultado del motor sigue siendo AS', () => {
    const m = matchDelGrupoDesdeLaTarjeta(AS(), ENLACE, { ganador: 'pBea', decision: 'desempate' })
    expect(m).toMatchObject({ adjudicado: 'b', decision: 'desempate', estado: 'cerrado' })
    expect(m.resultado).toMatchObject({ isFinished: true, winner: null })
  })

  it('walkover con la tarjeta sin golpes: el match queda cerrado a favor de quien fijó el comité', () => {
    const vacia = tarjeta([{ id: 'fA', nombre: 'Ana', g: [] }, { id: 'fB', nombre: 'Bea', g: [] }], 'en_curso')
    expect(matchDelGrupoDesdeLaTarjeta(vacia, ENLACE)).toMatchObject({ adjudicado: null, estado: 'sin_empezar' })
    expect(matchDelGrupoDesdeLaTarjeta(vacia, ENLACE, { ganador: 'pAna', decision: 'walkover' })).toMatchObject({ adjudicado: 'a', decision: 'walkover', estado: 'cerrado' })
  })

  it('retiro a mitad del match: manda sobre los golpes aunque el que se retiró iba arriba', () => {
    const t = tarjeta([{ id: 'fA', nombre: 'Ana', g: PAR.slice(0, 3) }, { id: 'fB', nombre: 'Bea', g: conDelta({ 1: 1 }).slice(0, 3) }], 'en_curso')
    expect(matchDelGrupoDesdeLaTarjeta(t, ENLACE)).toMatchObject({ estado: 'en_juego' })
    expect(matchDelGrupoDesdeLaTarjeta(t, ENLACE, { ganador: 'pBea', decision: 'retiro' })).toMatchObject({ adjudicado: 'b', estado: 'cerrado' })
  })

  it("un cruce 'jugado' (lo dio el motor) o sin decidir no es adjudicación: mandan los golpes", () => {
    expect(matchDelGrupoDesdeLaTarjeta(BEA_5_Y_4(), ENLACE, { ganador: 'pBea', decision: 'jugado' })).toMatchObject({ adjudicado: null, decision: null })
    expect(matchDelGrupoDesdeLaTarjeta(AS(), ENLACE, { ganador: null, decision: null })).toMatchObject({ adjudicado: null, estado: 'cerrado' })
  })

  it('el comité adjudicó a alguien que no está en la tarjeta: LANZA (la llave y la tarjeta no calzan)', () => {
    expect(() => matchDelGrupoDesdeLaTarjeta(AS(), ENLACE, { ganador: 'pOtro', decision: 'walkover' })).toThrow(/no está en la tarjeta/)
  })

  it('una tarjeta de 1 fila o sin enlace: no es match; dice qué filas no tienen inscrito', () => {
    const sola = tarjeta([{ id: 'fA', nombre: 'Ana', g: PAR }])
    expect(matchDelGrupoDesdeLaTarjeta(sola, ENLACE)).toMatchObject({ filas: 1, esMatch: false, b: null, resultado: null })
    const sinEnlace = matchDelGrupoDesdeLaTarjeta(AS(), new Map([['fA', 'pAna']]))
    expect(sinEnlace.sinEnlace).toEqual([{ filaId: 'fB', playerId: null, nombre: 'Bea' }])
  })
})

describe('leerMatchDelGrupo', () => {
  it('lee la tarjeta por su código y arma el match', async () => {
    tarjetas.set('C1', { ...BEA_5_Y_4(), status: 'ok' })
    const m = await leerMatchDelGrupo({} as never, { codigo: 'C1', playerDeFila: ENLACE }, null)
    expect(m.resultado?.display).toBe('5&4')
  })
  it('una tarjeta que no se pudo leer LANZA (nunca un match inventado)', async () => {
    await expect(leerMatchDelGrupo({} as never, { codigo: 'NO', playerDeFila: ENLACE }, null)).rejects.toThrow(/la tarjeta NO respondió not_found/)
  })
})

import { describe, expect, it } from 'vitest'
import { cierreDelCruce, hoyoQueElCierreDelCruceConfirma, hoyoSaltadoDelCruce, matchQueMuestraLaHoja } from './cierre-del-cruce'
import { hoyosQueElCruceNoRellena, hoyosQueNoSeRellenan } from './hoyos-sin-rellenar'
import { matchDeLaRonda, resultadoDelMatchDecidido } from './match-de-la-ronda'
import { hojaFinalizarGrupo } from '@/components/ronda/finalizar-copy'
import { primerHoyoQueElCierreRellenaria, type TarjetaDelPaso } from './paso-de-hoyo'
import { completarHoyosSinMarcarConPar, type ScoresDeTarjeta } from './tarjeta-historica'
import { CONCEDE } from '@/golf/formats/match-play'

const orden = Array.from({ length: 18 }, (_, i) => i + 1)
const parMap = Object.fromEntries(orden.map(h => [h, 4]))
const hoyos = orden.map(h => ({ numero: h, par: 4, stroke_index: h }))
const ronda = {
  formato_juego: 'match_play', holes: 18, modo_juego: 'gross', hoyo_inicio: 1,
  ronda_libre_jugadores: [{ id: 'a', nombre: 'Ana' }, { id: 'b', nombre: 'Bea' }],
} as const
const jugadores = ronda.ronda_libre_jugadores
const calcularMatch = (s: Record<string, ScoresDeTarjeta | undefined>) =>
  matchDeLaRonda({ ronda, scoresPorJugador: s as Record<string, Record<number, number>>, hoyos, courseHcpPorJugador: { a: 0, b: 0 } })

/** Tarjeta con 4 en `hasta` hoyos (en orden), y los cambios que se pidan. */
const tarjeta = (hasta: number, cambios: Record<number, number> = {}): Record<number, number> =>
  ({ ...Object.fromEntries(orden.slice(0, hasta).map(h => [h, 4])), ...cambios })

const cierre = (scores: Record<string, Record<number, number>>, hoyoEnPantalla: number, confirman?: string[]) => cierreDelCruce({
  formato: 'match_play', ordenHoyos: orden, jugadores, scores, hoyoEnPantalla, parMap,
  matchResult: calcularMatch(scores), calcularMatch, confirman,
})

describe('cierreDelCruce — el último hoyo en pantalla se confirma antes de decidir (Fable v1 P1-2)', () => {
  it('1UP tras 17, los dos en par en el 18 sin tocar +/−: el match terminó (Ana 1UP), no «sin terminar»', () => {
    const scores = { a: tarjeta(17, { 1: 3 }), b: tarjeta(17) }
    expect(calcularMatch(scores)?.isFinished).toBe(false)
    const c = cierre(scores, 18)
    expect(c.hoyoConfirmado).toBe(18)
    expect(c.reciben).toEqual(['a', 'b'])
    expect(c.matchAlCerrar?.isFinished).toBe(true)
    expect(c.sinTerminar).toBe(false)
    // El cierre (fuera de la rama del cruce) rellena el 18 a los dos: la tarjeta queda de 18.
    for (const id of ['a', 'b']) {
      const noRellenar = hoyosQueNoSeRellenan({ matchResult: calcularMatch(scores), jugadores, jugadorId: id, ordenHoyos: orden, cruce: c })
      expect(completarHoyosSinMarcarConPar(scores[id as 'a'], orden, parMap, noRellenar).rellenados).toEqual([18])
    }
  })

  it('AS tras el 18 terminó (va a desempate): `calcularMatchPlay` da isFinished sin ganador', () => {
    const c = cierre({ a: tarjeta(18), b: tarjeta(18) }, 18)
    expect(c.matchAlCerrar?.isFinished).toBe(true)
    expect(c.matchAlCerrar?.winner).toBeNull()
    expect(c.sinTerminar).toBe(false)
  })

  it('AS tras 17 con el 18 en pantalla: confirmado en par queda AS al 18, terminado (desempate)', () => {
    expect(cierre({ a: tarjeta(17), b: tarjeta(17) }, 18).sinTerminar).toBe(false)
  })

  it('el 18 en pantalla con un hoyo anterior vacío: no se confirma nada (sin terminar)', () => {
    const scores = { a: tarjeta(17), b: tarjeta(17, {}) }
    delete scores.b[5]
    const c = cierre(scores, 18)
    expect(c.hoyoConfirmado).toBeUndefined()
    expect(c.sinTerminar).toBe(true)
  })

  it('match dejado en el 12 (en pantalla): no se confirma (6UP con 7 por jugar, un par en el 12 lo cerraría 6&6)', () => {
    const scores = { a: tarjeta(11, { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3 }), b: tarjeta(11) }
    const c = cierre(scores, 12)
    expect(c.hoyoConfirmado).toBeUndefined()
    expect(c.sinTerminar).toBe(true)
    expect(c.quedoEnElHoyo).toBe(11)
    expect(hoyosQueNoSeRellenan({ matchResult: c.matchAlCerrar, jugadores, jugadorId: 'a', ordenHoyos: orden, cruce: c })).toEqual(orden)
  })

  it('scorer individual: solo confirma la tarjeta propia; sin el 18 del rival el match sigue sin terminar', () => {
    const c = cierre({ a: tarjeta(17, { 1: 3 }), b: tarjeta(17) }, 18, ['a'])
    expect(c.reciben).toEqual(['a'])
    expect(c.sinTerminar).toBe(true)
    expect(hoyosQueElCruceNoRellena(c, 'a', orden)).toEqual(orden.filter(h => h !== 18))
    expect(hoyosQueElCruceNoRellena(c, 'b', orden)).toEqual(orden)
  })

  it('el 18 que el rival dio no se rellena con par al ganador (Regla 3.2c)', () => {
    const scores = { a: tarjeta(17), b: tarjeta(17, { 18: CONCEDE }) }
    expect(hoyoQueElCierreDelCruceConfirma({ ordenHoyos: orden, jugadores, scores, hoyoEnPantalla: 18 })).toBe(18)
    const c = cierre(scores, 18)
    expect(c.reciben).not.toContain('a')
  })
})

describe('hoyoSaltadoDelCruce — hoyo saltado vs match dejado (decisión CTO, Fable v1 P1-3)', () => {
  const faltanDe = (scores: Record<string, Record<number, number>>) => (hoyo: number) =>
    jugadores.filter(j => scores[j.id]?.[hoyo] == null).map(j => j.id)

  it('match dejado: todo lo que falta es posterior al último hoyo anotado → no frena', () => {
    const scores = { a: tarjeta(11), b: tarjeta(11) }
    expect(hoyoSaltadoDelCruce({ ordenHoyos: orden, jugadores, scores, faltanEn: faltanDe(scores) })).toBeNull()
  })

  it('hoyo saltado: falta el 5 y hay golpes en el 6 → frena en el 5', () => {
    const scores = { a: tarjeta(11), b: tarjeta(11) }
    delete scores.b[5]
    expect(hoyoSaltadoDelCruce({ ordenHoyos: orden, jugadores, scores, faltanEn: faltanDe(scores) })).toEqual({ hoyo: 5, faltan: ['b'] })
  })

  it('el último hoyo anotado a medias (Ana anotó el 12, Bea no) frena: no es posterior al último anotado', () => {
    const scores = { a: tarjeta(12), b: tarjeta(11) }
    // El 12 no es saltado (nada después), pero tampoco «dejado» para Bea: lo decide el freno general del 12.
    expect(hoyoSaltadoDelCruce({ ordenHoyos: orden, jugadores, scores, faltanEn: faltanDe(scores) })).toBeNull()
  })
})

describe('primerHoyoQueElCierreRellenaria con un cruce (scorer de grupo)', () => {
  const paso = (scores: Record<string, Record<number, number>>, hoyoEnPantalla: number, conCruce: boolean): TarjetaDelPaso => ({
    formato: 'match_play', ordenHoyos: orden, equipos: [], noConfirman: new Set(), jugadores, scores,
    matchResult: calcularMatch(scores), hoyoEnPantalla, cruce: conCruce ? cierre(scores, hoyoEnPantalla) : null,
  })

  it('match dejado en el 12: sin el cruce frenaría en el 13; con el cruce no frena (abre la hoja)', () => {
    const scores = { a: tarjeta(11), b: tarjeta(11) }
    expect(primerHoyoQueElCierreRellenaria(paso(scores, 12, false))?.hoyo).toBe(13)
    expect(primerHoyoQueElCierreRellenaria(paso(scores, 12, true))).toBeNull()
  })

  it('hoyo saltado (el 5, con golpes hasta el 11): frena en el 5 igual que hoy', () => {
    const scores = { a: tarjeta(11), b: tarjeta(11) }
    delete scores.a[5]
    expect(primerHoyoQueElCierreRellenaria(paso(scores, 12, true))).toEqual({ hoyo: 5, faltan: ['a'] })
  })

  it('hoyo saltado EN PANTALLA (volvió al 5): en un cruce sin terminar no se confirma, así que frena ahí', () => {
    const scores = { a: tarjeta(11), b: tarjeta(11) }
    delete scores.a[5]; delete scores.b[5]
    expect(primerHoyoQueElCierreRellenaria(paso(scores, 5, true))).toEqual({ hoyo: 5, faltan: ['a', 'b'] })
  })
})

describe('la hoja dice lo que hace el cierre (Fable v2 P2-3, P2-4)', () => {
  it('1UP tras 17 con el par gris en el 18: la hoja dice «Ana gana 1 UP», no el match en pantalla (sin terminar)', () => {
    const scores = { a: tarjeta(17, { 1: 3 }), b: tarjeta(17) }
    const enPantalla = calcularMatch(scores)
    expect(resultadoDelMatchDecidido(enPantalla, jugadores)).toBeNull()
    const resultado = resultadoDelMatchDecidido(matchQueMuestraLaHoja(cierre(scores, 18), enPantalla), jugadores)
    expect(resultado).toMatch(/^Ana gana 1 ?UP$/)
    // Fuera de una llave, el de la pantalla.
    expect(matchQueMuestraLaHoja(null, enPantalla)).toBe(enPantalla)
  })

  it('4UP tras el 14 y el par gris en el 15: sin terminar, «Quedó en el hoyo 14» (no inventa un 4&3)', () => {
    const scores = { a: tarjeta(14, { 1: 3, 2: 3, 3: 3, 4: 3 }), b: tarjeta(14) }
    const c = cierre(scores, 15)
    expect(c.hoyoConfirmado).toBeUndefined()
    expect(c.matchAlCerrar?.isFinished).toBe(false)
    expect(c.sinTerminar).toBe(true)
    expect(c.quedoEnElHoyo).toBe(14)
    const base = { esTimba: false, esSkins: false, hoyosSinJugarTimba: [], hoyosNadieJugoTimba: [], parEnPantallaTimba: null, hoyosPorMarcar: 0 }
    const hoja = hojaFinalizarGrupo({ ...base, resultadoMatch: resultadoDelMatchDecidido(matchQueMuestraLaHoja(c, calcularMatch(scores)), jugadores), cruceSinTerminar: c.sinTerminar, quedoEnElHoyo: c.quedoEnElHoyo })
    expect(hoja).toEqual({ titulo: '¿Cerrar el match sin terminar?', detalle: 'Quedó en el hoyo 14. Lo decide el comité. Si se retoma, no lo cierres.', textoConfirmar: 'Cerrar sin terminar', textoCancelar: 'Volver al match', conCuidado: true })
  })
})

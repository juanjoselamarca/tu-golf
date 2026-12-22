// Qué dice cada cruce de la llave del en vivo (PR 5b). Los estados salen del payload (`llave-en-vivo.ts`); acá se fija
// cómo se muestran: uno por estado, el AS con y sin comité (D1: nunca «ganó»), el bye, la llave antes de iniciar y la
// pestaña con que abre.
import { describe, it, expect } from 'vitest'
import type { CruceEnVivo, JugadorDeLaLlaveEnVivo, LlaveEnVivo, MatchDelCruceEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import type { HoyoDelMatchEnVivo } from '@/lib/data/tournaments/match-en-vivo'
import { llaveDeEjemplo } from '@/lib/torneo/datos-de-ejemplo'
import {
  campeonDeLaLlaveEnVivo, centroDelCruce, esperaAlComite, filaDelCruce, filasDeLaRonda, llaveEmpezada,
  resumenDeLaRonda, rondaEnJuego, rondaInicial,
} from './llave-texto'

const j = (id: string, nombre: string, siembra: number): JugadorDeLaLlaveEnVivo => ({ id, nombre, siembra })
const ANA = j('p1', 'Ana Rojas', 1)
const BEA = j('p2', 'Bea Soto', 4)
const CATA = j('p3', 'Cata Díaz', 2)
const DANI = j('p4', 'Dani Paz', 3)

function hoyo(numero: number, resultado: HoyoDelMatchEnVivo['resultado'], estado: number): HoyoDelMatchEnVivo {
  return { numero, par: 4, golpesA: 4, golpesB: 5, recibeA: 0, recibeB: 1, resultado, estado, trasElCierre: false }
}

function match(m: Partial<MatchDelCruceEnVivo> = {}): MatchDelCruceEnVivo {
  return { a: 'p1', b: 'p2', marcador: '2 UP', lider: 'a', jugados: 5, hoyos: [hoyo(1, 'won_a', 1), hoyo(2, 'won_a', 2)], ...m }
}

function cruce(c: Partial<CruceEnVivo>): CruceEnVivo {
  return { ronda: 1, posicion: 0, a: ANA, b: BEA, ganador: null, decision: null, resultado: null, groupId: 'g1', estado: 'sin_empezar', match: null, ...c }
}

/** Semifinal (2 cruces) + Final: el tamaño mínimo con «adónde va el ganador». */
function llave(semis: [CruceEnVivo, CruceEnVivo], final: Partial<CruceEnVivo> = {}, campeon: string | null = null): LlaveEnVivo {
  return {
    tamano: 4,
    campeon,
    rondas: [
      { ronda: 1, nombre: 'Semifinal', cruces: semis },
      { ronda: 2, nombre: 'Final', cruces: [cruce({ ronda: 2, posicion: 0, a: null, b: null, groupId: null, estado: 'por_definir', ...final })] },
    ],
  }
}

const OTRA_SEMI = cruce({ posicion: 1, a: CATA, b: DANI, groupId: 'g2' })

describe('centro de la fila, por estado del cruce', () => {
  it('en juego: el marcador y por qué hoyo va', () => {
    expect(centroDelCruce(cruce({ estado: 'en_juego', match: match() }))).toEqual({ principal: '2 UP', detalle: 'tras 5', tono: 'normal' })
  })
  it('en juego sin detalle (la tarjeta no se lee): «En juego», sin inventar un marcador', () => {
    expect(centroDelCruce(cruce({ estado: 'en_juego' })).principal).toBe('En juego')
  })
  it('cerrado con ganador: solo el resultado (sin «Terminado» debajo)', () => {
    expect(centroDelCruce(cruce({ estado: 'cerrado', match: match({ marcador: '4&2' }) }))).toEqual({ principal: '4&2', detalle: null, tono: 'normal' })
  })
  it('decidido jugado: el resultado guardado, sin texto extra', () => {
    expect(centroDelCruce(cruce({ estado: 'decidido', ganador: 'p1', decision: 'jugado', resultado: '3&1' }))).toEqual({ principal: '3&1', detalle: null, tono: 'normal' })
  })
  it('decisiones del comité: walkover, retiro y desempate', () => {
    expect(centroDelCruce(cruce({ estado: 'decidido', ganador: 'p1', decision: 'walkover' })).principal).toBe('walkover')
    expect(centroDelCruce(cruce({ estado: 'decidido', ganador: 'p1', decision: 'retiro' })).principal).toBe('retiro')
    expect(centroDelCruce(cruce({ estado: 'decidido', ganador: 'p1', decision: 'desempate' }))).toMatchObject({ principal: 'AS', detalle: 'desempate' })
  })
  it('bye, sin empezar y por definir', () => {
    expect(centroDelCruce(cruce({ estado: 'bye', b: null })).principal).toBe('bye')
    expect(centroDelCruce(cruce({ estado: 'sin_empezar' }))).toMatchObject({ principal: 'vs', tono: 'tenue' })
    expect(centroDelCruce(cruce({ estado: 'por_definir', a: null }))).toMatchObject({ principal: 'vs', tono: 'tenue' })
  })
})

describe('AS: nunca «ganó» sin decisión del comité (D1)', () => {
  it('por cerrar con líder: marcador y el líder en negrita, ya definido', () => {
    const l = llave([cruce({ estado: 'por_cerrar', match: match({ marcador: '3&2' }) }), OTRA_SEMI])
    const f = filaDelCruce(l, l.rondas[0].cruces[0])
    expect(f.centro).toEqual({ principal: '3&2', detalle: null, tono: 'normal' })
    expect(f.destacado).toBe('a')
    expect(f.definido).toBe(true)
  })
  it('por cerrar en AS (sin líder): «Decide el comité», nadie destacado', () => {
    const c = cruce({ estado: 'por_cerrar', match: match({ marcador: 'AS', lider: null, jugados: 18 }) })
    const l = llave([c, OTRA_SEMI])
    const f = filaDelCruce(l, c)
    expect(esperaAlComite(c)).toBe(true)
    expect(f.centro).toEqual({ principal: 'AS', detalle: 'Decide el comité', tono: 'aviso' })
    expect(f.destacado).toBeNull()
    expect(f.definido).toBe(false)
    expect(f.etiqueta).not.toMatch(/gan/i)
  })
  it('sin terminar (tarjeta cerrada sin decisión): «Decide el comité» aunque alguien iba arriba', () => {
    const c = cruce({ estado: 'sin_terminar', match: match({ marcador: '1 UP', lider: 'a' }) })
    const l = llave([c, OTRA_SEMI])
    const f = filaDelCruce(l, c)
    expect(f.centro).toEqual({ principal: '1 UP', detalle: 'Decide el comité', tono: 'aviso' })
    expect(f.destacado).toBeNull()
    expect(f.definido).toBe(false)
  })
  it('AS resuelto por el comité (desempate): ahora sí hay ganador', () => {
    const c = cruce({ estado: 'decidido', ganador: 'p2', decision: 'desempate' })
    const l = llave([c, OTRA_SEMI])
    const f = filaDelCruce(l, c)
    expect(f.destacado).toBe('b')
    expect(f.definido).toBe(true)
  })
})

describe('fila del cruce', () => {
  it('el líder se cuenta en el orden del cruce aunque la tarjeta los tenga al revés', () => {
    const c = cruce({ estado: 'en_juego', match: match({ a: 'p2', b: 'p1', lider: 'a' }) })
    const l = llave([c, OTRA_SEMI])
    expect(filaDelCruce(l, c).destacado).toBe('b')
  })
  it('la tira va en el orden del cruce: con la tarjeta al revés, los hoyos en espejo', () => {
    const c = cruce({ estado: 'en_juego', match: match({ a: 'p2', b: 'p1', lider: 'a' }) })
    const l = llave([c, OTRA_SEMI])
    const h = filaDelCruce(l, c).hoyos!
    expect(h[0]).toMatchObject({ resultado: 'won_b', estado: -1, golpesA: 5, golpesB: 4, recibeA: 1, recibeB: 0 })
  })
  it('sin hoyos jugados no hay tira que abrir', () => {
    const c = cruce({ estado: 'sin_empezar', match: match({ marcador: '', lider: null, jugados: 0, hoyos: [hoyo(1, 'not_played', 0)] }) })
    const l = llave([c, OTRA_SEMI])
    expect(filaDelCruce(l, c).hoyos).toBeNull()
  })
  it('la siembra va en los dos lados y el nombre corto se resuelve contra el rival', () => {
    const l = llave([cruce({}), OTRA_SEMI])
    const f = filaDelCruce(l, l.rondas[0].cruces[0])
    expect(f.a).toEqual({ tipo: 'jugador', nombre: 'Ana Rojas', corto: 'A. Rojas', siembra: 1 })
    expect(f.b).toMatchObject({ tipo: 'jugador', siembra: 4 })
  })
  it('bye: el lado vacío no dice nada y no hay «pasa a…»', () => {
    const c = cruce({ estado: 'bye', b: null, ganador: 'p1', decision: 'bye', groupId: null })
    const l = llave([c, OTRA_SEMI])
    const f = filaDelCruce(l, c)
    expect(f.b).toEqual({ tipo: 'vacio' })
    expect(f.siguiente).toBeNull()
    expect(f.etiqueta).toBe('Ana Rojas, bye')
  })
  it('por definir: «X o Y» con los dos del cruce anterior', () => {
    const l = llave([cruce({}), OTRA_SEMI])
    const f = filaDelCruce(l, l.rondas[1].cruces[0])
    const nb = (t: string) => t.replace(/\u00A0/g, ' ')
    expect(f.a.tipo === 'por_definir' && nb(f.a.texto)).toBe('A. Rojas o B. Soto')
    expect(f.b.tipo === 'por_definir' && nb(f.b.texto)).toBe('C. Díaz o D. Paz')
    // Cada nombre va entero: el corte de línea solo puede caer junto a la «o».
    expect(f.a.tipo === 'por_definir' && f.a.texto).toBe('A.\u00A0Rojas o B.\u00A0Soto')
  })
  it('adónde va el ganador: la ronda siguiente y el rival que lo espera', () => {
    const l = llave([cruce({}), OTRA_SEMI], { a: null, b: DANI })
    const f = filaDelCruce(l, l.rondas[0].cruces[0])
    expect(f.siguiente).toEqual({ ronda: 2, nombreDeLaRonda: 'Final', rival: 'D. Paz' })
    expect(filaDelCruce(l, l.rondas[1].cruces[0]).siguiente).toBeNull()
  })
})

describe('la ronda y la llave', () => {
  it('orden: lo que se juega, lo definido, lo que falta y los bye', () => {
    const l: LlaveEnVivo = {
      tamano: 8, campeon: null,
      rondas: [{ ronda: 1, nombre: 'Cuartos', cruces: [
        cruce({ posicion: 0, estado: 'bye', b: null, ganador: 'p1', decision: 'bye' }),
        cruce({ posicion: 1, estado: 'sin_empezar' }),
        cruce({ posicion: 2, estado: 'decidido', ganador: 'p1', decision: 'jugado', resultado: '2&1' }),
        cruce({ posicion: 3, estado: 'en_juego', match: match() }),
      ] }],
    }
    expect(filasDeLaRonda(l, l.rondas[0]).map((f) => f.cruce.posicion)).toEqual([3, 2, 1, 0])
  })
  it('pestaña inicial: la ronda en juego; si no, la primera por definir; con todo definido, la final', () => {
    const enJuego = llave([cruce({ estado: 'decidido', ganador: 'p1', decision: 'jugado', resultado: '1 UP' }), cruce({ posicion: 1, a: CATA, b: DANI, estado: 'en_juego', match: match() })])
    expect(rondaInicial(enJuego)).toBe(1)
    expect(rondaEnJuego(enJuego.rondas[0])).toBe(true)
    const semisListas = llave(
      [cruce({ estado: 'decidido', ganador: 'p1', decision: 'jugado' }), cruce({ posicion: 1, a: CATA, b: DANI, estado: 'decidido', ganador: 'p3', decision: 'jugado' })],
      { a: ANA, b: CATA, estado: 'sin_empezar' },
    )
    expect(rondaInicial(semisListas)).toBe(2)
    const terminada = llave(
      [cruce({ estado: 'decidido', ganador: 'p1', decision: 'jugado' }), cruce({ posicion: 1, a: CATA, b: DANI, estado: 'decidido', ganador: 'p3', decision: 'jugado' })],
      { a: ANA, b: CATA, estado: 'decidido', ganador: 'p1', decision: 'jugado', resultado: '2&1' }, 'p1',
    )
    expect(rondaInicial(terminada)).toBe(2)
  })
  it('una ronda que espera al comité también es la que abre', () => {
    const l = llave([cruce({ estado: 'sin_terminar', match: match() }), OTRA_SEMI])
    expect(rondaInicial(l)).toBe(1)
  })
  it('resumen de la ronda: nada antes del primer match; los bye no cuentan', () => {
    expect(resumenDeLaRonda({ ronda: 1, nombre: 'Semifinal', cruces: [cruce({}), OTRA_SEMI] })).toBeNull()
    expect(resumenDeLaRonda({ ronda: 1, nombre: 'Cuartos', cruces: [
      cruce({ estado: 'bye', b: null }), cruce({ posicion: 1, estado: 'decidido', ganador: 'p1', decision: 'jugado' }),
      cruce({ posicion: 2, estado: 'en_juego', match: match() }), cruce({ posicion: 3 }),
    ] })).toBe('1 de 3 terminados · 1 en juego')
  })
  it('campeón: solo con la final decidida, con cómo ganó', () => {
    const semis: [CruceEnVivo, CruceEnVivo] = [cruce({ estado: 'decidido', ganador: 'p1', decision: 'jugado' }), cruce({ posicion: 1, a: CATA, b: DANI, estado: 'decidido', ganador: 'p3', decision: 'jugado' })]
    expect(campeonDeLaLlaveEnVivo(llave(semis, { a: ANA, b: CATA, estado: 'en_juego', match: match() }))).toBeNull()
    expect(campeonDeLaLlaveEnVivo(llave(semis, { a: ANA, b: CATA, estado: 'decidido', ganador: 'p3', decision: 'jugado', resultado: '2&1' }, 'p3')))
      .toEqual({ nombre: 'Cata Díaz', detalle: 'Ganó la Final 2&1 a A. Rojas' })
    expect(campeonDeLaLlaveEnVivo(llave(semis, { a: ANA, b: CATA, estado: 'decidido', ganador: 'p1', decision: 'walkover' }, 'p1'))!.detalle)
      .toBe('Ganó la Final por walkover')
  })
  it('llave antes de iniciar (la del ejemplo de crear torneo): sin empezar, sin resumen, abre en la primera ronda', () => {
    const l = llaveDeEjemplo()
    expect(llaveEmpezada(l)).toBe(false)
    expect(rondaInicial(l)).toBe(1)
    expect(resumenDeLaRonda(l.rondas[0])).toBeNull()
    expect(campeonDeLaLlaveEnVivo(l)).toBeNull()
    const filas = filasDeLaRonda(l, l.rondas[0])
    expect(filas[filas.length - 1].cruce.estado).toBe('bye')
    expect(filas.every((f) => f.centro.principal === 'vs' || f.centro.principal === 'bye')).toBe(true)
  })
  it('llave sin payload (sin armar): no empezada', () => {
    expect(llaveEmpezada(null)).toBe(false)
    expect(llaveEmpezada(llave([cruce({ estado: 'en_juego', match: match() }), OTRA_SEMI]))).toBe(true)
  })
})

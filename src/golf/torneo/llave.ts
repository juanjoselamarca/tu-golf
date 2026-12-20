/**
 * src/golf/torneo/llave.ts
 *
 * La llave de match play (eliminación directa individual): siembra, cruces, byes, avance y campeón. Puro: sin
 * Supabase ni React. Plan: `docs/superpowers/plans/2026-12-19-llaves-match-play.md` (§3, §4 y decisiones §9).
 *
 * Reglas:
 *  - Tamaño = la potencia de 2 que alcanza a los inscritos (5 → 8). Entre 2 y `JUGADORES_MAX_DE_LA_LLAVE`.
 *  - Siembra por índice (D2): el orden de `compararParaElCruce` (índice más bajo primero, sin índice al final). El
 *    ajuste manual del organizador llega como un orden ya dado: `armarLlave` recibe la lista sembrada.
 *  - Cuadro estándar (`ordenDeSiembra`): el 1 y el 2 solo pueden cruzarse en la final, los cuatro mejores en semis.
 *  - Byes a los mejores sembrados: el cruce de ronda 1 con bye nace decidido (`decision = 'bye'`) y su jugador ya
 *    aparece en la ronda 2. Con menos byes que cruces de ronda 1, ningún cruce queda sin jugadores: la ronda 2 nunca
 *    tiene un bye (5 jugadores: 4 contra 5 en ronda 1; 2 contra 3 ya armado en la ronda 2).
 *  - Cruce siguiente: (ronda + 1, posición / 2); par → lado A, impar → lado B.
 *  - Ganador de un match jugado: lo dice el motor (`calcularMatchPlay`) con la tarjeta cerrada, con el mismo estado
 *    (`estadoDelMatch`, el mismo de la copa). AS al último hoyo = 'empate': lo resuelve el comité (D1), nunca esta función.
 */

import type { MatchResult } from '@/golf/formats/match-play'
import { estadoDelMatch } from '@/golf/formats/copa-match-play'
import { compararParaElCruce, type JugadorParaArmar } from './armado-de-matches'

/** Tope de inscritos de una llave (D6): un cuadro de 64, seis rondas. */
export const JUGADORES_MAX_DE_LA_LLAVE = 64
/** Lo mínimo para una llave: una final. */
export const JUGADORES_MIN_DE_LA_LLAVE = 2

/**
 * Cómo se decidió un cruce. FUENTE ÚNICA (la columna `tournament_bracket_matches.decision` tendrá el mismo CHECK).
 * 'jugado' = el match en la cancha; 'bye' = no tuvo rival; 'walkover' / 'retiro' / 'desempate' = lo fija el comité.
 */
export const DECISIONES_DEL_CRUCE = ['jugado', 'bye', 'walkover', 'retiro', 'desempate'] as const
export type DecisionDelCruce = (typeof DECISIONES_DEL_CRUCE)[number]

export type LadoDelCruce = 'a' | 'b'

export interface JugadorDelCruce {
  jugadorId: string
  /** Siembra (1 = el mejor). */
  siembra: number
}

export interface CruceDeLaLlave {
  /** 1 = primera ronda; la última es la final. */
  ronda: number
  /** 0 = el primero de su ronda (arriba en el cuadro). */
  posicion: number
  /** null = por definir (sale del cruce anterior) o bye. */
  a: JugadorDelCruce | null
  b: JugadorDelCruce | null
  /** Id del jugador que avanza; null = sin decidir. */
  ganador: string | null
  /** null mientras no hay ganador. */
  decision: DecisionDelCruce | null
}

export interface Llave {
  /** Potencia de 2: lugares del cuadro. */
  tamano: number
  /** Cantidad de rondas (log2 del tamaño). */
  rondas: number
  /** Todos los cruces, ordenados por ronda y posición: `tamano − 1`. */
  cruces: CruceDeLaLlave[]
}

/** Lugares del cuadro para `jugadores` inscritos: la potencia de 2 que los alcanza (mínimo 2). */
export function tamanoDeLaLlave(jugadores: number): number {
  let tamano = 2
  while (tamano < jugadores) tamano *= 2
  return tamano
}

function esPotenciaDeDos(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0
}

/**
 * Las siembras en el orden del cuadro, de arriba abajo; cada par consecutivo es un cruce de ronda 1, con la mejor
 * siembra primero. 8 → [1, 8, 4, 5, 2, 7, 3, 6]. Cada siembra s de una ronda se cruza con (lugares + 1 − s).
 */
export function ordenDeSiembra(tamano: number): number[] {
  if (!esPotenciaDeDos(tamano)) throw new Error(`Tamaño de llave inválido: ${tamano}`)
  let orden = [1]
  for (let lugares = 2; lugares <= tamano; lugares *= 2) {
    orden = orden.flatMap((s) => [s, lugares + 1 - s])
  }
  return orden
}

/** La siembra por índice (D2): copia ordenada con `compararParaElCruce`, el mejor primero. */
export function sembrarPorIndice<T extends Pick<JugadorParaArmar, 'id' | 'nombre' | 'indice'>>(jugadores: readonly T[]): T[] {
  return [...jugadores].sort(compararParaElCruce)
}

/**
 * Por qué no se puede armar (ni iniciar) la llave con `jugadores` inscritos; null = se puede. Texto para el
 * organizador.
 */
export function motivoLlave(jugadores: number): string | null {
  if (jugadores < JUGADORES_MIN_DE_LA_LLAVE) return `La llave necesita al menos ${JUGADORES_MIN_DE_LA_LLAVE} jugadores.`
  if (jugadores > JUGADORES_MAX_DE_LA_LLAVE) {
    return `La llave admite hasta ${JUGADORES_MAX_DE_LA_LLAVE} jugadores; hay ${jugadores}.`
  }
  return null
}

/**
 * El cuadro completo a partir de los ids ya sembrados (el primero es la siembra 1). Los byes van a los mejores: su
 * cruce de ronda 1 nace decidido y el jugador queda puesto en la ronda 2. Lanza si la cantidad no es válida
 * (`motivoLlave`) o si un id se repite: quien llama revisa `motivoLlave` antes.
 */
export function armarLlave(sembrados: readonly string[]): Llave {
  const motivo = motivoLlave(sembrados.length)
  if (motivo) throw new Error(motivo)
  if (new Set(sembrados).size !== sembrados.length) throw new Error('Un jugador aparece dos veces en la siembra.')

  const tamano = tamanoDeLaLlave(sembrados.length)
  const rondas = Math.log2(tamano)
  const lugar = (siembra: number): JugadorDelCruce | null =>
    siembra <= sembrados.length ? { jugadorId: sembrados[siembra - 1], siembra } : null

  const cruces: CruceDeLaLlave[] = []
  for (let ronda = 1; ronda <= rondas; ronda++) {
    for (let posicion = 0; posicion < tamano / 2 ** ronda; posicion++) {
      cruces.push({ ronda, posicion, a: null, b: null, ganador: null, decision: null })
    }
  }
  const cruce = (ronda: number, posicion: number) => cruces.find((c) => c.ronda === ronda && c.posicion === posicion)!

  const orden = ordenDeSiembra(tamano)
  for (let posicion = 0; posicion < tamano / 2; posicion++) {
    const c = cruce(1, posicion)
    c.a = lugar(orden[2 * posicion])
    c.b = lugar(orden[2 * posicion + 1])
    const solo = c.a && !c.b ? c.a : !c.a && c.b ? c.b : null
    if (!solo) continue
    c.ganador = solo.jugadorId
    c.decision = 'bye'
    const siguiente = siguienteCruce(c, rondas)
    if (siguiente) cruce(siguiente.ronda, siguiente.posicion)[siguiente.lado] = { ...solo }
  }
  return { tamano, rondas, cruces }
}

/** Adónde pasa el ganador de un cruce: (ronda + 1, posición / 2), lado por paridad. null = es la final. */
export function siguienteCruce(
  cruce: Pick<CruceDeLaLlave, 'ronda' | 'posicion'>,
  rondas: number,
): { ronda: number; posicion: number; lado: LadoDelCruce } | null {
  if (cruce.ronda >= rondas) return null
  return { ronda: cruce.ronda + 1, posicion: Math.floor(cruce.posicion / 2), lado: cruce.posicion % 2 === 0 ? 'a' : 'b' }
}

/** Nombre de una ronda contando desde la final: Final, Semifinal, Cuartos, Octavos; antes, «Ronda N». FUENTE ÚNICA. */
export function nombreDeLaRonda(ronda: number, rondas: number): string {
  const desdeLaFinal = rondas - ronda
  if (desdeLaFinal === 0) return 'Final'
  if (desdeLaFinal === 1) return 'Semifinal'
  if (desdeLaFinal === 2) return 'Cuartos'
  if (desdeLaFinal === 3) return 'Octavos'
  return `Ronda ${ronda}`
}

/**
 * Resultado de un match jugado para la llave. 'sin_terminar' = la tarjeta se cerró con el match abierto (nadie
 * concedió): lo adjudica el comité. null = en juego, sin empezar o con la tarjeta abierta.
 */
export type ResultadoDelMatchJugado = { estado: 'ganado'; ganador: string } | { estado: 'empate' } | { estado: 'sin_terminar' } | null

/**
 * Quién ganó un match jugado. `jugadores` son los ids EN EL ORDEN DE LA TARJETA: `a` = primera fila del
 * `MatchResult`, que no tiene por qué ser el lado A del cruce (la copa traduce igual, `playerDe` en copa.ts).
 * - 'ganado' solo si el motor lo da por terminado (4&3, 1 UP) y la tarjeta está cerrada.
 * - 'empate' si terminó AS con la tarjeta cerrada: lo decide el comité (D1), nunca esta función.
 * - 'sin_terminar' si la tarjeta se cerró con el match abierto (1 UP al 16 sin concesión): el panel pide que el
 *   comité adjudique. Nunca se queda en null para siempre.
 * - null con la tarjeta abierta (un golpe mal tipeado todavía puede cambiarlo), en juego o sin empezar.
 * Lee `estadoDelMatch`: 'cerrado' es el único estado que decide.
 */
export function ganadorDelMatchJugado(
  resultado: MatchResult | null,
  tarjetaCerrada: boolean,
  jugadores: { a: string; b: string },
): ResultadoDelMatchJugado {
  const { estado, arriba } = estadoDelMatch(resultado, tarjetaCerrada)
  if (estado === 'sin_terminar') return { estado: 'sin_terminar' }
  if (estado !== 'cerrado' || arriba == null) return null
  return arriba === 'empate' ? { estado: 'empate' } : { estado: 'ganado', ganador: jugadores[arriba] }
}

/** El campeón: el ganador de la final (el cruce de la última ronda); null mientras no se decide. */
export function campeonDeLaLlave(llave: Pick<Llave, 'rondas' | 'cruces'>): string | null {
  const final = llave.cruces.find((c) => c.ronda === llave.rondas && c.posicion === 0)
  return final?.ganador ?? null
}

/** Un cruce a jugarse: los dos lados puestos y sin ganador (ni bye, ni decidido por el comité). */
export function cruceListoParaJugar(cruce: Pick<CruceDeLaLlave, 'a' | 'b' | 'ganador'>): boolean {
  return cruce.a != null && cruce.b != null && cruce.ganador == null
}

/** Un cruce tal como viene de la base (`tournament_bracket_matches`), con los nombres de la capa de datos. */
export interface FilaDelCruce {
  ronda: number
  posicion: number
  a: string | null
  b: string | null
  siembraA: number | null
  siembraB: number | null
  ganador: string | null
  decision: string | null
}

/**
 * Reconstruye la llave SOLO desde sus filas: el cuadro de N lugares tiene N − 1 cruces, así que el tamaño es
 * `filas.length + 1` (potencia de 2, hasta `JUGADORES_MAX_DE_LA_LLAVE`). No depende de los inscritos de hoy: un
 * retiro a mitad de la llave no la rompe. Valida lo mismo que el esquema y el cuadro: un cruce por (ronda, posición)
 * dentro del cuadro (con el tamaño, ninguno falta), jugador con su siembra entre 1 y el tamaño, ganador ∈ {a, b} y
 * ganador y decisión nulos a la vez, nadie contra sí mismo y bye solo en ronda 1 con un lado vacío. Lanza si la base está inconsistente: una llave rota no se muestra ni se avanza
 * en silencio.
 */
export function llaveDesdeFilas(filas: readonly FilaDelCruce[]): Llave {
  const tamano = filas.length + 1
  if (!esPotenciaDeDos(tamano) || tamano > JUGADORES_MAX_DE_LA_LLAVE) {
    throw new Error(`Llave inconsistente: ${filas.length} cruces no forman un cuadro de hasta ${JUGADORES_MAX_DE_LA_LLAVE}.`)
  }
  const rondas = Math.log2(tamano)
  const enCuadro = (f: FilaDelCruce) =>
    Number.isInteger(f.ronda) && Number.isInteger(f.posicion) && f.ronda >= 1 && f.ronda <= rondas && f.posicion >= 0 && f.posicion < tamano / 2 ** f.ronda
  const lado = (id: string | null, siembra: number | null, donde: string): JugadorDelCruce | null => {
    if (id == null) return null
    if (siembra == null || !Number.isInteger(siembra) || siembra < 1 || siembra > tamano) {
      throw new Error(`Llave inconsistente: siembra inválida en ${donde}.`)
    }
    return { jugadorId: id, siembra }
  }

  const porLugar = new Map<string, CruceDeLaLlave>()
  for (const f of filas) {
    const donde = `ronda ${f.ronda}, posición ${f.posicion}`
    if (!enCuadro(f)) throw new Error(`Llave inconsistente: ${donde} está fuera del cuadro de ${tamano}.`)
    const clave = `${f.ronda}:${f.posicion}`
    if (porLugar.has(clave)) throw new Error(`Llave inconsistente: ${donde} está repetido.`)
    if ((f.ganador == null) !== (f.decision == null)) throw new Error(`Llave inconsistente: ganador y decisión no van juntos en ${donde}.`)
    if (f.decision != null && !(DECISIONES_DEL_CRUCE as readonly string[]).includes(f.decision)) {
      throw new Error(`Llave inconsistente: decisión desconocida en ${donde}.`)
    }
    if (f.a != null && f.a === f.b) throw new Error(`Llave inconsistente: un jugador contra sí mismo en ${donde}.`)
    if (f.decision === 'bye' && !(f.ronda === 1 && (f.a == null) !== (f.b == null))) {
      throw new Error(`Llave inconsistente: bye fuera de un cruce de ronda 1 con un solo jugador en ${donde}.`)
    }
    if (f.ganador != null && f.ganador !== f.a && f.ganador !== f.b) throw new Error(`Llave inconsistente: el ganador no juega ${donde}.`)
    porLugar.set(clave, {
      ronda: f.ronda,
      posicion: f.posicion,
      a: lado(f.a, f.siembraA, donde),
      b: lado(f.b, f.siembraB, donde),
      ganador: f.ganador,
      decision: f.decision as DecisionDelCruce | null,
    })
  }
  const cruces = [...porLugar.values()].sort((x, y) => x.ronda - y.ronda || x.posicion - y.posicion)
  return { tamano, rondas, cruces }
}

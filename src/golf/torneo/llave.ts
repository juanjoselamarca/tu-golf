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
 * 'jugado' = el match en la cancha; 'bye' = no tuvo rival; 'walkover' / 'retiro' / 'desempate' / 'comite' = lo fija el
 * comité. 'comite': el match no terminó, sin AS al último hoyo y sin nadie retirado (D1: el ganador lo asigna el
 * organizador); nunca se dice 'retiro' de un match en que nadie se retiró.
 */
export const DECISIONES_DEL_CRUCE = ['jugado', 'bye', 'walkover', 'retiro', 'desempate', 'comite'] as const
export type DecisionDelCruce = (typeof DECISIONES_DEL_CRUCE)[number]

/** Las que no salen solas del cuadro ni de la tarjeta: las adjudica el comité a mano (ni 'jugado' ni 'bye'). */
export type DecisionDelComite = Exclude<DecisionDelCruce, 'jugado' | 'bye'>
const esDelComite = (d: DecisionDelCruce): d is DecisionDelComite => d !== 'jugado' && d !== 'bye'
export const DECISIONES_DEL_COMITE = DECISIONES_DEL_CRUCE.filter(esDelComite) as unknown as readonly [DecisionDelComite, ...DecisionDelComite[]]

/**
 * Las decisiones atadas a la tarjeta del cruce: 'jugado' (lo dio el motor) y 'desempate' (D1: el comité decide un AS
 * que el motor leyó de la tarjeta). Corregir esa tarjeta puede cambiarlas: reabrirla las deshace y la auditoría las
 * rehace con lo que da ahora. Walkover y retiro no: la adjudicación manda sobre los golpes. 'comite' tampoco: su hecho
 * es que la tarjeta cerró sin terminar y el organizador eligió quién pasa; mientras siga en pie, la tarjeta no se
 * reabre (`decisionTrabaReabrirLaTarjeta`).
 */
export function decisionAtadaALaTarjeta(decision: string | null | undefined): boolean {
  return decision === 'jugado' || decision === 'desempate'
}

/**
 * Las decisiones que traban «Reabrir tarjeta» mientras sigan en pie: 'comite' (el organizador eligió quién pasa porque
 * la tarjeta cerró sin terminar). Reabrirla y seguir jugando dejaría a la llave contradiciendo a la tarjeta: primero
 * se deshace la decisión. Si la reabren por fuera (el admin), la auditoría avisa al equipo técnico (Sentry).
 */
export function decisionTrabaReabrirLaTarjeta(decision: string | null | undefined): boolean {
  return decision === 'comite'
}

/**
 * Las decisiones que dependen de lo que da la tarjeta cerrada del cruce: las atadas ('jugado', 'desempate') y
 * 'comite' (exige que cerrara sin terminar). El servidor las guarda bajo candado con la huella de la tarjeta
 * (`adjudicar_con_la_tarjeta`) y, cuando esa tarjeta vuelve a cerrarse, la reconciliación las relee.
 */
export function decisionSobreLaTarjeta(decision: string | null | undefined): boolean {
  return decisionAtadaALaTarjeta(decision) || decision === 'comite'
}

/** Decisiones que adjudica un retiro (WD/DQ): sola (`adjudicar_por_retiro`, sin quién decidió) o el comité. */
export function decisionPorRetiro(decision: string | null | undefined): boolean {
  return decision === 'walkover' || decision === 'retiro'
}

/** Lo que define con qué decisión adjudica el comité un cruce sin ganador. */
export interface CruceParaElComite {
  /** La tarjeta cerró con el match AS al último hoyo (lo que da la tarjeta: `alCerrar` 'empate'). */
  empateAlUltimoHoyo: boolean
  /** Alguno de los dos está fuera (WD o DQ). */
  conRetirado: boolean
  /** Nadie jugó un hoyo del match (sin empezar o sin hoyos jugados). */
  sinJuego: boolean
}

/**
 * Con qué decisión adjudica el comité un cruce. FUENTE ÚNICA (el panel la manda, el servidor la exige con
 * `decisionCalzaConElCruce`): AS al último hoyo → 'desempate' (D1, aunque haya un retirado: lo da la tarjeta). Con
 * un jugador fuera: 'walkover' si no se jugó ningún hoyo, 'retiro' si sí. Sin nadie fuera (el match no terminó)
 * → 'comite': nadie se retiró.
 */
export function decisionDelComite(c: CruceParaElComite): DecisionDelComite {
  if (c.empateAlUltimoHoyo) return 'desempate'
  if (!c.conRetirado) return 'comite'
  return c.sinJuego ? 'walkover' : 'retiro'
}

/** Lo que el servidor leyó del cruce antes de guardar la decisión del comité. */
export interface CruceVistoPorElServidor {
  /** Alguno de los dos está fuera (WD o DQ). */
  conRetirado: boolean
  /**
   * Lo que da la tarjeta cerrada (`ganadorDelMatchJugado`). Solo se lee para las decisiones sobre la tarjeta
   * (`decisionSobreLaTarjeta`); walkover y retiro no la miran (se adjudican con la tarjeta abierta o sin ella).
   */
  tarjeta?: ResultadoDelMatchJugado
}

/**
 * ¿La decisión que pide el comité dice la verdad sobre el cruce? FUENTE ÚNICA de lo que el servidor exige (el panel
 * la elige con `decisionDelComite`; el panel pudo quedar viejo):
 *  - 'desempate': la tarjeta cerrada da AS al último hoyo (D1, aunque haya un retirado).
 *  - 'comite': nadie fuera y la tarjeta cerró sin terminar. Si la tarjeta da un ganador se confirma; si da AS, es
 *    desempate; abierta o sin tarjeta, todavía no hay nada que decidir.
 *  - 'walkover' y 'retiro': alguien fuera (nunca se guarda un retiro que no pasó).
 */
export function decisionCalzaConElCruce(decision: DecisionDelComite, cruce: CruceVistoPorElServidor): boolean {
  if (decision === 'desempate') return cruce.tarjeta?.estado === 'empate'
  if (decision === 'comite') return !cruce.conRetirado && cruce.tarjeta?.estado === 'sin_terminar'
  return cruce.conRetirado
}

/** Lo que mira `adjudicacionAutomaticaEnContra` de un cruce guardado (columnas de `tournament_bracket_matches`). */
export interface AdjudicacionDelCruce {
  decision: string | null
  decidido_por: string | null
  ganador_player_id: string | null
}

/**
 * ¿`jugadorId` perdió este cruce por la adjudicación AUTOMÁTICA de su retiro? Walkover o retiro que dio
 * `adjudicar_por_retiro` (sin `decidido_por`: el comité no decidió) y lo ganó otro. Es la MISMA regla que la función SQL
 * `adjudicacion_automatica_en_contra` (migración 20261221150000, la usan `deshacer_adjudicacion_por_retiro` y
 * `deshacer_retiro`): si cambia una, cambia la otra. Aquí solo filtra qué cruces pedirle a la base; la base la repite
 * bajo candado y es la que manda.
 */
export function adjudicacionAutomaticaEnContra(cruce: AdjudicacionDelCruce, jugadorId: string): boolean {
  return decisionPorRetiro(cruce.decision) && cruce.decidido_por == null
    && cruce.ganador_player_id != null && cruce.ganador_player_id !== jugadorId
}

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
 * Nombre del grupo (la tarjeta) de un cruce después de la ronda 1: «Final», o la ronda con su número en el cuadro
 * («Semifinal 2», «Cuartos 1»). Los de ronda 1 los nombra el armado («Match N»).
 */
export function nombreDelGrupoDelCruce(cruce: Pick<CruceDeLaLlave, 'ronda' | 'posicion'>, rondas: number): string {
  const nombre = nombreDeLaRonda(cruce.ronda, rondas)
  return cruce.ronda >= rondas ? nombre : `${nombre} ${cruce.posicion + 1}`
}

/**
 * Orden del grupo de un cruce en el panel: el lugar del cruce en el cuadro leído por rondas (todos los de ronda 1,
 * después los de ronda 2…). Los de ronda 1 usan 0..n−1 (el armado), así que los siguientes quedan después.
 */
export function ordenDelGrupoDelCruce(cruce: Pick<CruceDeLaLlave, 'ronda' | 'posicion'>, tamano: number): number {
  return tamano - tamano / 2 ** (cruce.ronda - 1) + cruce.posicion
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

/**
 * Qué le hizo a la llave el retiro (WD/DQ) de `jugadorId`, leído DESPUÉS de la reconciliación que lo adjudica
 * (`adjudicar_por_retiro`). Mira su último cruce (la ronda más alta en que está):
 *  - lo ganó otro por walkover o retiro → 'adjudicado' (el rival pasa);
 *  - sin ganador y sin rival todavía (pasó con bye o espera al ganador del cruce anterior) → 'espera_rival': su rival
 *    pasa cuando exista (el WD de quien espera rival no se adjudica antes, plan PR 4);
 *  - sin ganador y con rival → 'al_comite' (los dos fuera: cruce desierto, o la reconciliación no pudo adjudicar).
 * null si el retiro no cambia la llave: no está en ella, ya estaba eliminado, o es el campeón.
 */
export type EfectoDelRetiroEnLaLlave =
  | { efecto: 'adjudicado'; rival: string; decision: 'walkover' | 'retiro' }
  | { efecto: 'espera_rival' }
  | { efecto: 'al_comite' }

export function efectoDelRetiroEnLaLlave(
  cruces: ReadonlyArray<{ ronda: number; a: string | null; b: string | null; ganador: string | null; decision: string | null }>,
  jugadorId: string,
): EfectoDelRetiroEnLaLlave | null {
  const suyos = cruces.filter((c) => c.a === jugadorId || c.b === jugadorId)
  if (suyos.length === 0) return null
  const ultimo = suyos.reduce((x, y) => (y.ronda > x.ronda ? y : x))
  if (ultimo.ganador != null) {
    if (ultimo.ganador === jugadorId || !decisionPorRetiro(ultimo.decision)) return null
    return { efecto: 'adjudicado', rival: ultimo.ganador, decision: ultimo.decision as 'walkover' | 'retiro' }
  }
  const rival = ultimo.a === jugadorId ? ultimo.b : ultimo.a
  return rival == null ? { efecto: 'espera_rival' } : { efecto: 'al_comite' }
}

/** Un cruce a jugarse: los dos lados puestos y sin ganador (ni bye, ni decidido por el comité). Sirve para el cruce de la llave y para su fila (`FilaDelCruce`). */
export function cruceListoParaJugar(cruce: { a: JugadorDelCruce | string | null; b: JugadorDelCruce | string | null; ganador: string | null }): boolean {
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

/** Las filas de una llave (el inverso de `llaveDesdeFilas`): lo que se inserta en `tournament_bracket_matches`. */
export function filasDeLaLlave(llave: Pick<Llave, 'cruces'>): FilaDelCruce[] {
  return llave.cruces.map((c) => ({
    ronda: c.ronda,
    posicion: c.posicion,
    a: c.a?.jugadorId ?? null,
    b: c.b?.jugadorId ?? null,
    siembraA: c.a?.siembra ?? null,
    siembraB: c.b?.siembra ?? null,
    ganador: c.ganador,
    decision: c.decision,
  }))
}

/**
 * Por qué no sirve un orden manual de siembra (D2) para los `aprobados` (sus ids); null = sirve. Tiene que traer a
 * cada aprobado exactamente una vez: un id repetido, uno ajeno al torneo (o sin aprobar) o un aprobado que falta se
 * rechazan. El orden es la siembra: el primero es la 1.
 */
export function motivoDelOrdenManual(aprobados: readonly string[], orden: readonly string[]): string | null {
  if (new Set(orden).size !== orden.length) return 'El orden de la llave repite a un jugador.'
  const delTorneo = new Set(aprobados)
  if (orden.some((id) => !delTorneo.has(id))) return 'El orden de la llave trae a alguien que no es un jugador aprobado del torneo.'
  const faltan = aprobados.length - orden.length
  if (faltan > 0) return `Al orden de la llave le ${faltan === 1 ? 'falta 1 jugador aprobado' : `faltan ${faltan} jugadores aprobados`}.`
  return null
}

/** La siembra que reconstruye una llave: los ids de ronda 1 en el orden de su siembra; null si no es 1..N sin huecos. */
function sembradosDeLaLlave(llave: Llave): string[] | null {
  const porSiembra = new Map<number, string>()
  for (const c of llave.cruces) {
    if (c.ronda !== 1) continue
    for (const j of [c.a, c.b]) {
      if (!j) continue
      if (porSiembra.has(j.siembra)) return null
      porSiembra.set(j.siembra, j.jugadorId)
    }
  }
  const sembrados: string[] = []
  for (let s = 1; s <= porSiembra.size; s++) {
    const id = porSiembra.get(s)
    if (id == null) return null
    sembrados.push(id)
  }
  return sembrados
}

const CAMPOS_DE_LA_FILA = ['ronda', 'posicion', 'a', 'b', 'siembraA', 'siembraB', 'ganador', 'decision'] as const

/** Las dos listas de filas son iguales campo a campo (las dos vienen ordenadas por ronda y posición). */
function mismasFilas(x: readonly FilaDelCruce[], y: readonly FilaDelCruce[]): boolean {
  return x.length === y.length && x.every((f, i) => CAMPOS_DE_LA_FILA.every((k) => f[k] === y[i][k]))
}

/** Un cruce de la llave como lo lee el inicio: su fila y el grupo (la tarjeta) que lo juega. */
export interface CruceConGrupo extends FilaDelCruce {
  groupId: string | null
}

/** Un grupo del torneo como lo lee el inicio: sus integrantes aprobados. */
export interface GrupoDeLaLlave {
  id: string
  nombre: string
  jugadores: readonly string[]
}

export const MOTIVO_LLAVE_SIN_ARMAR = 'Falta armar la llave.'
export const MOTIVO_LLAVE_INCONSISTENTE = 'La llave quedó inconsistente. Vuelve a armarla.'

/**
 * Por qué un torneo de llave no puede iniciar; null = puede. Antes de iniciar, la llave tiene que ser exactamente la
 * que arma su siembra (`armarLlave`: sin resultados que no sean byes, nada fuera de lugar), con todos los aprobados y
 * solo ellos, y cada match de ronda 1 con su grupo y en él exactamente sus dos jugadores. Ningún otro grupo tiene
 * jugadores: quien tiene bye no sale en la ronda 1. `aprobados` con su nombre; `grupos` solo con aprobados.
 */
export function motivoDeLaLlaveParaIniciar(
  cruces: readonly CruceConGrupo[],
  aprobados: ReadonlyArray<{ id: string; nombre: string }>,
  grupos: readonly GrupoDeLaLlave[],
): string | null {
  const motivo = motivoLlave(aprobados.length)
  if (motivo) return motivo
  if (cruces.length === 0) return MOTIVO_LLAVE_SIN_ARMAR

  let llave: Llave
  try {
    llave = llaveDesdeFilas(cruces)
  } catch {
    return MOTIVO_LLAVE_INCONSISTENTE
  }
  const sembrados = sembradosDeLaLlave(llave)
  if (!sembrados || motivoLlave(sembrados.length) || !mismasFilas(filasDeLaLlave(armarLlave(sembrados)), filasDeLaLlave(llave))) {
    return MOTIVO_LLAVE_INCONSISTENTE
  }

  const enLaLlave = new Set(sembrados)
  const fuera = aprobados.filter((p) => !enLaLlave.has(p.id))
  if (fuera.length > 0) {
    return `${fuera.length === 1 ? `${fuera[0].nombre} no está` : `${fuera.map((p) => p.nombre).join(', ')} no están`} en la llave. Vuelve a armarla.`
  }
  if (sembrados.length !== aprobados.length) return 'Hay jugadores en la llave que ya no están aprobados. Vuelve a armarla.'

  const porId = new Map(grupos.map((g) => [g.id, g]))
  const deLaLlave = new Set<string>()
  for (const c of cruces) {
    if (c.ronda !== 1 || c.a == null || c.b == null) continue
    const g = c.groupId ? porId.get(c.groupId) : undefined
    const exactos = g != null && g.jugadores.length === 2 && g.jugadores.includes(c.a) && g.jugadores.includes(c.b)
    if (!exactos) {
      const nombre = (id: string) => aprobados.find((p) => p.id === id)?.nombre ?? 'Jugador'
      return `El match de ${nombre(c.a)} y ${nombre(c.b)} no tiene su grupo con los dos. Vuelve a armar la llave.`
    }
    deLaLlave.add(g.id)
  }
  const sobra = grupos.find((g) => g.jugadores.length > 0 && !deLaLlave.has(g.id))
  if (sobra) return `"${sobra.nombre}" no es un match de la llave. Vuelve a armar la llave.`
  return null
}

/** Los que pasan la ronda 1 por bye (no salen a jugar en ella): sus ids. */
export function jugadoresConBye(cruces: readonly FilaDelCruce[]): Set<string> {
  const conBye = new Set<string>()
  for (const c of cruces) if (c.ronda === 1 && c.decision === 'bye' && c.ganador) conBye.add(c.ganador)
  return conBye
}

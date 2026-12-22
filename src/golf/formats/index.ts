/**
 * Registry de formatos de juego.
 * Cada formato implementa GolfFormat para que el resto de la app
 * no necesite saber los detalles de cada modalidad.
 *
 * Para agregar un nuevo formato (ej: match-play):
 * 1. Crear match-play.ts con la lógica específica
 * 2. Registrar en FORMATS
 * 3. Toda la app lo soporta automáticamente
 */

import type { FormatCategory } from '../core/rules'
import { calcularResumenRonda, scorePrimario, ordenarJugadores } from '../core/scoring'
import { captureError } from '@/lib/error-tracking'
import { alcanzaMinimoDeHoyosJugados, esScoreDe9Disperso, esTarjetaAMedias, hoyosNoJugadosEstimados, MIN_HOYOS_JUGADOS_SCORE_9 } from '../core/ajuste-whs'
import { hoyosConGolpes } from '../core/hoyos-jugados'
import { isIndexEligible, isImpossibleScore } from '../core/index-window'

// ─── Re-exports de cada formato ───

export { calcularMatchPlay, calcularNassau, calcularDiferenciaHandicap, displayDesdeJugador, colorResultadoHoyo, labelResultadoHoyo, CONCEDE, scoresParaMatch, hoyosNoJugadosDelMatch, hoyosSinTerminarDelMatch, resultadoDesdePerspectiva } from './match-play'
export type { MatchResult, MatchHoleDetail, MatchPlayConfig, MatchPlayNames, HoleResult, NassauResult } from './match-play'

// Copa por equipos (Ryder): suma matches de match play; no es un formato del registry.
export { calcularCopaMatchPlay, estadoDelMatch, puntosDeMatchDeCopa } from './copa-match-play'
export type { MatchDeCopa, MarcadorDeCopa, LadoDeCopa, EstadoMatchDeCopa, EstadoDelMatch, PuntosDeMatchDeCopa } from './copa-match-play'

export { calcularBestBall, scorePrimarioBestBall, ordenarEquiposBestBall } from './best-ball'
export type { BestBallTeam, BestBallPlayer, BestBallTeamResult, BestBallHoleDetail } from './best-ball'

export { calcularScramble, scorePrimarioScramble, ordenarEquiposScramble } from './scramble'
export type { ScrambleTeam, ScrambleTeamResult, ScrambleHoleDetail } from './scramble'

export { calcularFoursome, teePlayerEnHoyo, scorePrimarioFoursome, ordenarEquiposFoursome } from './foursome'
export type { FoursomeTeam, FoursomeTeamResult, FoursomeHoleDetail } from './foursome'
export { totalesBolaCompartida, hoyosDeBolaCompartida, hoyosDelMotor } from './bola-compartida'
export type { TotalesBolaCompartida, HoyoDelMotor } from './bola-compartida'

// ─── GolfFormat interface ───

export interface GolfFormat {
  name: string
  description: string
  category: FormatCategory
  calcularResumen: typeof calcularResumenRonda
  scorePrimario: typeof scorePrimario
  ordenar: typeof ordenarJugadores
}

const strokePlay: GolfFormat = {
  name: 'Stroke Play',
  description: 'Gana el jugador con menos golpes totales',
  category: 'individual',
  calcularResumen: calcularResumenRonda,
  scorePrimario,
  ordenar: ordenarJugadores,
}

const stableford: GolfFormat = {
  name: 'Stableford',
  description: 'Gana el jugador con más puntos Stableford',
  category: 'individual',
  calcularResumen: calcularResumenRonda,
  scorePrimario,
  ordenar: ordenarJugadores,
}

/**
 * Match Play, Best Ball, Scramble y Foursome usan motores separados
 * porque su lógica es fundamentalmente distinta (hoyo a hoyo, equipos, etc.).
 * Se registran aquí para que getFormat() no falle, pero la lógica real
 * está en sus archivos respectivos.
 */
const matchPlay: GolfFormat = {
  name: 'Match Play',
  description: 'Gana quien gane más hoyos',
  category: 'head_to_head',
  calcularResumen: calcularResumenRonda,
  scorePrimario,
  ordenar: ordenarJugadores,
}

const bestBall: GolfFormat = {
  name: 'Best Ball',
  description: 'Equipo: cuenta el mejor score individual por hoyo',
  category: 'team',
  calcularResumen: calcularResumenRonda,
  scorePrimario,
  ordenar: ordenarJugadores,
}

const scramble: GolfFormat = {
  name: 'Scramble',
  description: 'Equipo: todos tiran, eligen el mejor y juegan desde ahí',
  category: 'team',
  calcularResumen: calcularResumenRonda,
  scorePrimario,
  ordenar: ordenarJugadores,
}

const foursome: GolfFormat = {
  name: 'Foursome',
  description: 'Equipo de 2: tiros alternados, una bola',
  category: 'team',
  calcularResumen: calcularResumenRonda,
  scorePrimario,
  ordenar: ordenarJugadores,
}

export const FORMATS: Record<string, GolfFormat> = {
  stroke_play: strokePlay,
  stableford,
  match_play: matchPlay,
  best_ball: bestBall,
  scramble,
  foursome,
}

/** Claves canónicas reconocidas por el motor. */
export const KNOWN_FORMAT_KEYS = Object.keys(FORMATS) as ReadonlyArray<string>

/**
 * Claves de formatos POR EQUIPO (category 'team'): best_ball, scramble, foursome.
 * Derivado del registry — fuente única. Reemplaza los `['best_ball','scramble','foursome']`
 * que estaban duplicados por toda la app.
 */
export const TEAM_FORMAT_KEYS = KNOWN_FORMAT_KEYS.filter(k => FORMATS[k].category === 'team')

/**
 * ¿El hándicap se descuenta del TOTAL de la vuelta y no hoyo a hoyo? Stroke play neto y bola compartida neta
 * (scramble, foursome): neto = gross − hándicap, y los golpes por hoyo no deciden nada. Ahí la pantalla no marca
 * golpes por hoyo (punto dorado, «GOLPES»): Juanjo, 26-nov, en el scramble neto los puntos de la fila de hoyos eran
 * un error de lógica, y con dos equipos de distinto hándicap ni siquiera se sabía de quién eran. Stableford, match
 * play, best ball y skins se juegan hoyo a hoyo: ahí sí se marcan. Sin formato = stroke play (default de la ronda).
 */
export function netoSeAplicaAlTotal(formato: string | null | undefined, modo: string | null | undefined): boolean {
  if (modo !== 'neto') return false
  const f = formato || 'stroke_play'
  return f === 'stroke_play' || isSharedBallFormat(f)
}

/** True si el formato es por equipos (best_ball / scramble / foursome). */
export function isTeamFormat(key: string | null | undefined): boolean {
  return !!key && FORMATS[key]?.category === 'team'
}

/**
 * Claves de formatos de BOLA COMPARTIDA: scramble y foursome (una sola bola por
 * equipo). NO incluye best_ball (cada jugador juega su propia bola). Distinto de
 * `TEAM_FORMAT_KEYS` — usado para el scoring compartido (un score por equipo/hoyo).
 */
export const SHARED_BALL_FORMAT_KEYS = ['scramble', 'foursome'] as const

export type SharedBallFormatKey = (typeof SHARED_BALL_FORMAT_KEYS)[number]

/**
 * True si el formato usa una sola bola compartida por equipo (scramble / foursome).
 * Type guard: tras el `if` el formato ya sirve para el motor de bola compartida
 * (`totalesBolaCompartida`) sin repetir el literal en cada call-site.
 */
export function isSharedBallFormat(key: string | null | undefined): key is SharedBallFormatKey {
  return key === 'scramble' || key === 'foursome'
}

/**
 * True si el formato es hoyo a hoyo (match play): el resultado no se mide contra
 * el par y la tarjeta trae hoyos concedidos. Fuente canónica del literal
 * `=== 'match_play'` (repetido inline; se migra cada call-site al tocar su flujo).
 */
export function isMatchPlayFormat(key: string | null | undefined): boolean {
  return !!key && FORMATS[key]?.category === 'head_to_head'
}

/**
 * True si el torneo se juega y se muestra como COPA (Ryder del LB Open, LB-4): match play por grupos, donde cada
 * grupo juega en una tarjeta de ronda libre (un match), con el neto a la vista de este visor (un match neto visto
 * sin neto no tiene ganador que mostrar). Fuente única del en vivo (`/live`, `/en-vivo`) y de la ficha del torneo
 * cerrado (`/torneo/[slug]`): copa en vez del podio individual.
 */
export function seJuegaComoCopa(args: {
  formato: string | null | undefined
  /** El torneo juega con tarjetas de grupo de ronda libre (`juegaConTarjetasDeGrupo`). */
  caminoRondaLibre: boolean
  /** Este visor ve el neto (`!vistaPublica(...).sinNeto`). */
  netoVisible: boolean
}): boolean {
  return args.caminoRondaLibre && args.netoVisible && isMatchPlayFormat(args.formato)
}

/**
 * La copa de un torneo por grupos que todavía no empieza: ningún grupo tiene tarjeta (las arma «Iniciar torneo»), así
 * que `seJuegaComoCopa` aún no aplica, pero la portada y el en vivo ya muestran el 0 a 0 y lo que hay en juego.
 */
export function copaPorIniciar(args: {
  formato: string | null | undefined
  /** El torneo no empezó (`torneoSinEmpezar`). */
  sinEmpezar: boolean
  /** El torneo juega con tarjetas de grupo (`juegaConTarjetasDeGrupo`): si ya las tiene, es `seJuegaComoCopa`. */
  caminoRondaLibre: boolean
  /** Cuántos grupos (matches) armó el organizador. */
  grupos: number
}): boolean {
  return args.sinEmpezar && !args.caminoRondaLibre && args.grupos > 0 && isMatchPlayFormat(args.formato)
}

/**
 * True si el formato puntúa por puntos Stableford (neto por hoyo → puntos).
 *
 * Fuente canónica del predicado "¿es stableford?" (tracking 30-jul-2026): estaba
 * reescrito inline en ~10 archivos productivos. Se migra cada call-site al tocar
 * su flujo — primero el scorer del organizador y su Resumen.
 */
export function isStablefordFormat(key: string | null | undefined): boolean {
  return key === 'stableford'
}

/**
 * FUENTE ÚNICA de "¿qué formato juega este torneo?".
 *
 * `tournaments` guarda el formato en DOS columnas: `formato_juego` (la canónica
 * nueva) y `format` (la legacy). Cuando discrepan, gana `formato_juego`; `format`
 * queda de respaldo para las filas viejas que sólo lo tienen a él.
 *
 * Por qué existe: el scorer del organizador decidía si escribir puntos
 * stableford mirando `format`, mientras su propio tab Resumen y toda la vista
 * pública rankeaban mirando `formato_juego`. En prod hay 4 torneos donde los dos
 * campos discrepan (3 con `format='stableford'` y `formato_juego='stroke_play'`),
 * así que la misma pantalla escribía puntos de un formato y ordenaba por otro.
 * Los 4 son de prueba y en borrador, con cero hoyos con puntos: unificar no
 * altera ningún dato persistido.
 */
export function resolveFormatoJuego(t: {
  formato_juego?: string | null
  format?: string | null
}): string {
  return t.formato_juego ?? t.format ?? 'stroke_play'
}

/**
 * FUENTE ÚNICA del formato REAL de un torneo: `resolveFormatoJuego` (qué columna manda) + solo claves que el motor
 * conoce (`KNOWN_FORMAT_KEYS`); una desconocida se juega como stroke play. La usan el en vivo (`armarTorneoEnVivo`,
 * qué tabla o copa se muestra) y el scorer (`fetchTorneoDeLaTarjeta`, si la tarjeta termina en la copa): los dos
 * deciden «copa» con el mismo formato, nunca uno con el valor crudo y otro normalizado.
 */
export function formatoRealDelTorneo(t: {
  formato_juego?: string | null
  format?: string | null
}): string {
  const f = resolveFormatoJuego(t)
  return KNOWN_FORMAT_KEYS.includes(f) ? f : 'stroke_play'
}

/**
 * Devuelve el GolfFormat para `key`. Si `key` no está registrada,
 * cae a stroke_play PERO registra el caso vía captureError para que
 * el equipo lo vea en `error_logs` (antes se tragaba en silencio).
 *
 * Para call sites donde una key desconocida debe ser un error duro
 * (creación de torneo, validador de config), usar `getFormatStrict`.
 */
export function getFormat(key: string): GolfFormat {
  const fmt = FORMATS[key]
  if (!fmt) {
    void captureError(
      new Error(`getFormat(): formato desconocido "${key}" — cayendo a stroke_play`),
      {
        context: 'golf.formats.getFormat',
        level: 'warning',
        meta: { key, knownFormats: KNOWN_FORMAT_KEYS },
      },
    )
    return strokePlay
  }
  return fmt
}

/**
 * Igual que getFormat() pero tira en vez de caer al fallback.
 * Usar en boundaries que NO deben aceptar formatos inválidos
 * (ej: persistencia de torneos, validación de config de wizard).
 */
export function getFormatStrict(key: string): GolfFormat {
  const fmt = FORMATS[key]
  if (!fmt) {
    throw new Error(
      `Formato desconocido: "${key}". Formatos válidos: ${KNOWN_FORMAT_KEYS.join(', ')}`,
    )
  }
  return fmt
}

// ─── Eligibilidad para índice de handicap ───────────────────────────────────
//
// Fuente ÚNICA del predicado "¿esta ronda cuenta para el cálculo del índice?"
// que se MUESTRA. Debe decir lo mismo que hace el cálculo real:
// `calcular_indice_golfers` toma las filas no excluidas con diferencial y slope/CR
// guardados (de ellas, las 20 más recientes y sus 8 mejores), así que ESO decide
// si es elegible (también en filas guardadas
// con reglas anteriores). Si no cuenta, la razón sale de las reglas de
// `diferencialDeTarjeta` (bola compartida, sin slope/CR, hoyos jugados, tarjeta
// de 9 o 18, mitad de la cancha). WHS 2024, Regla 2.1a: el match play y el four-ball (best ball) SON
// formatos aceptables para el índice; el scramble y el foursome (bola compartida)
// no, porque el score no es de un solo jugador.
//
// Consumidores: badge del historial (RoundCard).

export interface CuentaParaIndiceResult {
  cuenta: boolean
  razon: string
}

/**
 * Decides whether a round is eligible for the handicap index calculation.
 *
 * It counts if it is index eligible (`isIndexEligible`, the same filter as the RPC). If not, the
 * reason is the first rule that fails: format → impossible score → course data → holes.
 */
export function cuentaParaIndice(round: {
  formato_juego?: string | null
  excluded_from_handicap?: boolean
  slope_rating?: number | null
  course_rating?: number | null
  holes_played?: number | null
  total_gross?: number | null
  /** Diferencial guardado: el que promedia `calcular_indice_golfers` (ausente = sin diferencial). */
  diferencial?: number | null
  scores?: (number | null)[] | null
  /** `metadata.estimados`: los hoyos estimados por no jugarse no cuentan para el mínimo. */
  metadata?: { estimados?: ReadonlyArray<{ motivo: string }> | null; hoyos?: number[] | null } | null
}): CuentaParaIndiceResult {
  // 1. Exclusión manual del usuario (prioridad máxima: decisión explícita)
  if (round.excluded_from_handicap) {
    return { cuenta: false, razon: 'Excluida manualmente' }
  }
  if (isIndexEligible(round)) {
    return { cuenta: true, razon: 'Cuenta para tu índice' }
  }

  // 2. Formato: la bola compartida (scramble, foursome) no es el score de un jugador
  const fmt = round.formato_juego ?? 'stroke_play'
  if (isSharedBallFormat(fmt)) {
    const label = FORMATS[fmt]?.name ?? fmt
    return { cuenta: false, razon: `${label} no cuenta para índice` }
  }

  // 3. Impossible score: a data entry error, not an acceptable score (WHS 2.1)
  if (isImpossibleScore(round)) {
    return { cuenta: false, razon: 'Score imposible: menos de 3 golpes por hoyo' }
  }

  // 4. Datos de cancha necesarios para calcular diferencial
  if (!round.slope_rating || !round.course_rating) {
    return { cuenta: false, razon: 'Sin datos de cancha (slope/CR)' }
  }

  // 5. Mínimo 9 hoyos jugados (WHS acepta 9 y 18)
  const holesPlayed = round.holes_played
    ?? round.scores?.filter((s) => s != null).length
    ?? 0
  if (holesPlayed < MIN_HOYOS_JUGADOS_SCORE_9) {
    return { cuenta: false, razon: 'Menos de 9 hoyos' }
  }
  // WHS 2.2 (fuente única con `diferencialDeTarjeta`): hoyos JUGADOS, sin los estimados.
  if (!alcanzaMinimoDeHoyosJugados(holesPlayed, hoyosNoJugadosEstimados(round.metadata?.estimados))) {
    return { cuenta: false, razon: holesPlayed <= 9 ? 'Menos de 9 hoyos jugados' : 'Menos de 10 hoyos jugados' }
  }
  // Mismas reglas que `diferencialDeTarjeta`: WHS sólo acepta tarjetas de 9 o 18, y
  // un score de 9 es una mitad de la cancha (no nueve hoyos sueltos).
  if (esTarjetaAMedias(holesPlayed)) {
    return { cuenta: false, razon: 'Tarjeta de 10 a 17 hoyos: el índice pide 9 o 18' }
  }
  if (round.scores && esScoreDe9Disperso(holesPlayed, hoyosConGolpes(round.scores, round.metadata?.hoyos))) {
    return { cuenta: false, razon: 'Los 9 hoyos no son una vuelta de la cancha' }
  }

  return { cuenta: false, razon: 'Sin diferencial calculado' }
}

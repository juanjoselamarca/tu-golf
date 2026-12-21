// src/golf/tournament-rounds.ts
//
// FUENTE ÚNICA de "¿en qué cancha, con cuántos hoyos y qué día se juega la
// ronda N de este torneo?".
//
// Un torneo multi-ronda puede jugar cada ronda en una cancha distinta
// (decisión PM 25-sep-2026). Los datos viven en dos lugares por diseño, y
// esta función es la única que conoce la regla:
//
//   · Ronda 1 → `tournaments.course_id / hole_count / date_start`. Es lo que
//     leen las ~20 pantallas legacy y lo que edita el organizador en
//     `/organizador/[slug]/editar`. No se duplica en otra tabla para que no
//     haya dos copias que puedan discrepar.
//   · Rondas 2..N → una fila en `tournament_rounds`.
//
// Fallback EXPLÍCITO: si una ronda ≥ 2 no tiene fila (torneo creado antes de
// esta tabla), se juega en la cancha de la ronda 1 — que es lo que el motor
// asumía siempre hasta ahora. Se devuelve `source: 'tournament_fallback'`
// para que ningún caller lo confunda con configuración real.
//
// Sin I/O: pura y testeable. El fetch vive en `src/lib/data/tournaments/rounds.ts`.

import { inscritoAprobado } from './tournament-status'

/** Lo que `tournaments` sabe de la ronda 1. */
export interface TournamentRoundBase {
  course_id: string | null
  hole_count: number | null
  date_start: string | null
}

/** Una fila de `tournament_rounds` (rondas 2..N). */
export interface TournamentRoundRow {
  round_number: number
  course_id: string | null
  hole_count: number | null
  date: string | null
}

export type RoundConfigSource =
  /** Ronda 1: la configuración del torneo mismo. */
  | 'tournament'
  /** Ronda ≥ 2 con fila propia en `tournament_rounds`. */
  | 'tournament_rounds'
  /** Ronda ≥ 2 SIN fila: se hereda la cancha de la ronda 1 (torneos legacy). */
  | 'tournament_fallback'

export interface RoundPlayConfig {
  roundNumber: number
  courseId: string | null
  holeCount: number
  date: string | null
  source: RoundConfigSource
}

/** Hoyos por defecto cuando ni el torneo ni la ronda lo dicen. */
const HOLE_COUNT_FALLBACK = 18

/**
 * La cancha de la ronda 1 (la del torneo mismo). FUENTE ÚNICA de «¿contra qué cancha se valida y resuelve el tee de un
 * inscrito?»: la usan el gate de inicio (`leerParaIniciar`, `motivoSinTee`), el inicio que arma las tarjetas, el PATCH
 * de tee del panel, «Confirmar los N sugeridos», las altas con tee, el cambio de categoría y la colocación en juego.
 * `players.tee_id` es uno solo por inscrito: es un tee de esta cancha (o de su carta hermana de género, LB-24).
 */
export function canchaDeLosTeesDelTorneo(tournament: Pick<TournamentRoundBase, 'course_id'>): string | null {
  return tournament.course_id
}

export function resolveRoundPlayConfig(
  tournament: TournamentRoundBase,
  rows: readonly TournamentRoundRow[],
  roundNumber: number,
): RoundPlayConfig {
  const baseHoleCount = tournament.hole_count ?? HOLE_COUNT_FALLBACK

  if (roundNumber <= 1) {
    return {
      roundNumber: 1,
      courseId: canchaDeLosTeesDelTorneo(tournament),
      holeCount: baseHoleCount,
      date: tournament.date_start,
      source: 'tournament',
    }
  }

  const row = rows.find((r) => r.round_number === roundNumber)
  if (!row) {
    return {
      roundNumber,
      courseId: tournament.course_id,
      holeCount: baseHoleCount,
      date: null,
      source: 'tournament_fallback',
    }
  }

  return {
    roundNumber,
    // Una fila con `course_id` null es configuración real ("esta ronda no tiene
    // cancha"), no un hueco: no se cae a la ronda 1. El wizard exige cancha
    // en todas las rondas (`validateGolfRules`), así que en la práctica no pasa.
    courseId: row.course_id,
    holeCount: row.hole_count ?? baseHoleCount,
    date: row.date,
    source: 'tournament_rounds',
  }
}

/** Las N rondas del torneo, resueltas con la misma regla. */
export function resolveAllRoundPlayConfigs(
  tournament: TournamentRoundBase & { total_rounds: number | null },
  rows: readonly TournamentRoundRow[],
): RoundPlayConfig[] {
  const total = Math.max(1, tournament.total_rounds ?? 1)
  return Array.from({ length: total }, (_, i) => resolveRoundPlayConfig(tournament, rows, i + 1))
}

/** Lo mínimo de una tarjeta (`rounds`) para saber cuál está activa. */
export interface RoundRef {
  round_number?: number | null
  status?: string | null
}

/**
 * FUENTE ÚNICA de "esta tarjeta de torneo está cerrada": `rounds.status` en
 * 'closed' u 'official' (`'completed'` NO existe en prod). La usan el scorer
 * del organizador, el del jugador, `upsert_score`/`finalizeRound` y
 * `activeRoundOf`. Los filtros SQL usan `CLOSED_ROUND_STATUSES`.
 */
export const CLOSED_ROUND_STATUSES = ['closed', 'official'] as const

/** El mismo concepto para un filtro PostgREST: `.not('status', 'in', CLOSED_ROUND_STATUSES_IN)`. */
export const CLOSED_ROUND_STATUSES_IN = `(${CLOSED_ROUND_STATUSES.map((s) => `"${s}"`).join(',')})`

export function esTarjetaCerrada(status: string | null | undefined): boolean {
  return (CLOSED_ROUND_STATUSES as readonly string[]).includes(status ?? '')
}

/**
 * ¿La ronda `roundNumber` sigue en juego? Sí mientras algún jugador APROBADO tenga su tarjeta abierta. La
 * tarjeta abierta de un retirado (WD), descalificado (DQ) o pendiente no cuenta: retirar no cierra la tarjeta
 * y no puede bloquear la ronda siguiente. Es la regla del servidor (`contarTarjetasEnJuego` y el SQL de
 * `asegurar_tarjeta_vigente`) sobre un roster ya cargado.
 */
export function rondaSigueEnJuego(
  jugadores: ReadonlyArray<{ status?: string | null; rounds?: ReadonlyArray<RoundRef> | null }>,
  roundNumber: number,
): boolean {
  return jugadores.some((j) =>
    inscritoAprobado(j.status) &&
    (j.rounds ?? []).some((r) => (r.round_number ?? 1) === roundNumber && !tarjetaCerrada(r)))
}

/**
 * Ronda vigente según el roster: el mayor `round_number` con alguna tarjeta (1 si no hay ninguna). Es la ronda
 * en que el servidor (`asegurar_tarjeta_vigente`) crea una tarjeta; en una ronda anterior no se crea nada.
 */
export function rondaVigenteDelRoster(jugadores: ReadonlyArray<{ rounds?: ReadonlyArray<RoundRef> | null }>): number {
  return jugadores.reduce((max, j) => (j.rounds ?? []).reduce((m, r) => Math.max(m, r.round_number ?? 1), max), 1)
}

/**
 * La tarjeta del jugador en la ronda `roundNumber` (`round_number` null es la 1), o `undefined` si no tiene.
 * Sin fallback a otra ronda: con la ronda 2 en juego, un retirado sin tarjeta de la ronda 2 mostraba y dejaba
 * editar (y cerrar) su tarjeta de la ronda 1 (revisión Fable #829). Distinto de `activeRoundOf`, que elige la
 * última ronda abierta del jugador sin mirar qué ronda está viendo el organizador.
 */
export function tarjetaDeLaRonda<T extends RoundRef>(rounds: readonly T[] | null | undefined, roundNumber: number): T | undefined {
  return (rounds ?? []).find((r) => (r.round_number ?? 1) === roundNumber)
}

function tarjetaCerrada(r: RoundRef): boolean {
  return esTarjetaCerrada(r.status)
}

/** ¿Los `round_number` son exactamente 1..N (sin huecos ni repetidos)? Regla del motor. */
export function rondasSonSecuenciales(rounds: readonly { round_number: number }[]): boolean {
  const nums = rounds.map((r) => r.round_number).sort((a, b) => a - b)
  return nums.every((n, i) => n === i + 1)
}

/**
 * FUENTE ÚNICA de "¿cuál es la ronda ACTIVA de este jugador?": la tarjeta
 * abierta (in_progress) de MAYOR round_number; si todas están cerradas, la
 * de mayor número. Antes el scorer del jugador y el GWI tomaban `rounds[0]`
 * —el orden en que PostgREST devolvió las filas—, así que en un torneo
 * multi-ronda podían escribir sobre la tarjeta ya cerrada de la ronda 1 con
 * el par de la ronda 1.
 */
export function activeRoundOf<T extends RoundRef>(rounds: readonly T[] | null | undefined): T | undefined {
  if (!rounds || rounds.length === 0) return undefined
  const porNumero = [...rounds].sort((a, b) => (b.round_number ?? 1) - (a.round_number ?? 1))
  return porNumero.find((r) => !tarjetaCerrada(r)) ?? porNumero[0]
}

/**
 * ¿La ronda N se juega en OTRA cancha (o con otra cantidad de hoyos) que la
 * ronda 1? Es la pregunta que hacen los boards para saber si necesitan un
 * contexto de handicap propio para esa ronda.
 */
export function roundDiffersFromBase(base: RoundPlayConfig, round: RoundPlayConfig): boolean {
  return round.courseId !== base.courseId || round.holeCount !== base.holeCount
}

/**
 * Rondas que puede tener un torneo HOY. Cada grupo juega en su tarjeta (ronda libre) y el inicio la arma solo para la
 * ronda 1: una ronda 2 no tendría dónde anotarse (revisión Fable, LB Open dic-2026). Fuente única del tope: el
 * asistente no ofrece agregar más, el validador no publica más y el inicio no arranca un torneo con más.
 */
export const MAX_RONDAS_DE_TORNEO = 1

export function excedeRondasDeTorneo(cantidad: number | null | undefined): boolean {
  return (cantidad ?? 1) > MAX_RONDAS_DE_TORNEO
}

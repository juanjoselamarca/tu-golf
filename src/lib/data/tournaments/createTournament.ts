// src/lib/data/tournaments/createTournament.ts
//
// Mapeo de `TournamentConfig` (wizard/draft) → fila para insertar en
// `tournaments`. Vive en lib/data porque es el contrato entre la app y la
// tabla — testeable sin depender del route handler.
//
// Punto crítico (P0 auditoría FTUE 22-may): `team_config` viajaba en el draft
// pero se perdía al publicar porque el insert nunca lo leía. Centralizar el
// mapeo acá garantiza que el contrato quede cubierto por test y no se vuelva
// a romper en silencio.

import { tablaParaGuardar } from '@/golf/formats/tabla-stableford'
import type { TablaStableford } from '@/golf/core/stableford-score'
import type { TeamConfig, TournamentConfig } from '@/lib/draft/types'
import { hcpPctEfectivo } from '@/golf/core/playing-handicap'
import { DESEMPATE_ULTIMOS_HOYOS, desempateParaGuardar } from '@/golf/torneo/desempate-del-torneo'
import { hoyoDeSalidaEfectivo, type HoyoDeSalidaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { primeraSalidaElegida } from '@/golf/torneo/salidas'
import { isMatchPlayFormat } from '@/golf/formats'
import { juegaConLlave, MODO_LLAVE, modoDeMatchPlayEfectivo } from '@/lib/draft/modos-de-match-play'

/** Alfabeto sin 0/O/1/I para que el código se dicte por teléfono sin ambigüedad. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 6

/** Código de inscripción de 6 caracteres, criptográficamente aleatorio. */
export function genTournamentCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length])
    .join('')
}

/** Valor de `tournaments.tees` derivado del modo de asignación de la ronda. */
export type TeesMode = 'per_player' | 'manual' | 'mixed'

export interface TournamentInsertRow {
  name: string
  slug: string
  organizer_id: string
  course_id: string | null
  format: TournamentConfig['format']
  formato_juego: TournamentConfig['format']
  modo_juego: TournamentConfig['modo']
  team_config: TeamConfig | null
  hole_count: 9 | 18
  /** Hoyo de salida (1 o 10), ya pasado por `hoyoDeSalidaEfectivo`: la columna nunca dice un 10 que no se juega. */
  hoyo_inicio: HoyoDeSalidaDelTorneo
  tees: TeesMode
  use_handicap: boolean
  afecta_estadisticas: boolean
  codigo: string
  cover_image_url: string | null
  status: 'draft'
  date_start: string | null
  /**
   * Fecha de la ÚLTIMA ronda. `torneoEnVivo` la usa para saber hasta cuándo
   * el torneo sigue "en vivo": sin ella, un torneo de 3 días dejaba de estar en
   * vivo al terminar el primero. En un torneo de una ronda es `date_start`.
   */
  date_end: string | null
  total_rounds: number
  /** Cupo máximo de jugadores (del wizard). NULL = sin tope. Lo valida joinFlow. */
  max_players: number | null
  /** Descripción libre del torneo (código de vestimenta, premios, etc.). */
  description: string | null
  /** Handicap de juego (% del course handicap), ya pasado por `hcpPctEfectivo`. */
  hcp_pct: number
  /**
   * «Primera salida» («HH:MM») o null. Columna nueva (20261218120000): `publishTournamentFromConfig` reintenta sin ella
   * si la base todavía no la tiene.
   */
  first_tee_time: string | null
  /**
   * Puntos Stableford propios (`tablaParaGuardar`, 20261219120000). Solo viaja cuando hay tabla propia: con la oficial
   * la columna no se nombra, así publicar funciona igual en una base que todavía no la tiene. Con tabla propia y sin la
   * columna, `insertarTorneoTolerante` NO la quita (el torneo puntuaría con la oficial): devuelve el error.
   */
  stableford_points?: TablaStableford
  /**
   * Llave de eliminación directa (`tournaments.bracket_mode`, 20261220120000). Solo viaja con llave: uno contra uno es
   * NULL y la columna no se nombra, así publicar funciona igual en una base que todavía no la tiene. Con llave y sin la
   * columna, `insertarTorneoTolerante` NO la quita (se jugaría sin llave): devuelve el error.
   */
  bracket_mode?: typeof MODO_LLAVE
  /**
   * «Si hay empate» (`tournaments.desempate`, 20261228120000). Solo viaja al desempatar: empate es NULL y no se nombra.
   * En una base sin la columna `insertarTorneoTolerante` la quita: ahí todo torneo desempata, así que nada cambia.
   */
  desempate?: typeof DESEMPATE_ULTIMOS_HOYOS
}

export interface MapTournamentMeta {
  organizerId: string
  slug: string
  code: string
}

/** `tournaments.tees` distingue per_player / manual; el resto cae a 'mixed'. */
function teesFromAssignmentMode(
  mode: TournamentConfig['rounds'][number]['tee_assignment_mode'],
): TeesMode {
  if (mode === 'per_player') return 'per_player'
  if (mode === 'manual') return 'manual'
  return 'mixed'
}

/** La fecha más tardía entre las rondas con fecha; null si ninguna la tiene. */
function lastRoundDate(config: Pick<TournamentConfig, 'rounds'>): string | null {
  const fechas = config.rounds.map((r) => r.date).filter((d): d is string => !!d)
  if (fechas.length === 0) return null
  // ISO `YYYY-MM-DD` ordena lexicográficamente igual que cronológicamente.
  return fechas.reduce((max, d) => (d > max ? d : max))
}

/**
 * Construye la fila `tournaments` a insertar al publicar un draft.
 * `team_config` se persiste para que la página del organizador sepa que el
 * torneo es de equipos y con qué tamaño/formación renderizar la asignación.
 * NULL para torneos individuales.
 */
export function mapTournamentForInsert(
  config: TournamentConfig,
  meta: MapTournamentMeta,
): TournamentInsertRow {
  // La ronda 1 es la de MENOR round_number, no la posición 0 del array: el
  // wizard puede dejar el array desordenado y `tournament_rounds` (rondas
  // 2..N) se arma por número. Dos criterios distintos = una ronda en dos lados.
  const firstRound = [...config.rounds].sort((a, b) => a.round_number - b.round_number)[0]
  return {
    name: config.name,
    slug: meta.slug,
    organizer_id: meta.organizerId,
    course_id: firstRound.course_id,
    format: config.format,
    formato_juego: config.format,
    modo_juego: config.modo,
    team_config: config.team_config ?? null,
    hole_count: firstRound.hole_count,
    hoyo_inicio: hoyoDeSalidaEfectivo(firstRound.hoyo_inicio, firstRound.hole_count, config.format),
    tees: teesFromAssignmentMode(firstRound.tee_assignment_mode),
    use_handicap: config.use_handicap,
    afecta_estadisticas: !config.is_practice,
    codigo: meta.code,
    cover_image_url: config.cover_image_url,
    status: 'draft',
    date_start: config.date_start,
    date_end: lastRoundDate(config) ?? config.date_start,
    total_rounds: config.rounds.length,
    // Cupo máximo del wizard: antes se perdía al publicar (nunca se insertaba) y
    // la inscripción no tenía tope. joinFlow lo valida al inscribir.
    max_players: config.registration.max_players ?? null,
    description: config.description ?? null,
    // Se persiste el % EFECTIVO: un scramble o un torneo gross guardan 100 aunque
    // el borrador traiga otro valor, así la columna nunca dice algo que no se juega.
    hcp_pct: hcpPctEfectivo({ formato: config.format, modo: config.modo, hcpPct: config.hcp_pct }),
    first_tee_time: primeraSalidaElegida(config.first_tee_time),
    ...conTablaStableford(config),
    ...conModoDeLlave(config),
    ...conDesempate(config),
  }
}

/** `{ bracket_mode }` si el borrador es match play con llave (`modoDeMatchPlayEfectivo`: con el flag apagado, nunca). */
function conModoDeLlave(config: TournamentConfig): { bracket_mode?: typeof MODO_LLAVE } {
  if (!isMatchPlayFormat(config.format)) return {}
  return juegaConLlave(modoDeMatchPlayEfectivo(config.match_play_config?.bracket_mode)) ? { bracket_mode: MODO_LLAVE } : {}
}

/** `{ desempate }` si el organizador pidió desempatar; `{}` si queda empate o es Match Play. */
function conDesempate(config: TournamentConfig): { desempate?: typeof DESEMPATE_ULTIMOS_HOYOS } {
  const desempate = desempateParaGuardar(config)
  return desempate ? { desempate } : {}
}

/** `{ stableford_points }` si el borrador juega con puntos propios; `{}` con la oficial. Lanza si la propia es inválida. */
function conTablaStableford(config: TournamentConfig): { stableford_points?: TablaStableford } {
  const tabla = tablaParaGuardar(config)
  return tabla ? { stableford_points: tabla } : {}
}

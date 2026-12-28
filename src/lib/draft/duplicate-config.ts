// src/lib/draft/duplicate-config.ts
//
// Config inicial de un borrador duplicado desde un torneo ya jugado. Los
// valores que vienen de la tabla `tournaments` (format, modo_juego) se
// normalizan contra el schema del borrador: un valor legacy o mal escrito
// caería en "base inválida" y bloquearía el autosave de campos que la UI no
// permite editar. La route solo hace I/O.

import { createInitialConfig } from './initial-config'
import { conModoElegido } from '@/golf/tournament-modo'
import { DESCRIPCION_MAX, scoringModeSchema, teamConfigSchema, tournamentConfigSchema, tournamentFormatSchema } from './schema'
import { isTeamFormat } from '@/golf/formats'
import type { RoundConfig, TeamConfig, TournamentConfig } from './types'
import { categoryGenderFromDb } from '@/lib/data/tournaments/categories'
import type { RoundPlayConfig } from '@/golf/tournament-rounds'
import { HCP_PCT_DEFAULT, esHcpPctValido } from '@/golf/core/playing-handicap'
import { primeraSalidaElegida } from '@/golf/torneo/salidas'
import { tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'
import { desempateDelTorneo, formatoConOpcionDeDesempate } from '@/golf/torneo/desempate-del-torneo'
import { sonPuntosOficiales } from '@/golf/core/stableford-score'

export interface SourceTournament {
  /** `tournaments.name`: el que se repite se llama igual, salvo que el organizador lo cambie. */
  name?: string | null
  format: string | null
  modo_juego: string | null
  use_handicap: boolean | null
  /** `tournaments.hcp_pct`. Opcional: un origen leído sin la columna juega al 100 %. */
  hcp_pct?: number | null
  /** `tournaments.team_config` (JSONB, forma vieja o nueva). Sin él un scramble duplicado quedaba bloqueado por el validador. */
  team_config?: unknown
  /** `tournaments.description`. */
  description?: string | null
  /** `tournaments.hoyo_inicio`: un 9 por el 10 se duplica por el 10 (el selector lo valida contra el formato). */
  hoyo_inicio?: number | null
  /** `tournaments.first_tee_time` («HH:MM»). Ausente si la base todavía no tiene la columna. */
  first_tee_time?: string | null
  /** `tournaments.stableford_points`. Ausente/null si la base no tiene la columna o el torneo juega la oficial. */
  stableford_points?: unknown
  /** `tournaments.desempate`. AUSENTE si la base no tiene la columna: ese torneo desempata (`desempateDelTorneo`). */
  desempate?: string | null
}

/**
 * La fila de `tournaments` (leída con `*`) → `SourceTournament`. Una sola lista de columnas que viajan al repetido: un
 * campo que se agrega a `SourceTournament` y no se mapea acá se pierde en silencio (pasó con `first_tee_time`).
 */
export function sourceDeLaFila(fila: Record<string, unknown>): SourceTournament {
  const texto = (v: unknown) => (typeof v === 'string' ? v : null)
  const numero = (v: unknown) => (typeof v === 'number' ? v : null)
  return {
    name: texto(fila.name),
    format: texto(fila.format),
    modo_juego: texto(fila.modo_juego),
    use_handicap: typeof fila.use_handicap === 'boolean' ? fila.use_handicap : null,
    // Antes se leía hcp_pct pero no se pasaba: el duplicado volvía al 100 %.
    hcp_pct: numero(fila.hcp_pct),
    // El Padre-Hijo del LB Open sale por el 10: sin esto el duplicado volvía a «Hoyos 1-9».
    hoyo_inicio: numero(fila.hoyo_inicio),
    team_config: fila.team_config,
    description: texto(fila.description),
    // Ausente si la base todavía no tiene la columna (20261218120000): el repetido parte sin primera salida elegida.
    first_tee_time: texto(fila.first_tee_time),
    // Los puntos Stableford propios también se repiten (20261219120000; ausente = la oficial).
    stableford_points: fila.stableford_points ?? null,
    // Tal cual: null (empate) y ausente (base sin la columna, desempata) no son lo mismo.
    desempate: fila.desempate as string | null | undefined,
  }
}

/** El mismo tope que al editar el torneo ya creado (`/api/torneos/[slug]/edicion`). */
const NOMBRE_MAX = 120

/** Esquema de la descripción del borrador (mismo campo del schema). */
const descriptionSchema = tournamentConfigSchema.shape.description

export interface SourceCategory {
  name: string
  handicap_min: number | null
  handicap_max: number | null
  gender?: string | null
  default_tee_color?: string | null
}

/**
 * `rounds`: las rondas del torneo origen resueltas por la MISMA fuente que usa
 * el motor (`fetchAllRoundPlayConfigs` → `resolveRoundPlayConfig`). Cada ronda
 * hereda cancha y hoyos; las fechas quedan vacías (el organizador fija las del
 * torneo nuevo).
 */
export function configFromTournament(
  src: SourceTournament,
  categories: SourceCategory[],
  rounds: Pick<RoundPlayConfig, 'roundNumber' | 'courseId' | 'holeCount'>[],
  newId: () => string = () => crypto.randomUUID(),
): TournamentConfig {
  const config = conModoElegido(createInitialConfig())
  const format = tournamentFormatSchema.safeParse(src.format)
  config.format = format.success ? format.data : 'stroke_play'
  const modo = scoringModeSchema.safeParse(src.modo_juego)
  config.modo = modo.success ? modo.data : 'gross'
  config.use_handicap = !!src.use_handicap
  // El handicap de juego se hereda: es una regla del torneo, como el formato.
  // 100 (o un valor que la UI no ofrece) = sin campo, el default.
  if (esHcpPctValido(src.hcp_pct) && src.hcp_pct !== HCP_PCT_DEFAULT) config.hcp_pct = src.hcp_pct
  // La primera salida también se repite: el torneo de cada sábado sale a la misma hora.
  const primeraSalida = primeraSalidaElegida(src.first_tee_time)
  if (primeraSalida) config.first_tee_time = primeraSalida
  // Los puntos Stableford propios son regla del torneo: se repiten. Con la oficial el borrador queda sin tabla.
  const tabla = tablaStablefordDelTorneo({ format: config.format, stableford_points: src.stableford_points })
  if (!sonPuntosOficiales(tabla)) config.stableford_config = { points_table: tabla }
  // «Si hay empate» es regla del torneo: se repite.
  if (formatoConOpcionDeDesempate(config.format)) {
    config.desempate = desempateDelTorneo({ format: config.format, desempate: src.desempate })
  }
  // Equipos (tamaño, formación, handicap de equipo): también es regla del torneo.
  // Pasa por el schema, que convierte la forma vieja (`normalizarTeamConfig`);
  // si no valida, el wizard lo pide de nuevo en vez de heredar algo inválido.
  if (isTeamFormat(config.format)) {
    const team = teamConfigSchema.safeParse(src.team_config)
    // El schema admite un personalizado a medio definir (borrador en curso); el
    // wizard lo pide completo antes de publicar, igual que en un borrador nuevo.
    if (team.success) config.team_config = team.data as TeamConfig
  }
  // Una descripción más larga que el tope del wizard se recorta, no se pierde entera.
  const description = descriptionSchema.safeParse(recortarSinPartirEmoji(src.description, DESCRIPCION_MAX))
  if (description.success && description.data && description.data.trim() !== '') config.description = description.data
  if (categories.length > 0) {
    config.categories = categories.map((c) => ({
      id: newId(),
      name: c.name,
      handicap_min: c.handicap_min,
      handicap_max: c.handicap_max,
      gender: categoryGenderFromDb(c.gender ?? null),
      default_tee_color: c.default_tee_color ?? undefined,
    }))
  }
  const teeMode = config.rounds[0].tee_assignment_mode
  if (rounds.length > 0) {
    config.rounds = rounds.map((r): RoundConfig => ({
      round_number: r.roundNumber,
      date: null,
      course_id: r.courseId,
      hole_count: r.holeCount === 9 ? 9 : 18,
      // La salida es del torneo (`tournaments.hoyo_inicio`) y solo la ronda 1 la tiene.
      ...(r.roundNumber === 1 && src.hoyo_inicio === 10 ? { hoyo_inicio: 10 as const } : {}),
      tee_assignment_mode: teeMode,
    }))
  }
  // El nombre se hereda (repetir «Torneo de los jueves» es lo normal). La fecha y el código de inscripción, no.
  config.name = recortarSinPartirEmoji(src.name, NOMBRE_MAX)?.trim() ?? ''
  config.date_start = null
  config.rounds[0].date = null
  return config
}

/**
 * Recorta a `max` unidades UTF-16 sin dejar medio emoji: un surrogate alto suelto
 * pasa el schema pero Postgres lo rechaza al guardar el borrador en JSONB.
 */
function recortarSinPartirEmoji(texto: string | null | undefined, max: number): string | undefined {
  if (texto == null) return undefined
  const corte = texto.slice(0, max)
  const ultimo = corte.charCodeAt(corte.length - 1)
  return ultimo >= 0xd800 && ultimo <= 0xdbff ? corte.slice(0, -1) : corte
}

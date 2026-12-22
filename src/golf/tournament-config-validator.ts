// src/golf/tournament-config-validator.ts
//
// Validador de reglas invariantes de golf para el config de un torneo en
// armado. NO valida estructura/tipos (eso lo hace el zod schema); valida
// reglas semánticas del deporte que la IA o el organizador podrían violar.
//
// Reglas implementadas:
// - team formats (scramble/best_ball/foursome) requieren team_config
// - match_play requiere match_play_config
// - hcp_pct, si viene, es una de las opciones de `HCP_PCT_OPCIONES`
// - match_play típicamente neto (warning, no error). Es el único formato
//   donde el modo es exclusivo: no se pueden mantener brackets paralelos
//   gross/neto porque la concesión de palos cambia quién gana cada hoyo.
// - el modo (gross o neto) se elige: parte sin elegir (`@/golf/tournament-modo`)
// - stableford acepta gross ("Scratch Stableford") y neto — ambos válidos
//   USGA/R&A. El motor calcula los dos rankings en paralelo.
// - rondas con round_number duplicado son inválidas
// - debe haber al menos una ronda
// - stableford points_table tiene que ser monotónica
// - team_config.handicap (scramble / foursome): personalizado con la forma del
//   formato (un % por jugador en scramble, % de la suma en foursome), cada % en
//   [0, 100]; foursome solo en parejas
// - fechas: dentro del margen, ronda 1 = inicio, rondas en orden
//   (`@/golf/tournament-fechas`, fuente única compartida con los inputs del wizard)
//
// `isReadyToCreate` = errors vacíos + name/date/courses completos.
import type { TournamentConfig } from '@/lib/draft/types'
import { excedeRondasDeTorneo, rondasSonSecuenciales } from './tournament-rounds'
import { validarFechasDeTorneo } from './tournament-fechas'
import { modoSinElegir } from './tournament-modo'
import { esTablaStablefordValida } from './core/stableford-score'
import { isTeamFormat } from './formats'
import { COPY_NOMBRES_DE_EQUIPO, esCopaPorEquipos, nombresDeEquiposValidos } from './torneo/copa-por-equipos'
import { formatLabel } from './core/rules'
import { avisoSumaScramble, esPorcentajeDeEquipo } from './formats/team-handicap'
import type { TeamConfig } from '@/lib/draft/types'
import { HCP_PCT_OPCIONES, esHcpPctValido } from './core/playing-handicap'

/** Lo que se dice cuando la tabla Stableford propia no vale (`esTablaStablefordValida`). Crear y editar dicen lo mismo. */
export const MENSAJE_PUNTOS_STABLEFORD_INVALIDOS =
  'Puntos de Stableford deben ser monotónicos: doble < bogey < par < birdie < eagle < albatross (enteros de −99 a 99)'

/**
 * Lo que se dice si se elige una tabla propia y la base todavía no tiene `stableford_points` (migración 20261219120000
 * sin aplicar). Publicar y editar dicen lo mismo; reintentar no lo arregla, así que no se habla de la señal.
 */
export const MENSAJE_PUNTOS_PROPIOS_NO_DISPONIBLES = 'Los puntos propios aún no están disponibles. Elige los oficiales para seguir.'

/** Publicar con llave en una base que todavía no tiene `tournaments.bracket_mode` (20261220120000). */
export const MENSAJE_LLAVE_NO_DISPONIBLE_AL_PUBLICAR = 'Las llaves aún no están disponibles. Elige uno contra uno para seguir.'

export interface ValidationError {
  code: string
  field: string
  message: string
}

export interface ValidationResult {
  errors: ValidationError[]
  warnings: ValidationError[]
  isReadyToCreate: boolean
}

export interface ValidateGolfRulesOptions {
  /** "Hoy" para juzgar las fechas. Inyectable para tests; default `new Date()`. */
  hoy?: Date
}

export function validateGolfRules(
  config: TournamentConfig,
  opts: ValidateGolfRulesOptions = {},
): ValidationResult {
  const errors: ValidationError[] = []
  const warnings: ValidationError[] = []
  const hoy = opts.hoy ?? new Date()

  const sinModo = modoSinElegir(config)
  if (sinModo) errors.push({ code: 'modo_required', field: 'modo', message: 'Falta elegir Gross o Neto' })

  // ── Reglas invariantes por formato ─────────────────────────────────────
  if (isTeamFormat(config.format) && !config.team_config) {
    errors.push({
      code: `${config.format}_requires_team_config`,
      field: 'team_config',
      message: `${formatLabel(config.format)}: elige el tamaño de los equipos y cómo se arman`,
    })
  }

  if (config.format === 'match_play' && !config.match_play_config) {
    errors.push({
      code: 'match_play_requires_config',
      field: 'match_play_config',
      message: 'Match Play: elige el modo de bracket',
    })
  }

  if (config.format === 'match_play' && config.modo === 'gross' && !sinModo) {
    warnings.push({
      code: 'match_play_typically_neto',
      field: 'modo',
      message: 'Match Play típicamente se juega neto. Confirma si quieres gross.',
    })
  }

  // ── Handicap de juego ────────────────────────────────────────────────
  // Ausente = 100. Un valor presente tiene que ser una de las opciones de la
  // canónica: la IA o un borrador manipulado no pueden inventar un 70 %.
  if (config.hcp_pct !== undefined && !esHcpPctValido(config.hcp_pct)) {
    errors.push({
      code: 'invalid_hcp_pct',
      field: 'hcp_pct',
      message: `El handicap de juego debe ser ${HCP_PCT_OPCIONES.join(', ')} %`,
    })
  }

  // ── Rondas ─────────────────────────────────────────────────────────────
  const roundNumbers = new Set<number>()
  for (const r of config.rounds) {
    if (roundNumbers.has(r.round_number)) {
      errors.push({
        code: 'duplicate_round_number',
        field: 'rounds',
        message: `Hay dos rondas con el número ${r.round_number}`,
      })
    }
    roundNumbers.add(r.round_number)
  }

  // Tope independiente de las demás reglas de rondas (un hueco o un duplicado se siguen reportando aparte).
  if (excedeRondasDeTorneo(config.rounds.length)) {
    errors.push({
      code: 'too_many_rounds',
      field: 'rounds',
      message: 'Deja una sola ronda: por ahora los torneos se juegan en una ronda',
    })
  }
  if (config.rounds.length === 0) {
    errors.push({
      code: 'no_rounds',
      field: 'rounds',
      message: 'Tiene que haber al menos una ronda',
    })
  } else if (roundNumbers.size === config.rounds.length && !rondasSonSecuenciales(config.rounds)) {
    // Sin duplicados pero con hueco ({1,3}): `total_rounds` sería 2 y la fila
    // round_number=3 no se jugaría nunca, mientras la "ronda 2" caería al
    // fallback de la cancha de la 1. Exactamente 1..N, sin excepciones.
    errors.push({
      code: 'rounds_not_sequential',
      field: 'rounds',
      message: 'Las rondas tienen que estar numeradas 1, 2, 3… sin saltos',
    })
  }

  // ── Fechas (inbox 891b0199 / f83156b1: 01-01-0001 llegaba a la base) ──
  errors.push(...validarFechasDeTorneo(config, hoy))

  // ── Categorías ─────────────────────────────────────────────────────────
  if (config.categories.length === 0) {
    warnings.push({
      code: 'no_categories',
      field: 'categories',
      message: 'Sin categorías el leaderboard será uno solo. ¿Es lo que quieres?',
    })
  }

  // Copa por equipos: los dos equipos se distinguen por su nombre (en el leaderboard y al asignar jugadores).
  if (esCopaPorEquipos(config.format, config.categories) && !nombresDeEquiposValidos(config.categories)) {
    errors.push({ code: 'copa_team_names', field: 'categories', message: COPY_NOMBRES_DE_EQUIPO })
  }

  // ── Stableford points table: válida para el motor y para la base ──────
  // La regla es UNA (`esTablaStablefordValida`): enteros de −99 a 99 y cada escalón, de peor a mejor resultado, da
  // MÁS puntos que el anterior. Es la misma que el CHECK de `tournaments.stableford_points`: lo que pasa acá se publica.
  if (config.format === 'stableford' && config.stableford_config) {
    if (!esTablaStablefordValida(config.stableford_config.points_table)) {
      errors.push({
        code: 'stableford_points_not_monotonic',
        field: 'stableford_config',
        message: MENSAJE_PUNTOS_STABLEFORD_INVALIDOS,
      })
    }
  }

  // ── Handicap del equipo ───────────────────────────────────────────────
  errors.push(...validarHandicapDeEquipo(config.format, config.team_config))
  const avisoSuma = avisoSumaDeEquipo(config.format, config.team_config)
  if (avisoSuma) {
    warnings.push({ code: 'team_handicap_pcts_sum', field: 'team_config.handicap.porcentajes', message: avisoSuma })
  }

  // ── ¿Listo para crear? ────────────────────────────────────────────────
  const isReadyToCreate =
    errors.length === 0 &&
    config.name.trim().length > 0 &&
    config.date_start !== null &&
    config.rounds.length > 0 &&
    config.rounds.every((r) => r.date !== null && r.course_id !== null)

  return { errors, warnings, isReadyToCreate }
}

/** Aviso de suma de un scramble personalizado con un % por jugador; null si no aplica. */
function avisoSumaDeEquipo(format: string, tc: TeamConfig | undefined): string | null {
  const h = tc?.handicap
  if (format !== 'scramble' || h?.modo !== 'personalizado' || !('porcentajes' in h)) return null
  const pcts: unknown = h.porcentajes
  return Array.isArray(pcts) && pcts.length === tc?.size ? avisoSumaScramble(pcts) : null
}

/**
 * Forma del handicap del equipo según el formato. El schema acepta un
 * `personalizado` sin porcentajes (la IA puede proponerlo así): aquí se pide
 * completarlo. Best ball no usa `team_config.handicap` (no se valida).
 */
function validarHandicapDeEquipo(format: string, tc: TeamConfig | undefined): ValidationError[] {
  if (!tc) return []
  const errors: ValidationError[] = []

  if (format === 'foursome' && tc.size !== 2) {
    errors.push({
      code: 'foursome_team_size',
      field: 'team_config.size',
      message: 'En foursome los equipos son parejas: el tamaño tiene que ser 2',
    })
  }

  const h = tc.handicap as Record<string, unknown> | undefined
  if (!h || h.modo !== 'personalizado') return errors

  if (format === 'scramble') {
    const pcts = h.porcentajes
    if (!Array.isArray(pcts)) {
      errors.push({
        code: 'team_handicap_shape',
        field: 'team_config.handicap',
        message: 'Define el porcentaje de cada jugador del equipo, o elige el oficial',
      })
    } else if (pcts.length !== tc.size || !pcts.every(esPorcentajeDeEquipo)) {
      errors.push({
        code: 'team_handicap_pcts_length',
        field: 'team_config.handicap.porcentajes',
        message: `Define un porcentaje entero entre 0 y 100 para cada uno de los ${tc.size} jugadores del equipo`,
      })
    }
  } else if (format === 'foursome' && !esPorcentajeDeEquipo(h.porcentaje_suma)) {
    errors.push({
      code: 'team_handicap_shape',
      field: 'team_config.handicap',
      message: 'Define el porcentaje (entero entre 0 y 100) de la suma de los handicaps, o elige el oficial',
    })
  }
  return errors
}

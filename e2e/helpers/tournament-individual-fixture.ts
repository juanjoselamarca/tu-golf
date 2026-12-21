import { randomUUID } from 'node:crypto'
import { adminClient, DEFAULT_COURSE_ID, sinError, sufijo } from './ronda-fixture'

export interface IndividualPlayerSpec {
  nombre: string
  /** null en un jugador con cuenta: el índice sale de su perfil. */
  handicap: number | null
  /** Golpes por hoyo, ej {"1":4,"2":5}. */
  scores: Record<string, number>
  /** Jugador con cuenta; sin esto, invitado. */
  userId?: string
}

export interface CreateIndividualTournamentOpts {
  organizerUserId: string
  name: string
  status: 'draft' | 'in_progress' | 'closed'
  /** Default 'neto'. */
  modo?: 'gross' | 'neto'
  esDemo?: boolean
  /** Default 1. */
  totalRounds?: number
  players: IndividualPlayerSpec[]
}

/**
 * Torneo stroke play en Los Leones con el grafo que produce el organizador al iniciarlo: un tournament_group por
 * grupo de salida (hasta 4 invitados), cada uno jugando en su ronda libre. Devuelve el slug. Todo cuelga del
 * organizador: `deleteEphemeralUser(organizerUserId)` lo borra.
 */
export async function createIndividualTournamentFixture(opts: CreateIndividualTournamentOpts): Promise<string> {
  const sb = adminClient()
  const slug = `e2e-torneo-${sufijo()}`
  const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const t = await sinError('insert tournaments', sb.from('tournaments').insert({
    name: opts.name,
    slug,
    organizer_id: opts.organizerUserId,
    course_id: DEFAULT_COURSE_ID,
    course_name: 'Los Leones',
    date_start: fecha,
    format: 'stroke_play',
    formato_juego: 'stroke_play',
    modo_juego: opts.modo ?? 'neto',
    hole_count: 18,
    status: opts.status,
    total_rounds: opts.totalRounds ?? 1,
    es_demo: opts.esDemo ?? false,
  }).select('id').single()) as { id: string }

  for (let g = 0; g * 4 < opts.players.length; g++) {
    const r = await sinError('insert rondas_libres', sb.from('rondas_libres').insert({
      codigo: sufijo().slice(0, 6).toUpperCase(),
      course_id: DEFAULT_COURSE_ID,
      course_name: 'Los Leones',
      tees: 'blanco',
      holes: 18,
      fecha,
      hoyo_inicio: 1,
      formato_juego: 'stroke_play',
      modo_juego: opts.modo ?? 'neto',
      admin_mode: false,
      estado: opts.status === 'closed' ? 'finalizada' : 'en_curso',
      creador_id: opts.organizerUserId,
    }).select('id').single()) as { id: string }
    await sinError('insert ronda_libre_jugadores', sb.from('ronda_libre_jugadores').insert(
      opts.players.slice(g * 4, g * 4 + 4).map(p => ({
        ronda_id: r.id, user_id: p.userId ?? null, nombre: p.nombre, handicap: p.handicap, tees: 'blanco', scores: p.scores, is_guest: !p.userId,
      })),
    ).select('id'))
    await sinError('insert tournament_groups', sb.from('tournament_groups').insert({
      tournament_id: t.id, name: `Grupo ${g + 1}`, ronda_libre_id: r.id, sort_order: g,
    }).select('id'))
  }
  return slug
}

/** Tarjeta de `hoyos` hoyos con `golpes` en cada uno, y `extra` golpes de más repartidos desde el hoyo 1. */
export function tarjeta(hoyos: number, golpes: number, extra = 0): Record<string, number> {
  return Object.fromEntries(Array.from({ length: hoyos }, (_, i) => [String(i + 1), golpes + (i < extra ? 1 : 0)]))
}

export interface LegacyPlayerSpec {
  nombre: string
  indice: number
  /** Nombre de una de `categorias`; sin esto, sin categoría. */
  categoria?: string
  /** Golpes por hoyo, ej {"1":4,"2":5}. Vacío = no empezó. */
  scores: Record<string, number>
}

/**
 * Torneo individual en el camino legacy (players → rounds → hole_scores), el que trae categorías al board en vivo:
 * stroke play o Stableford, en juego, en Los Leones. Devuelve el slug. Cuelga del organizador:
 * `deleteEphemeralUser(organizerUserId)` lo borra.
 */
export async function createLegacyTournamentFixture(opts: {
  organizerUserId: string
  name: string
  format: 'stroke_play' | 'stableford'
  modo?: 'gross' | 'neto'
  categorias?: string[]
  players: LegacyPlayerSpec[]
}): Promise<string> {
  const sb = adminClient()
  const slug = `e2e-torneo-${sufijo()}`
  const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const t = await sinError('insert tournaments', sb.from('tournaments').insert({
    name: opts.name, slug, organizer_id: opts.organizerUserId, course_id: DEFAULT_COURSE_ID, course_name: 'Los Leones',
    tees: 'blanco', date_start: fecha, format: opts.format, formato_juego: opts.format, modo_juego: opts.modo ?? 'neto',
    hcp_calc_mode: 'whs', hcp_pct: 100, hole_count: 18, status: 'in_progress', total_rounds: 1,
  }).select('id').single()) as { id: string }
  const categoria = new Map<string, string>()
  for (const nombre of opts.categorias ?? []) {
    const c = await sinError('insert categories', sb.from('categories').insert({ tournament_id: t.id, name: nombre }).select('id').single()) as { id: string }
    categoria.set(nombre, c.id)
  }
  for (const j of opts.players) {
    const p = await sinError('insert players', sb.from('players').insert({
      tournament_id: t.id, user_id: null, pending_user_id: randomUUID(), player_name: j.nombre,
      handicap_at_registration: j.indice, status: 'approved', tees: 'blanco', genero: 'M',
      ...(j.categoria ? { category_id: categoria.get(j.categoria) } : {}),
    }).select('id').single()) as { id: string }
    const r = await sinError('insert rounds', sb.from('rounds').insert({
      tournament_id: t.id, player_id: p.id, round_number: 1, status: 'in_progress',
    }).select('id').single()) as { id: string }
    const hoyos = Object.entries(j.scores)
    if (hoyos.length) {
      await sinError('insert hole_scores', sb.from('hole_scores').insert(
        hoyos.map(([h, g]) => ({ round_id: r.id, hole_number: Number(h), par: 4, gross_score: g })),
      ).select('id'))
    }
  }
  return slug
}

/**
 * Hoja de salida del organizador (`/organizador/[slug]/salida`): carga del
 * torneo + grupos, y el texto que se copia/comparte por WhatsApp.
 *
 * El nombre de la cancha sale de `courses.nombre` (el torneo creado desde el
 * catálogo deja `tournaments.course_name` en NULL — 25 torneos en prod al
 * 25-oct-2026). Sin cancha, la línea no empieza con un "·" suelto.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { getCourseDisplayName } from '@/golf/courses/data'
import { formatearIndice } from '@/golf/handicap-index-range'
import { resolveLegacyPlayerName } from '@/golf/leaderboard/board-rules'
import { INSCRITO_APROBADO_STATUS } from '@/golf/tournament-status'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'

export interface TorneoHojaSalida {
  name: string
  course_name: string | null
  date_start: string | null
  tees: string
  hole_count: number
}

export interface GrupoHojaSalida {
  name: string
  tee_time: string | null
  players: Array<{ name: string; handicap: number | null }>
}

/** Traduce el valor crudo de tournaments.tees a etiqueta legible. */
function displayTees(tees: string): string {
  const LABELS: Record<string, string> = {
    per_player: 'por jugador',
    per_category: 'por categoría',
    manual: 'asignación manual',
    mixed: 'mixtos',
  }
  return LABELS[tees] ?? tees.charAt(0).toUpperCase() + tees.slice(1)
}

/** "Cancha · 9H · Tees Azul", omitiendo las partes vacías. */
export function lineaCanchaHojaSalida(t: TorneoHojaSalida): string {
  return [
    t.course_name?.trim(),
    t.hole_count ? `${t.hole_count}H` : null,
    t.tees ? `Tees ${displayTees(t.tees)}` : null,
  ].filter(Boolean).join(' · ')
}

/** Fecha del torneo en español de Chile; `conAnio` para la impresión y el texto compartido. */
export function fechaHojaSalida(dateStart: string, conAnio: boolean): string {
  return new Date(dateStart + 'T12:00:00').toLocaleDateString('es-CL', {
    weekday: 'long', day: 'numeric', month: 'long', ...(conAnio ? { year: 'numeric' } : {}),
  })
}

/**
 * Índice (`profiles.indice`, no el hándicap de juego) con un decimal y los plus con "+",
 * igual en pantalla y en el texto compartido.
 */
export function handicapHojaSalida(handicap: number): string {
  return formatearIndice(handicap)
}

/** Texto plano para copiar o compartir la hoja de salida. */
export function textoHojaSalida(t: TorneoHojaSalida, groups: GrupoHojaSalida[], siteDomain: string): string {
  const lines: string[] = []
  lines.push(t.name.toUpperCase())
  const cancha = lineaCanchaHojaSalida(t)
  if (cancha) lines.push(cancha)
  const dateStr = t.date_start ? fechaHojaSalida(t.date_start, true) : ''
  if (dateStr) lines.push(dateStr)
  lines.push('')

  for (const g of groups) {
    const time = horaDeSalidaEnChile(g.tee_time) ?? ''
    lines.push(`${time ? time + '  ' : ''}${g.name}`)
    for (const p of g.players) {
      lines.push(`  ${p.name}${p.handicap != null ? ` (${handicapHojaSalida(p.handicap)})` : ''}`)
    }
    lines.push('')
  }
  lines.push(`Golfers+ · ${siteDomain}`)
  return lines.join('\n')
}

type Fila = Record<string, unknown>

/** Columnas de `players` que necesita la hoja (con el perfil, si el jugador tiene cuenta). */
const COLUMNAS_JUGADOR = 'player_name, handicap_at_registration, profiles(name, indice)'

/**
 * Nombre y hándicap de una fila de `players`, iguales a los del board del torneo:
 * - el nombre sale de `resolveLegacyPlayerName` (perfil → nombre de inscripción →
 *   "Jugador"). El invitado sin cuenta no tiene perfil: antes salía "Jugador";
 * - el hándicap es el inscrito en el torneo (`handicap_at_registration`), el mismo
 *   que muestra la columna HCP del board y el que puede corregir el organizador; sin
 *   él, el índice del perfil. Antes se leía siempre el del perfil: el invitado
 *   quedaba en "—" y un hándicap corregido para el torneo no aparecía en la hoja.
 */
function jugadorDe(player: unknown): { name: string; handicap: number | null } {
  const p = (player ?? {}) as Fila
  const perfil = p.profiles as { name?: string | null; indice?: number | null } | null | undefined
  const inscrito = p.handicap_at_registration as number | string | null | undefined
  const handicap = inscrito != null ? Number(inscrito) : (perfil?.indice ?? null)
  return {
    name: resolveLegacyPlayerName({ profiles: perfil ?? null, player_name: (p.player_name as string | null) ?? null }),
    handicap: handicap != null && Number.isFinite(handicap) ? handicap : null,
  }
}

/**
 * Torneo + grupos de salida. `null` si el torneo no existe. Sin grupos: todos los aprobados.
 * Un error de la base (red, RLS, timeout) LANZA: no se confunde con "no existe" ni con "sin grupos",
 * que en el tee harían que el organizador comparta una hoja vacía o equivocada.
 */
export async function cargarHojaSalida(
  supabase: SupabaseClient,
  slug: string
): Promise<{ tournament: TorneoHojaSalida; groups: GrupoHojaSalida[] } | null> {
  const { data: t, error: errT } = await supabase
    .from('tournaments')
    .select('id, name, course_name, date_start, tees, hole_count, courses(nombre, loop_nombre)')
    .eq('slug', slug)
    .single()
  // PGRST116 = `.single()` sin filas: el torneo no existe.
  if (errT && errT.code !== 'PGRST116') throw errT
  if (!t) return null

  const row = t as Fila
  const course = row.courses as { nombre: string; loop_nombre?: string | null } | null
  const tournament: TorneoHojaSalida = {
    name: row.name as string,
    course_name: (course?.nombre ? getCourseDisplayName(course) : null) || (row.course_name as string | null) || null,
    date_start: row.date_start as string | null,
    tees: row.tees as string,
    hole_count: row.hole_count as number,
  }

  const { data: tGroups, error: errG } = await supabase
    .from('tournament_groups')
    .select(`name, tee_time, tournament_group_players(player_id, players(${COLUMNAS_JUGADOR}))`)
    .eq('tournament_id', row.id)
    // El orden del panel (orden-de-grupos.ts): `sort_order` puede repetirse, el id desempata.
    .order('sort_order')
    .order('id')
  if (errG) throw errG

  if (tGroups && tGroups.length > 0) {
    return {
      tournament,
      groups: tGroups.map((g: Fila) => ({
        name: g.name as string,
        tee_time: g.tee_time as string | null,
        players: ((g.tournament_group_players as Fila[]) || []).map(gp => jugadorDe(gp.players)),
      })),
    }
  }

  const { data: players, error: errP } = await supabase
    .from('players')
    .select(COLUMNAS_JUGADOR)
    .eq('tournament_id', row.id)
    .eq('status', INSCRITO_APROBADO_STATUS)
  if (errP) throw errP

  return {
    tournament,
    groups: players && players.length > 0
      ? [{ name: 'Todos los jugadores', tee_time: null, players: players.map((p: Fila) => jugadorDe(p)) }]
      : [],
  }
}

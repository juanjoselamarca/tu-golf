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
import { fechaEnPalabras } from '@/lib/fecha-chile'
import { resolveLegacyPlayerName } from '@/golf/leaderboard/board-rules'
import { INSCRITO_APROBADO_STATUS } from '@/golf/tournament-status'
import { etiquetaDeLosHoyos } from '@/golf/torneo/dos-formatos'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import type { CruceConGrupo } from '@/golf/torneo/llave'
import { leerConColumnaOpcional } from '@/lib/data/pg-errors'
import { juegaConLlave } from '@/lib/draft/modos-de-match-play'
import { conJugadores, jugadoresSinGrupo, soloAprobados } from './integrantes-de-los-grupos'
import { aprobadosQueSalen } from './motivo-para-no-iniciar'

export interface TorneoHojaSalida {
  name: string
  course_name: string | null
  date_start: string | null
  tees: string
  hole_count: number
  hoyo_inicio: number | null
  format: string | null
  formato_juego: string | null
}

export interface GrupoHojaSalida {
  name: string
  tee_time: string | null
  players: Array<{ name: string; handicap: number | null }>
}

/** Traduce el valor crudo de tournaments.tees a etiqueta legible. Fuente única: hoja de salida y «Editar torneo». */
export function displayTees(tees: string): string {
  const LABELS: Record<string, string> = {
    per_player: 'por jugador',
    per_category: 'por categoría',
    manual: 'asignación manual',
    mixed: 'mixtos',
  }
  return LABELS[tees] ?? tees.charAt(0).toUpperCase() + tees.slice(1)
}

/**
 * "Cancha · Hoyos 10-18 · Tees Azul", omitiendo las partes vacías. Los hoyos, con la misma etiqueta que la ficha
 * (`etiquetaDeLosHoyos`): un torneo de 9 por el 10 tiene que decirlo, o los grupos van al tee equivocado.
 */
export function lineaCanchaHojaSalida(t: TorneoHojaSalida): string {
  return [
    t.course_name?.trim(),
    t.hole_count ? etiquetaDeLosHoyos(t) : null,
    t.tees ? `Tees ${displayTees(t.tees)}` : null,
  ].filter(Boolean).join(' · ')
}

/** Fecha del torneo en español de Chile; `conAnio` para la impresión y el texto compartido. */
export function fechaHojaSalida(dateStart: string, conAnio: boolean): string {
  return fechaEnPalabras(dateStart, conAnio) ?? dateStart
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
const COLUMNAS_JUGADOR = 'id, player_name, handicap_at_registration, profiles(name, indice)'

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

/** El título de los inscritos que nadie puso en un grupo (así los llama también el panel). */
export const TITULO_SIN_GRUPO = 'Sin grupo'
/** El título de los que no juegan la primera ronda de la llave: no les falta grupo, pasan directo. */
export const TITULO_CON_BYE = 'Pasan con bye'

/** Los cruces de la llave: la base solo los entrega al servidor, así que se leen por su ruta. Un fallo LANZA. */
async function pedirCrucesDeLaLlave(slug: string): Promise<readonly CruceConGrupo[]> {
  const res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/llave`, { cache: 'no-store' })
  const cuerpo = (await res.json().catch(() => ({}))) as { filas?: CruceConGrupo[] }
  if (!res.ok || !Array.isArray(cuerpo.filas)) throw new Error(`hoja de salida: no se leyó la llave (${res.status})`)
  return cuerpo.filas
}

/**
 * Torneo + grupos de salida. `null` si el torneo no existe. Sin nadie en un grupo: todos los aprobados.
 * Quién sale es la misma regla de «Iniciar torneo» (`integrantes-de-los-grupos.ts`): solo aprobados (el retirado puede
 * seguir en su grupo con el torneo iniciado, `desinscribir.ts`) y sin grupos vacíos. Los aprobados que no están en
 * ningún grupo van al final, en «Sin grupo»: el que se inscribe después de armarlos no puede faltar sin que se note.
 * Con llave, los que pasan con bye van aparte.
 * Un error de la base (red, RLS, timeout) LANZA: no se confunde con "no existe" ni con "sin grupos",
 * que en el tee harían que el organizador comparta una hoja vacía o equivocada.
 */
export async function cargarHojaSalida(
  supabase: SupabaseClient,
  slug: string,
  leerCruces: (slug: string) => Promise<readonly CruceConGrupo[]> = pedirCrucesDeLaLlave,
): Promise<{ tournament: TorneoHojaSalida; groups: GrupoHojaSalida[] } | null> {
  const { data: t, error: errT } = await leerConColumnaOpcional(
    (columnas) => supabase.from('tournaments').select(columnas).eq('slug', slug).single(),
    'id, name, course_name, date_start, tees, hole_count, hoyo_inicio, format, formato_juego, courses(nombre, loop_nombre)',
    // Al promover, el código llega antes que la migración: sin la columna no hay llaves, y la hoja carga igual.
    'bracket_mode',
  )
  // PGRST116 = `.single()` sin filas: el torneo no existe.
  if (errT && errT.code !== 'PGRST116') throw errT
  if (!t) return null

  const row = t as unknown as Fila
  const course = row.courses as { nombre: string; loop_nombre?: string | null } | null
  const tournament: TorneoHojaSalida = {
    name: row.name as string,
    course_name: (course?.nombre ? getCourseDisplayName(course) : null) || (row.course_name as string | null) || null,
    date_start: row.date_start as string | null,
    tees: row.tees as string,
    hole_count: row.hole_count as number,
    hoyo_inicio: (row.hoyo_inicio as number | null) ?? null,
    format: (row.format as string | null) ?? null,
    formato_juego: (row.formato_juego as string | null) ?? null,
  }

  const [{ data: tGroups, error: errG }, { data: inscritos, error: errP }, llave] = await Promise.all([
    supabase
      .from('tournament_groups')
      .select(`name, tee_time, tournament_group_players(player_id, players(${COLUMNAS_JUGADOR}))`)
      .eq('tournament_id', row.id)
      // El orden del panel (orden-de-grupos.ts): `sort_order` puede repetirse, el id desempata.
      .order('sort_order')
      .order('id'),
    supabase
      .from('players')
      .select(COLUMNAS_JUGADOR)
      .eq('tournament_id', row.id)
      .eq('status', INSCRITO_APROBADO_STATUS)
      .order('created_at')
      .order('id'),
    juegaConLlave(row.bracket_mode as string | null) ? leerCruces(slug).then((cruces) => ({ cruces })) : undefined,
  ])
  if (errG) throw errG
  if (errP) throw errP

  const aprobados = (inscritos ?? []) as Array<Fila & { id: string }>
  const grupos = conJugadores(soloAprobados(
    ((tGroups ?? []) as Fila[]).map((g) => ({
      name: g.name as string,
      tee_time: g.tee_time as string | null,
      players: ((g.tournament_group_players as Fila[]) || []) as Array<Fila & { player_id: string }>,
    })),
    aprobados,
  ))
  if (grupos.length === 0) return { tournament, groups: grupoDeInscritos('Todos los jugadores', aprobados) }

  // Con la llave andando, quien pasó con bye ya tiene su grupo de la ronda 2: sale ahí y no aparte.
  const sinGrupo = jugadoresSinGrupo(aprobados, grupos)
  const faltan = aprobadosQueSalen(sinGrupo, llave)
  return {
    tournament,
    groups: [
      ...grupos.map((g) => ({ ...g, players: g.players.map((gp) => jugadorDe(gp.players)) })),
      ...grupoDeInscritos(TITULO_SIN_GRUPO, faltan),
      ...grupoDeInscritos(TITULO_CON_BYE, sinGrupo.filter((p) => !faltan.includes(p))),
    ],
  }
}

/** Inscritos sin hora ni grupo, bajo un título; vacío si no hay ninguno. */
function grupoDeInscritos(name: string, inscritos: Fila[]): GrupoHojaSalida[] {
  return inscritos.length > 0 ? [{ name, tee_time: null, players: inscritos.map(jugadorDe) }] : []
}

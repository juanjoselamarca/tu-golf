// src/lib/data/tournaments/capitanes-de-copa.ts
//
// Capitán de cada equipo de la copa (inbox 10-dic-2026): UNA persona por equipo, `categories.capitan_player_id`
// (migración 20261210120000). Reemplaza la marca por match `tournament_groups.es_capitanes`, que pintaba la C junto a
// los dos jugadores de cada match marcado. La guarda `capitan_de_equipo_guard` exige que el capitán sea un inscrito de
// ese equipo (HINT `capitan_fuera_del_equipo`).
//
// Mientras la migración espera aprobación, leer cae a «sin capitanes» (42703 / PGRST204) y escribir responde
// `sin_columna` (la ruta, 503).

import type { SupabaseClient } from '@supabase/supabase-js'
import { inscritoAprobado } from '@/golf/tournament-status'
import { resolveLegacyPlayerName } from '@/golf/leaderboard/board-rules'

type Cliente = Pick<SupabaseClient, 'from'>

/** ¿Falta la columna del capitán (migración sin aplicar)? */
function sinColumnaDeCapitan(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? ''
  return code === '42703' || code === 'PGRST204'
}

/**
 * Capitán designado de cada equipo del torneo: categoría → inscrito (players.id). Sin la columna, un mapa vacío (la
 * copa se ve sin la C). Otro error LANZA, como el resto de la copa.
 */
export async function leerCapitanesDeLaCopa(supabase: Cliente, torneoId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('categories').select('id, capitan_player_id').eq('tournament_id', torneoId)
  if (error) {
    if (sinColumnaDeCapitan(error)) return new Map()
    throw error
  }
  return new Map(
    ((data ?? []) as Array<{ id: string; capitan_player_id: string | null }>)
      .flatMap((c) => (c.capitan_player_id ? [[c.id, c.capitan_player_id] as const] : [])),
  )
}

/**
 * ¿Este inscrito es el capitán de su equipo? Compara con su categoría ACTUAL: si lo cambiaron de equipo tras
 * designarlo, ya no es capitán de ninguno (el organizador designa otro).
 */
export function esCapitanDeSuEquipo(
  capitanes: ReadonlyMap<string, string>,
  playerId: string | null | undefined,
  categoriaId: string | null | undefined,
): boolean {
  return !!playerId && !!categoriaId && capitanes.get(categoriaId) === playerId
}

/** Un equipo de la copa para el panel del organizador: sus jugadores (inscritos aprobados, más el capitán) y su capitán. */
export interface EquipoConCapitan {
  id: string
  nombre: string
  capitanId: string | null
  jugadores: Array<{ id: string; nombre: string }>
}

/**
 * Los equipos (categorías) del torneo con sus jugadores y su capitán, para el panel. `disponible: false` = la migración
 * no está aplicada (sin capitán y no se puede designar). Otro error LANZA.
 */
export async function leerEquiposConCapitan(
  supabase: Cliente,
  torneoId: string,
): Promise<{ equipos: EquipoConCapitan[]; disponible: boolean }> {
  const [cats, inscritos] = await Promise.all([
    supabase.from('categories').select('id, name, capitan_player_id').eq('tournament_id', torneoId),
    // El nombre, como en el tablero (`resolveLegacyPlayerName`): perfil → nombre de inscripción. Solo `player_name`
    // dejaba en blanco a todo inscrito con cuenta (el invitado es el único que lo trae); el panel es de una sesión
    // autenticada, que sí lee `profiles`.
    supabase.from('players').select('id, player_name, category_id, status, profiles(name)').eq('tournament_id', torneoId),
  ])
  if (inscritos.error) throw inscritos.error
  let disponible = true
  let filas = cats.data as Array<{ id: string; name: string; capitan_player_id?: string | null }> | null
  if (cats.error) {
    if (!sinColumnaDeCapitan(cats.error)) throw cats.error
    disponible = false
    const sinColumna = await supabase.from('categories').select('id, name').eq('tournament_id', torneoId)
    if (sinColumna.error) throw sinColumna.error
    filas = sinColumna.data as Array<{ id: string; name: string }>
  }
  const jugadores = (inscritos.data ?? []) as unknown as Array<{
    id: string; player_name: string | null; category_id: string | null; status: string | null; profiles: { name: string | null } | null
  }>
  // El orden de los lados de la copa (`ladosDeLaCopa`: por nombre), el mismo del tablero.
  const ordenadas = [...(filas ?? [])].sort((x, y) => x.name.localeCompare(y.name, 'es'))
  const capitanes = new Map(
    (filas ?? []).flatMap((c) => (c.capitan_player_id ? [[c.id, c.capitan_player_id] as const] : [])),
  )
  const equipos = ordenadas.map((c) => {
    // Mismo predicado que el tablero (`esCapitanDeSuEquipo`: designado y en la categoría ACTUAL), sin filtrar por estado
    // de inscripción: si el tablero muestra la C, el panel muestra al mismo capitán. Si lo cambiaron de equipo, no hay.
    const capitan = jugadores.find((p) => p.category_id === c.id && esCapitanDeSuEquipo(capitanes, p.id, p.category_id))
    const delEquipo = jugadores
      .filter((p) => p.category_id === c.id && (inscritoAprobado(p.status) || p.id === capitan?.id))
      .map((p) => ({ id: p.id, nombre: resolveLegacyPlayerName(p) }))
      .sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'))
    return { id: c.id, nombre: c.name, capitanId: capitan?.id ?? null, jugadores: delEquipo }
  })
  return { equipos, disponible }
}

export type ResultadoDeCapitan = { ok: true } | { ok: false; motivo: 'sin_columna' | 'fuera_del_equipo' | 'no_encontrado' }

/**
 * Designa (o quita, con `playerId` null) el capitán de un equipo con el cliente del organizador (la RLS «Organizador
 * gestiona categorias» lo limita a sus torneos). Otro error LANZA.
 */
export async function escribirCapitanDeEquipo(
  supabase: Cliente,
  torneoId: string,
  categoriaId: string,
  playerId: string | null,
): Promise<ResultadoDeCapitan> {
  const { data, error } = await supabase
    .from('categories')
    .update({ capitan_player_id: playerId })
    .eq('id', categoriaId)
    .eq('tournament_id', torneoId)
    .select('id')
  if (error) {
    if (sinColumnaDeCapitan(error)) return { ok: false, motivo: 'sin_columna' }
    const e = error as { code?: string; hint?: string }
    if (e.code === 'P0001' && e.hint === 'capitan_fuera_del_equipo') return { ok: false, motivo: 'fuera_del_equipo' }
    throw error
  }
  if ((data ?? []).length === 0) return { ok: false, motivo: 'no_encontrado' }
  return { ok: true }
}

/** Lo que responde la ruta a cada rechazo (copy para el organizador). */
export const MENSAJE_CAPITAN = {
  sin_columna: 'Los capitanes todavía no están disponibles. Intenta en unos minutos.',
  fuera_del_equipo: 'Ese jugador ya no está en el equipo. Recarga la página.',
  no_encontrado: 'Ese equipo ya no existe. Recarga la página.',
} as const

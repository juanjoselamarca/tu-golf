// src/lib/data/panel-del-evento.ts
//
// Lectura del panel del evento del organizador (`/organizador/evento/[slug]`): el evento de dos formatos con sus dos
// torneos y, de cada uno, lo que ya está preparado (inscritos, grupos o matches armados, anotadores). Reusa la lectura
// de la portada (`fetchPortadaPorSlug`) y la de grupos (`listGroups`): no hay un segundo SELECT de cada cosa.
// Las reglas de qué se muestra viven en `src/app/organizador/evento/[slug]/resumen-del-torneo.ts`.

import type { SupabaseClient } from '@supabase/supabase-js'
import { inscritoAprobado } from '@/golf/tournament-status'
import { canchaDelTorneo, fetchPortadaPorSlug, type TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'
import { listGroups, type GroupRow } from '@/lib/data/tournaments/groups'

/** Lo armado de un torneo, contado igual que el inicio: solo los grupos con jugadores son salidas. */
export interface PreparacionDelTorneo {
  /** Inscritos aprobados (`inscritoAprobado`, el mismo criterio que `contarInscritos`). */
  inscritos: number
  /** Grupos (o matches) con al menos un jugador. */
  grupos: number
  /** De esos grupos, cuántos tienen anotador asignado. */
  conAnotador: number
  /** Inscritos aprobados que todavía no están en ningún grupo. */
  sinGrupo: number
}

export interface TorneoDelPanelDelEvento extends Pick<TorneoDelEvento, 'id' | 'slug' | 'name' | 'status' | 'formato_juego' | 'modo_juego' | 'hole_count' | 'hoyo_inicio' | 'total_rounds' | 'date_start' | 'organizer_id'> {
  cancha: string | null
  /** null = no se pudo leer lo armado: la tarjeta lo dice en vez de mostrar ceros. */
  preparacion: PreparacionDelTorneo | null
}

export interface PanelDelEvento {
  id: string
  slug: string
  nombre: string
  /** En el orden de la portada: arriba, abajo. */
  torneos: readonly [TorneoDelPanelDelEvento, TorneoDelPanelDelEvento]
}

/** Cuenta lo armado de un torneo. Puro: lo prueban los tests sin base. */
export function contarPreparacion(
  jugadores: ReadonlyArray<{ id: string; status: string | null }>,
  grupos: ReadonlyArray<Pick<GroupRow, 'anotador_user_id' | 'tournament_group_players'>>,
): PreparacionDelTorneo {
  const aprobados = jugadores.filter((j) => inscritoAprobado(j.status))
  const conJugadores = grupos.filter((g) => (g.tournament_group_players ?? []).some((m) => m.player_id))
  const ubicados = new Set(conJugadores.flatMap((g) => (g.tournament_group_players ?? []).map((m) => m.player_id).filter(Boolean)))
  return {
    inscritos: aprobados.length,
    grupos: conJugadores.length,
    conAnotador: conJugadores.filter((g) => !!g.anotador_user_id).length,
    sinGrupo: aprobados.filter((j) => !ubicados.has(j.id)).length,
  }
}

async function leerPreparacion(supabase: SupabaseClient, torneoId: string): Promise<PreparacionDelTorneo> {
  const [jugadores, grupos] = await Promise.all([
    supabase.from('players').select('id, status').eq('tournament_id', torneoId),
    listGroups(supabase, torneoId),
  ])
  if (jugadores.error) throw new Error(jugadores.error.message)
  return contarPreparacion((jugadores.data ?? []) as Array<{ id: string; status: string | null }>, grupos)
}

function torneoDelPanel(t: TorneoDelEvento, preparacion: PreparacionDelTorneo | null): TorneoDelPanelDelEvento {
  return {
    id: t.id, slug: t.slug, name: t.name, status: t.status, formato_juego: t.formato_juego, modo_juego: t.modo_juego, hole_count: t.hole_count,
    hoyo_inicio: t.hoyo_inicio, total_rounds: t.total_rounds ?? null, date_start: t.date_start, organizer_id: t.organizer_id,
    cancha: canchaDelTorneo(t), preparacion,
  }
}

/**
 * El panel del evento por su slug, con lo que el organizador puede leer (RLS). `null` = no existe o no es visible. Un
 * error leyendo el evento lanza (la página muestra «Reintentar», nunca «no existe»); un error leyendo lo armado de un
 * torneo deja ese torneo sin conteos (`preparacion: null`) y se reporta arriba.
 */
export async function fetchPanelDelEvento(
  supabase: SupabaseClient,
  slug: string,
  alFallarLaPreparacion?: (error: unknown, torneoId: string) => void,
): Promise<PanelDelEvento | null> {
  const evento = await fetchPortadaPorSlug(supabase, slug)
  if (!evento) return null
  const preparar = (t: TorneoDelEvento) => leerPreparacion(supabase, t.id).catch((error: unknown) => {
    alFallarLaPreparacion?.(error, t.id)
    return null
  })
  const [p1, p2] = await Promise.all([preparar(evento.primero), preparar(evento.segundo)])
  return {
    id: evento.id,
    slug: evento.slug,
    nombre: evento.nombre,
    torneos: [torneoDelPanel(evento.primero, p1), torneoDelPanel(evento.segundo, p2)],
  }
}

// src/lib/data/panel-del-evento.ts
//
// Lectura del panel del evento del organizador (`/organizador/evento/[slug]`): el evento de dos formatos con sus dos
// torneos y, de cada uno, lo que ya está preparado (inscritos, grupos o matches armados, anotadores). Reusa la lectura
// de la portada (`fetchPortadaPorSlug`) y la de grupos (`listGroups`): no hay un segundo SELECT de cada cosa.
// Las reglas de qué se muestra viven en `src/app/organizador/evento/[slug]/resumen-del-torneo.ts`.

import type { SupabaseClient } from '@supabase/supabase-js'
import { isMatchPlayFormat } from '@/golf/formats'
import { inscritoAprobado } from '@/golf/tournament-status'
import { soloAprobados } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { conJugadores, jugadoresSinGrupo, matchCompleto } from '@/lib/data/tournaments/integrantes-de-los-grupos'
import { canchaDelTorneo, fetchPortadaPorSlug, type EventoDosFormatos, type TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'
import { leerValoresDeLaCopa } from '@/lib/data/tournaments/valor-en-copa'
import { listGroups, type GroupRow } from '@/lib/data/tournaments/groups'
import { esTablaAusente } from '@/lib/data/pg-errors'

/**
 * Lo armado de un torneo, contado igual que la hoja «Revisar e iniciar»: solo cuentan los inscritos aprobados
 * (`soloAprobados`) y solo los grupos con alguno de ellos son salidas.
 */
export interface PreparacionDelTorneo {
  /** Inscritos aprobados (`inscritoAprobado`, el mismo criterio que `contarInscritos`). */
  inscritos: number
  /** Grupos con al menos un jugador; en match play, solo los matches completos (`matchCompleto`). */
  grupos: number
  /** Match play: matches con jugadores que no están completos (el inicio los rechaza). 0 en el resto. */
  incompletos: number
  /** De los grupos contados en `grupos`, cuántos tienen anotador asignado. */
  conAnotador: number
  /** Inscritos aprobados que todavía no están en ningún grupo. */
  sinGrupo: number
  /** Match play: cuántos matches valen más de 1 en la copa, por valor («1 match ×2»). Vacío si todos valen 1. */
  conValor?: ReadonlyArray<{ valor: number; matches: number }>
}

export interface TorneoDelPanelDelEvento extends Pick<TorneoDelEvento, 'id' | 'slug' | 'name' | 'status' | 'formato_juego' | 'format' | 'modo_juego' | 'hole_count' | 'hoyo_inicio' | 'total_rounds' | 'date_start' | 'organizer_id'> {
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
  /** El evento como lo ve la portada: el panel ES la portada con otros botones (variante B, Juanjo 10-dic). */
  portada: EventoDosFormatos
}

/** Cuenta lo armado de un torneo. Puro: lo prueban los tests sin base. */
export function contarPreparacion(
  jugadores: ReadonlyArray<{ id: string; status: string | null }>,
  grupos: ReadonlyArray<Pick<GroupRow, 'anotador_user_id' | 'tournament_group_players'>>,
  formatoJuego: string | null | undefined,
): PreparacionDelTorneo {
  const aprobados = jugadores.filter((j) => inscritoAprobado(j.status))
  // La misma forma que la hoja de inicio: los grupos con solo sus integrantes aprobados.
  const conAprobados = conJugadores(soloAprobados(
    grupos.map((g) => ({
      name: '', ronda_libre_id: null, anotador_user_id: g.anotador_user_id,
      players: (g.tournament_group_players ?? []).filter((m) => m.player_id).map((m) => ({ player_id: m.player_id })),
    })),
    aprobados,
  ))
  const esMatchPlay = isMatchPlayFormat(formatoJuego)
  const armados = esMatchPlay ? conAprobados.filter(matchCompleto) : conAprobados
  return {
    inscritos: aprobados.length,
    grupos: armados.length,
    incompletos: conAprobados.length - armados.length,
    conAnotador: armados.filter((g) => !!g.anotador_user_id).length,
    sinGrupo: jugadoresSinGrupo(aprobados, conAprobados).length,
  }
}

async function leerPreparacion(
  supabase: SupabaseClient,
  torneoId: string,
  formatoJuego: string | null | undefined,
  alFallar?: (error: unknown, torneoId: string) => void,
): Promise<PreparacionDelTorneo> {
  // El valor de los matches es un detalle de la línea («1 match ×2»): si no se puede leer, se reporta y la preparación
  // sigue (sin ella, el Ryder perdería «Iniciar torneo» por un dato decorativo).
  const valoresDeLaCopa = isMatchPlayFormat(formatoJuego)
    ? leerValoresDeLaCopa(supabase, torneoId).catch((error: unknown) => { alFallar?.(error, torneoId); return null })
    : Promise.resolve(new Map<string, { valor: number }>())
  const [jugadores, grupos, valores] = await Promise.all([
    supabase.from('players').select('id, status').eq('tournament_id', torneoId),
    listGroups(supabase, torneoId),
    valoresDeLaCopa,
  ])
  if (jugadores.error) throw new Error(jugadores.error.message)
  const preparacion = contarPreparacion((jugadores.data ?? []) as Array<{ id: string; status: string | null }>, grupos, formatoJuego)
  return valores ? { ...preparacion, conValor: matchesConValor([...valores.values()]) } : preparacion
}

/** Cuántos matches valen más de 1, por valor, de menor a mayor. Puro. */
export function matchesConValor(valores: ReadonlyArray<{ valor: number }>): Array<{ valor: number; matches: number }> {
  const porValor = new Map<number, number>()
  for (const { valor } of valores) if (valor > 1) porValor.set(valor, (porValor.get(valor) ?? 0) + 1)
  return [...porValor.entries()].sort(([a], [b]) => a - b).map(([valor, matches]) => ({ valor, matches }))
}

function torneoDelPanel(t: TorneoDelEvento, preparacion: PreparacionDelTorneo | null): TorneoDelPanelDelEvento {
  return {
    id: t.id, slug: t.slug, name: t.name, status: t.status, formato_juego: t.formato_juego, format: t.format, modo_juego: t.modo_juego, hole_count: t.hole_count,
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
  const preparar = (t: TorneoDelEvento) => leerPreparacion(supabase, t.id, t.formato_juego, alFallarLaPreparacion).catch((error: unknown) => {
    alFallarLaPreparacion?.(error, t.id)
    return null
  })
  const [p1, p2] = await Promise.all([preparar(evento.primero), preparar(evento.segundo)])
  return {
    id: evento.id,
    slug: evento.slug,
    nombre: evento.nombre,
    torneos: [torneoDelPanel(evento.primero, p1), torneoDelPanel(evento.segundo, p2)],
    portada: evento,
  }
}

/** Un torneo del evento que el organizador sí puede abrir, cuando el panel completo no se puede armar. */
export interface TorneoConocidoDelEvento {
  id: string
  slug: string
  name: string
}

/** Lo que se sabe de un evento cuyo panel no se pudo armar: su nombre (si se ve) y los torneos que sí se leen. */
export interface EventoSinPanel {
  nombre: string | null
  torneos: TorneoConocidoDelEvento[]
}

/**
 * Cuando `fetchPanelDelEvento` da `null` (un torneo no llegó, o el evento ya no se ve): el nombre y los torneos del
 * evento que el organizador sí puede leer (RLS), en el orden de la portada, para que la página ofrezca entrar a cada uno
 * en vez de devolverlo a Mis torneos (que lo traería de vuelta acá). Un error de la base lanza (la página: Reintentar).
 */
export async function fetchEventoSinPanel(supabase: SupabaseClient, slug: string): Promise<EventoSinPanel> {
  const { data, error } = await supabase
    .from('torneos_dos_formatos')
    .select('nombre, torneo_primero, torneo_segundo')
    .eq('slug', slug)
    .maybeSingle()
  if (esTablaAusente(error)) return { nombre: null, torneos: [] }
  if (error) throw new Error(error.message)
  const fila = data as { nombre: string; torneo_primero: string; torneo_segundo: string } | null
  if (!fila) return { nombre: null, torneos: [] }
  const ids = [fila.torneo_primero, fila.torneo_segundo]
  const torneos = await supabase.from('tournaments').select('id, slug, name').in('id', ids)
  if (torneos.error) throw new Error(torneos.error.message)
  const leidos = (torneos.data ?? []) as TorneoConocidoDelEvento[]
  return {
    nombre: fila.nombre,
    torneos: ids.map((id) => leidos.find((t) => t.id === id)).filter((t): t is TorneoConocidoDelEvento => t != null),
  }
}

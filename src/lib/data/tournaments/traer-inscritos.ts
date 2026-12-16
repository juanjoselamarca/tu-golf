// src/lib/data/tournaments/traer-inscritos.ts
//
// Los torneos del organizador de los que se pueden traer los inscritos al que está preparando: el otro de su evento
// (primero) y los últimos que tuvieron jugadores. Solo lectura: traerlos es el alta de siempre, uno por uno.

import type { SupabaseClient } from '@supabase/supabase-js'
import { esModoHcpWhs } from '@/golf/core/compute-player-course-hcp'
import { inscritoAprobado } from '@/golf/tournament-status'
import { fetchOtroTorneoDelEvento } from '@/lib/data/torneos-dos-formatos'
import { nombreDelInscrito } from './motivo-para-no-iniciar'
import { ownedOrMemberFilter } from './access'

export interface JugadorParaTraer {
  nombre: string
  /** Con cuenta: entra con ella y su índice sale de su perfil. null = invitado. */
  userId: string | null
  /** Solo del invitado. null si no tenía, o si el número de ese torneo no significa lo mismo en este. */
  hcp: number | null
  /** Solo si los dos torneos son en la misma cancha. */
  teeId: string | null
  /** Tenía un hándicap que en este torneo no vale: entra sin él y hay que decirlo. */
  pierdeHcp: boolean
  categoria: string | null
}

export interface TorneoParaTraer {
  id: string
  nombre: string
  delEvento: boolean
  jugadores: JugadorParaTraer[]
}

/** El torneo que se prepara: con qué comparar el número y el tee de los que se traen. */
export interface TorneoDestino {
  id: string
  course_id: string | null
  hcp_calc_mode?: string | null
}

interface FilaDeInscrito {
  user_id: string | null
  player_name: string | null
  handicap_at_registration: number | string | null
  status: string | null
  tee_id: string | null
  created_at: string | null
  profiles: { name: string } | null
  categories: { name: string | null } | null
}

export interface FilaDeTorneo {
  id: string
  name: string | null
  course_id: string | null
  hcp_calc_mode: string | null
  players: FilaDeInscrito[] | null
}

const ES_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const SELECT =
  'id, name, course_id, hcp_calc_mode, players(user_id, player_name, handicap_at_registration, status, tee_id, created_at, profiles(name), categories(name))'
/** Cuántos torneos se revisan y cuántos se ofrecen: elegir entre más de tres ya es buscar. */
const TORNEOS_A_REVISAR = 8
const TORNEOS_A_OFRECER = 3

/** Lo que se puede llevar de un torneo a otro. Sin los retirados ni los que no tienen nombre. */
export function torneoParaTraer(t: FilaDeTorneo, destino: TorneoDestino, delEvento: boolean): TorneoParaTraer {
  const mismaCancha = t.course_id != null && t.course_id === destino.course_id
  const whs = esModoHcpWhs(t.hcp_calc_mode)
  // Un índice vale en cualquier cancha; un hándicap ya convertido, solo en la suya.
  const mismoNumero = whs === esModoHcpWhs(destino.hcp_calc_mode) && (whs || mismaCancha)
  const tieneHcpPropio = (p: FilaDeInscrito) => p.user_id == null && p.handicap_at_registration != null
  const jugadores = [...(t.players ?? [])]
    .filter((p) => inscritoAprobado(p.status))
    .sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''))
    .map((p) => ({
      nombre: nombreDelInscrito(p, '').trim(),
      userId: p.user_id,
      hcp: tieneHcpPropio(p) && mismoNumero ? Number(p.handicap_at_registration) : null,
      teeId: mismaCancha ? p.tee_id : null,
      pierdeHcp: tieneHcpPropio(p) && !mismoNumero,
      categoria: p.categories?.name ?? null,
    }))
    .filter((j) => j.nombre !== '')
  return { id: t.id, nombre: t.name?.trim() || 'Torneo sin nombre', delEvento, jugadores }
}

/** `repite`: el torneo del que este se duplicó (viene de la URL: se lee con los mismos permisos que los demás). Lanza si la consulta falla: quien llama decide (el panel se abre igual, sin ofrecerlos). */
export async function fetchTorneosParaTraer(supabase: SupabaseClient, destino: TorneoDestino, userId: string, repite?: string | null): Promise<TorneoParaTraer[]> {
  const [suyos, otroDelEvento] = await Promise.all([
    ownedOrMemberFilter(supabase, userId, ['id']),
    fetchOtroTorneoDelEvento(supabase, destino.id),
  ])
  const primero = otroDelEvento ?? (typeof repite === 'string' && ES_UUID.test(repite) && repite !== destino.id ? repite : null)
  const leer = () => supabase.from('tournaments').select(SELECT).or(suyos)
  const [recientes, pedido] = await Promise.all([
    leer().neq('id', destino.id).eq('es_demo', false)
      .order('date_start', { ascending: false, nullsFirst: false }).order('id').limit(TORNEOS_A_REVISAR),
    primero ? leer().eq('id', primero) : null,
  ])
  const error = recientes.error ?? pedido?.error
  if (error) throw new Error(error.message)
  const filas = [
    ...((pedido?.data ?? []) as unknown as FilaDeTorneo[]),
    ...((recientes.data ?? []) as unknown as FilaDeTorneo[]).filter((t) => t.id !== primero),
  ]
  return filas
    .map((t) => torneoParaTraer(t, destino, t.id === otroDelEvento))
    .filter((t) => t.jugadores.length > 0)
    .slice(0, TORNEOS_A_OFRECER)
}

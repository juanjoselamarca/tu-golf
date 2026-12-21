// src/lib/data/tournaments/anotador-del-inscrito.ts
//
// ¿Quien llama anota la tarjeta de estos inscritos? Lo usa el retiro (WD) desde el scorer de torneo (LB Open, frente
// D2): además del organizador y del propio jugador (#813), el anotador de la tarjeta puede marcar «Se retiró» y
// deshacerlo. Anota la tarjeta de un inscrito quien:
// - lleva la ronda de su grupo (`anotaLaRonda`: modo admin con `admin_user_id`, el anotador único de #941), o
// - es el anotador designado del grupo (`tournament_groups.anotador_user_id`), o
// - anota el equipo del inscrito (`ronda_equipos.anotador_user_id`, un celular por equipo).
// Y siempre con la ronda de la tarjeta EN CURSO: el anotador de una tarjeta ya finalizada no retira ni deshace (el
// organizador sigue pudiendo, por su propio camino).
// Se lee con el cliente de servicio: la decisión es del servidor, nunca del cliente.

import type { SupabaseClient } from '@supabase/supabase-js'
import { anotaLaRonda } from '@/golf/ronda-libre/permisos'
import { RONDA_EN_CURSO } from '@/golf/ronda-libre/estado-ronda'

type Uno<T> = T | T[] | null

export interface FilaDelInscritoEnGrupo {
  player_id: string
  jugador_ronda_id: string | null
  tournament_groups: Uno<{
    tournament_id: string | null
    anotador_user_id: string | null
    rondas_libres: Uno<{ admin_mode: boolean | null; admin_user_id: string | null; estado: string | null }>
  }>
}

export interface FilaDeEquipoDelJugador {
  jugador_id: string
  ronda_equipos: Uno<{ anotador_user_id: string | null }>
}

const uno = <T>(v: Uno<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v)

/**
 * Decisión pura: `true` solo si `userId` anota la tarjeta de TODOS los `playerIds` del torneo. Un inscrito sin fila de
 * grupo, sin tarjeta, de otro torneo o con la ronda ya cerrada = no (nunca se amplía el permiso por un dato que falta).
 */
export function anotaTodasLasTarjetas(input: {
  tournamentId: string
  playerIds: readonly string[]
  userId: string
  filas: readonly FilaDelInscritoEnGrupo[]
  equipos: readonly FilaDeEquipoDelJugador[]
}): boolean {
  const { tournamentId, playerIds, userId } = input
  if (playerIds.length === 0) return false
  return playerIds.every(playerId => {
    const fila = input.filas.find(f => f.player_id === playerId)
    const grupo = fila ? uno(fila.tournament_groups) : null
    if (!fila?.jugador_ronda_id || !grupo || grupo.tournament_id !== tournamentId) return false
    const ronda = uno(grupo.rondas_libres)
    if (ronda?.estado !== RONDA_EN_CURSO) return false
    if (grupo.anotador_user_id === userId || anotaLaRonda(ronda, userId)) return true
    return input.equipos.some(e => e.jugador_id === fila.jugador_ronda_id && uno(e.ronda_equipos)?.anotador_user_id === userId)
  })
}

/** Lee lo mínimo y decide. Un error de la base se propaga (el llamador responde 503, no 403). */
export async function anotaLasTarjetasDeLosInscritos(
  svc: Pick<SupabaseClient, 'from'>,
  args: { tournamentId: string; playerIds: readonly string[]; userId: string },
): Promise<boolean> {
  if (args.playerIds.length === 0) return false
  const { data, error } = await svc
    .from('tournament_group_players')
    .select('player_id, jugador_ronda_id, tournament_groups(tournament_id, anotador_user_id, rondas_libres(admin_mode, admin_user_id, estado))')
    .in('player_id', [...args.playerIds])
  if (error) throw error
  const filas = (data ?? []) as unknown as FilaDelInscritoEnGrupo[]
  const tarjetas = filas.map(f => f.jugador_ronda_id).filter((id): id is string => !!id)
  let equipos: FilaDeEquipoDelJugador[] = []
  if (tarjetas.length > 0) {
    const res = await svc.from('ronda_equipo_jugadores').select('jugador_id, ronda_equipos(anotador_user_id)').in('jugador_id', tarjetas)
    if (res.error) throw res.error
    equipos = (res.data ?? []) as unknown as FilaDeEquipoDelJugador[]
  }
  return anotaTodasLasTarjetas({ ...args, filas, equipos })
}

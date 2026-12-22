// src/lib/data/tournaments/llave-en-vivo-lectura.ts
//
// La lectura de la llave del en vivo (`TorneoEnVivo.llave`): los cruces por el lector inyectado, los nombres de los
// inscritos y la tarjeta de cada match por jugarse. Lo arma `llaveEnVivoDesdeLosCruces` (`llave-en-vivo.ts`, puro).

import type { SupabaseClient } from '@supabase/supabase-js'
import { isMatchPlayFormat } from '@/golf/formats'
import { juegaConLlave, modoDeMatchPlayGuardado } from '@/lib/draft/modos-de-match-play'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import type { LeerNombresDePerfil } from '@/lib/data/nombres-de-perfil-lectura'
import { estadoSinTarjeta, llaveEnVivoDesdeLosCruces, type LeerCrucesDeLaLlave, type LlaveEnVivo } from './llave-en-vivo'
import { leerMatchDelGrupo, type MatchDelGrupo } from './match-del-grupo'
import { nombresFaltantes } from './leaderboard'
import { nombreDelInscrito } from './motivo-para-no-iniciar'

/** Lo que lee la llave del en vivo de la fila del torneo (`TorneoEnVivoRow`). */
interface TorneoDeLaLlave {
  id: string
  tournament_groups: ReadonlyArray<{
    id: string
    ronda_libre_id: string | null
    tournament_group_players: ReadonlyArray<{ player_id: string; jugador_ronda_id?: string | null }> | null
  }> | null
}

/**
 * Arma la llave del en vivo de un torneo con llave. null = la llave todavía no está armada. Un error al leer los
 * cruces, los inscritos o la tarjeta de un match LANZA (como la copa: la ruta responde 503 y el navegador conserva
 * lo último bueno; una llave con un match inventado sería un resultado incorrecto).
 */
export async function armarLlaveEnVivo(
  supabase: SupabaseClient,
  torneo: TorneoDeLaLlave,
  opciones: { leerCruces: LeerCrucesDeLaLlave; leerNombres: LeerNombresDePerfil; leerIndices: LeerIndicesDePerfil | null; conDetalle: boolean },
): Promise<LlaveEnVivo | null> {
  const cruces = await opciones.leerCruces(torneo.id)
  if (cruces.length === 0) return null

  const porJugarse = cruces.filter((c) => estadoSinTarjeta(c) == null && c.groupId)
  const grupoPorId = new Map((torneo.tournament_groups ?? []).map((g) => [g.id, g]))
  const conTarjeta = porJugarse.flatMap((c) => {
    const g = grupoPorId.get(c.groupId as string)
    return g?.ronda_libre_id ? [{ cruce: c, grupo: g, rondaId: g.ronda_libre_id }] : []
  })

  const [inscritos, codigos] = await Promise.all([
    leerNombresDeLosInscritos(supabase, torneo.id, opciones.leerNombres),
    leerCodigos(supabase, conTarjeta.map((t) => t.rondaId)),
  ])

  const matches = new Map<string, MatchDelGrupo>()
  await Promise.all(conTarjeta.map(async ({ cruce, grupo, rondaId }) => {
    const codigo = codigos.get(rondaId)
    if (!codigo) throw new Error(`llave: la tarjeta del grupo ${grupo.id} no tiene código`)
    const playerDeFila = new Map((grupo.tournament_group_players ?? []).flatMap((p) => (p.jugador_ronda_id ? [[p.jugador_ronda_id, p.player_id] as const] : [])))
    matches.set(grupo.id, await leerMatchDelGrupo(supabase, { codigo, playerDeFila }, opciones.leerIndices, cruce))
  }))

  return llaveEnVivoDesdeLosCruces({ cruces, nombres: inscritos, matches, conDetalle: opciones.conDetalle })
}

type OpcionesDeLaLlave = Parameters<typeof armarLlaveEnVivo>[2]

/**
 * La llave del en vivo, SOLO si el torneo es de match play con llave (`juegaConLlave` sobre `tournaments.bracket_mode`).
 * Cualquier otro torneo: null sin leer nada (sale idéntico a antes del PR 5a).
 */
export async function llaveDelTorneoEnVivo(
  supabase: SupabaseClient,
  torneo: TorneoDeLaLlave & { bracket_mode?: unknown },
  formato: string | null | undefined,
  opciones: OpcionesDeLaLlave,
): Promise<LlaveEnVivo | null> {
  if (!isMatchPlayFormat(formato) || !juegaConLlave(modoDeMatchPlayGuardado(torneo.bracket_mode))) return null
  return armarLlaveEnVivo(supabase, torneo, opciones)
}

/** `players.id` → nombre de todos los inscritos del torneo (los de la llave pueden estar retirados: no se filtran). */
async function leerNombresDeLosInscritos(
  supabase: SupabaseClient,
  torneoId: string,
  leerNombres: LeerNombresDePerfil,
): Promise<Map<string, string>> {
  const { data, error } = await supabase.from('players').select('id, user_id, player_name, profiles(name)').eq('tournament_id', torneoId)
  if (error) throw new Error(error.message)
  const filas = (data ?? []) as unknown as Array<{ id: string; user_id: string | null; player_name: string | null; profiles: { name: string | null } | null }>
  const deCuenta = await nombresFaltantes(filas, leerNombres)
  return new Map(filas.map((p) => [p.id, nombreDelInscrito({
    player_name: p.player_name,
    profiles: { name: p.profiles?.name?.trim() || (p.user_id ? deCuenta.get(p.user_id) : undefined) || '' },
  })]))
}

/** El código de cada tarjeta (abre la tarjeta: se usa para leerla y NO viaja en la llave). */
async function leerCodigos(supabase: SupabaseClient, rondaIds: readonly string[]): Promise<Map<string, string>> {
  if (rondaIds.length === 0) return new Map()
  const { data, error } = await supabase.from('rondas_libres').select('id, codigo').in('id', [...rondaIds])
  if (error) throw new Error(error.message)
  return new Map(((data ?? []) as Array<{ id: string; codigo: string }>).map((r) => [r.id, r.codigo]))
}

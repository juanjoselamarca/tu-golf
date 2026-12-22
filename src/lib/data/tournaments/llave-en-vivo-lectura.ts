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
import { leerMatchDelGrupo, tarjetasDeLosGrupos, type GrupoConTarjeta, type MatchDelGrupo, type TarjetaDelGrupo } from './match-del-grupo'
import { nombresFaltantes } from './leaderboard'
import { nombreDelInscrito } from './motivo-para-no-iniciar'

/** Lo que lee la llave del en vivo de la fila del torneo (`TorneoEnVivoRow`). */
interface TorneoDeLaLlave {
  id: string
  /**
   * Los grupos con sus enlaces, como vienen en la fila del en vivo (`TorneoEnVivoRow.tournament_groups`): la llave
   * abre la tarjeta de cada cruce desde acá y no relee `tournament_groups` (una ida menos por armado: live, neto, push).
   */
  tournament_groups: readonly GrupoConTarjeta[] | null
}

/** ¿El torneo se juega con llave? Match play con `bracket_mode` de llave. FUENTE ÚNICA del en vivo (llave y copa). */
export function torneoConLlave(formato: string | null | undefined, bracketMode: unknown): boolean {
  return isMatchPlayFormat(formato) && juegaConLlave(modoDeMatchPlayGuardado(bracketMode))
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

  // Solo los cruces por jugarse con su grupo: los decididos (bye, jugado, comité) no se leen de su tarjeta.
  const porJugarse = new Set(cruces.filter((c) => estadoSinTarjeta(c) == null && c.groupId).map((c) => c.groupId as string))
  const grupos = (torneo.tournament_groups ?? []).filter((g) => porJugarse.has(g.id))
  // Un cruce enlazado a un grupo que la fila no trae: la base está inconsistente. Lanza (nunca «sin empezar» en silencio).
  const faltante = [...porJugarse].find((id) => !grupos.some((g) => g.id === id))
  if (faltante) throw new Error(`llave: el grupo ${faltante} del cruce no está en el torneo`)
  const [inscritos, tarjetas] = await Promise.all([
    leerNombresDeLosInscritos(supabase, torneo.id, opciones.leerNombres),
    grupos.length > 0 ? tarjetasDeLosGrupos(supabase, grupos) : new Map<string, TarjetaDelGrupo>(),
  ])

  const matches = new Map<string, MatchDelGrupo>()
  await Promise.all([...tarjetas].map(async ([groupId, tarjeta]) => {
    matches.set(groupId, await leerMatchDelGrupo(supabase, tarjeta, opciones.leerIndices))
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
  if (!torneoConLlave(formato, torneo.bracket_mode)) return null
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

// src/lib/data/tournaments/ultima-ronda-cerrada.ts
//
// ¿Están cerradas todas las tarjetas de la última ronda del torneo? Habilita
// "Cerrar torneo" en el panel del organizador. Antes la consulta vivía en el
// hook `useTournamentLifecycle`. Corre con el client del navegador (RLS).

import type { SupabaseClient } from '@supabase/supabase-js'
import { esTarjetaCerrada } from '@/golf/tournament-rounds'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { juegaConTarjetasDeGrupo } from '@/golf/torneo/tarjeta-del-grupo'

/**
 * true si hay tarjetas y todas están cerradas; false si alguna sigue abierta o no hay tarjetas; null si no se pudo
 * leer (quien llama conserva lo que ya mostraba: un poll sin señal no apaga un botón que ya estaba visible).
 *
 * Dos caminos, los mismos que congela `closeTournament`:
 *  - Torneo con tarjetas de grupo (`juegaConTarjetasDeGrupo`): se anota y se finaliza en la `rondas_libres` de cada
 *    grupo; las `rounds` por jugador no se cierran nunca. Antes se miraban solo las `rounds` y «Cerrar torneo» no
 *    aparecía jamás (simulación LB Open 02-dic: 12/12 y 16/16 «en curso» con todas las tarjetas finalizadas).
 *    Una sola lectura con la tarjeta embebida, como `fetchTarjetasDeGrupo`.
 *  - Legacy por jugador: todas las `rounds` de la última `round_number` en 'closed' u 'official' (`esTarjetaCerrada`).
 */
export async function ultimaRondaCerrada(supabase: SupabaseClient, tournamentId: string): Promise<boolean | null> {
  const { data: grupos, error: gErr } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id, rondas_libres(estado)')
    .eq('tournament_id', tournamentId)
  if (gErr || !grupos) return null
  const filas = grupos as unknown as Array<{ ronda_libre_id: string | null; rondas_libres: { estado: string | null } | null }>
  if (juegaConTarjetasDeGrupo(filas)) {
    // Una tarjeta que no vino (fila ausente) cuenta como abierta: nunca habilitado de más.
    return filas.filter((g) => g.ronda_libre_id != null).every((g) => esRondaCerrada(g.rondas_libres?.estado ?? null))
  }

  const { data, error } = await supabase
    .from('rounds')
    .select('id, status, round_number')
    .eq('tournament_id', tournamentId)
  if (error || !data) return null
  if (data.length === 0) return false
  const rounds = data as Array<{ status: string; round_number: number | null }>
  const maxRound = Math.max(...rounds.map((r) => r.round_number || 1))
  const ultima = rounds.filter((r) => (r.round_number || 1) === maxRound)
  return ultima.length > 0 && ultima.every((r) => esTarjetaCerrada(r.status))
}

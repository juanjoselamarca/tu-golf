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
 * true si hay tarjetas y todas están cerradas. Sin tarjetas o si una consulta
 * falla: false (el botón queda deshabilitado, nunca habilitado de más).
 *
 * Dos caminos, los mismos que congela `closeTournament`:
 *  - Torneo con tarjetas de grupo (`juegaConTarjetasDeGrupo`): se anota y se
 *    finaliza en la `rondas_libres` de cada grupo; las `rounds` por jugador no
 *    se cierran nunca. Antes se miraban solo las `rounds` y «Cerrar torneo» no
 *    aparecía jamás (simulación LB Open 02-dic: 12/12 y 16/16 «en curso» con
 *    todas las tarjetas finalizadas).
 *  - Legacy por jugador: todas las `rounds` de la última `round_number` en
 *    'closed' u 'official' (`esTarjetaCerrada`).
 */
export async function ultimaRondaCerrada(supabase: SupabaseClient, tournamentId: string): Promise<boolean> {
  const { data: grupos, error: gErr } = await supabase
    .from('tournament_groups')
    .select('ronda_libre_id')
    .eq('tournament_id', tournamentId)
  if (gErr) return false
  const conTarjeta = ((grupos ?? []) as Array<{ ronda_libre_id: string | null }>)
  if (juegaConTarjetasDeGrupo(conTarjeta)) return tarjetasDeGrupoCerradas(supabase, conTarjeta)

  const { data, error } = await supabase
    .from('rounds')
    .select('id, status, round_number')
    .eq('tournament_id', tournamentId)
  if (error || !data || data.length === 0) return false
  const rounds = data as Array<{ status: string; round_number: number | null }>
  const maxRound = Math.max(...rounds.map((r) => r.round_number || 1))
  const ultima = rounds.filter((r) => (r.round_number || 1) === maxRound)
  return ultima.length > 0 && ultima.every((r) => esTarjetaCerrada(r.status))
}

/** Cada tarjeta de grupo finalizada (`esRondaCerrada`). Una que no se pudo leer cuenta como abierta. */
async function tarjetasDeGrupoCerradas(
  supabase: SupabaseClient,
  grupos: Array<{ ronda_libre_id: string | null }>,
): Promise<boolean> {
  const ids = [...new Set(grupos.map((g) => g.ronda_libre_id).filter((id): id is string => id != null))]
  const { data, error } = await supabase.from('rondas_libres').select('id, estado').in('id', ids)
  if (error || !data) return false
  const estados = new Map((data as Array<{ id: string; estado: string | null }>).map((r) => [r.id, r.estado]))
  return ids.every((id) => esRondaCerrada(estados.get(id)))
}

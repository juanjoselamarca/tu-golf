/**
 * src/lib/data/tournaments/tope-del-equipo-al-volver.ts
 *
 * Deshacer «Se retiró» con el torneo en juego: mientras el jugador estaba retirado, colocar pudo ocupar su lugar en
 * el equipo (cuenta solo a los aprobados). La RPC `deshacer_retiro` lo frena con `equipo_excede_su_tope`, el mismo
 * predicado de colocar; este módulo le da el tope, calculado igual que colocar (`politicaDeColocar` con el tamaño del
 * torneo y el trío del scramble de parejas). Los ids vuelven a su grupo: es el destino.
 *
 * null = sin tope que mirar: formato individual, sin grupo (la RPC responde sin_tarjeta en juego) o grupo sin tarjeta
 * (antes del inicio la RPC no mira cupos). Si los ids estuvieran en grupos distintos (la ruta manda la pareja, que
 * comparte grupo), se usa el tope del grupo del primero: el tamaño de equipo es uno por torneo; solo el trío varía.
 * Un error de lectura LANZA (la ruta responde 503, reintentable). También lanza, como colocar, si es formato de equipo,
 * el grupo tiene tarjeta y no hay política con tope: falla cerrado en vez de dejarlo volver sin mirar el equipo.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isTeamFormat, resolveFormatoJuego } from '@/golf/formats'
import { politicaDeColocar } from '@/golf/torneo/gestion-en-juego'
import { numeroONull } from './leer-colocar'
import { tamanoDelEquipoEnJuego, trioDelDestino } from './trio-en-juego'

export async function leerTopeDelEquipoAlVolver(
  svc: Pick<SupabaseClient, 'from'>,
  tournamentId: string,
  playerIds: string[],
): Promise<number | null> {
  const { data: torneo, error: tErr } = await svc
    .from('tournaments').select('id, format, formato_juego, team_config').eq('id', tournamentId).maybeSingle()
  if (tErr) throw tErr
  const t = torneo as { id: string; format: string | null; formato_juego: string | null; team_config: unknown } | null
  if (!t) return null
  const formato = resolveFormatoJuego(t)
  if (!isTeamFormat(formato)) return null

  const { data: enlaces, error: eErr } = await svc
    .from('tournament_group_players').select('group_id').in('player_id', playerIds)
  if (eErr) throw eErr
  const grupoId = ((enlaces ?? []) as Array<{ group_id: string }>)[0]?.group_id
  if (!grupoId) return null
  const { data: grupo, error: gErr } = await svc
    .from('tournament_groups').select('ronda_libre_id, handicap_comite').eq('id', grupoId).maybeSingle()
  if (gErr) throw gErr
  const g = grupo as { ronda_libre_id: string | null; handicap_comite: unknown } | null
  if (!g?.ronda_libre_id) return null

  // `trioDelDestino` suma 1 por el que entra sin estar aprobado; la pareja que vuelve entra entera.
  const conteo = await trioDelDestino(svc, t, grupoId, playerIds[0])
  const trio = conteo ? { ...conteo, aprobados: conteo.aprobados + playerIds.length - 1 } : null
  const politica = politicaDeColocar(formato, tamanoDelEquipoEnJuego(t.team_config, { handicapComite: numeroONull(g.handicap_comite) }, trio))
  // Falla cerrado, como colocar (`formato-desconocido`): formato de equipo con tarjeta y sin política no es «sin tope».
  const max = politica?.jugadores_por_equipo?.max
  if (max == null) throw new Error(`deshacer «Se retiró»: sin tope de equipo para el formato ${formato}`)
  return max
}

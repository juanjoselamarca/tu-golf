import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchInscripcionDelVisor, fetchScorerDeTarjetaDeGrupo } from '@/lib/data/tournaments/players'
import { jugadorFueraDelTorneo } from '@/golf/tournament-status'
import { captureError } from '@/lib/error-tracking'

/**
 * A dónde va el scorer legacy en un torneo que juega con tarjetas de grupo (acá no se anota: LB-11).
 *
 * Directo a la tarjeta del grupo SOLO con el mismo filtro que «Anotar mi score» de la ficha: hay sesión, la
 * inscripción de esa sesión es el jugador elegido y sigue en el torneo. En cualquier otro caso (invitado sin cuenta,
 * que la tarjeta de grupo mandaría a un login que no puede pasar; eligió el nombre de otro; retirado), a la ficha.
 * Si algo no se resuelve o falla, también a la ficha. Nunca lanza. LB Open 02-dic.
 */
export async function destinoTorneoPorGrupos(
  supabase: SupabaseClient, tournamentId: string, slug: string, elegido: string,
): Promise<string> {
  const ficha = `/torneo/${slug}`
  if (!elegido) return ficha
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return ficha
    const inscripcion = await fetchInscripcionDelVisor(supabase, tournamentId, user.id)
    if (!inscripcion || inscripcion.id !== elegido || jugadorFueraDelTorneo(inscripcion.status)) return ficha
    return (await fetchScorerDeTarjetaDeGrupo(supabase, tournamentId, elegido)) ?? ficha
  } catch (err) {
    void captureError(err, { context: 'torneo.score.tarjeta-de-grupo', meta: { slug } })
    return ficha
  }
}

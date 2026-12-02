import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchScorerDeTarjetaDeGrupo } from '@/lib/data/tournaments/players'
import { captureError } from '@/lib/error-tracking'

/**
 * A dónde va el scorer legacy en un torneo que juega con tarjetas de grupo (acá no se anota: LB-11). Con el jugador
 * ya elegido (esperaba el inicio en esta pantalla), directo a la tarjeta de su grupo; sin elegido, o si no se
 * resuelve o falla la lectura, a la ficha, donde «Anotar mi score» lo lleva (LB Open 02-dic). Nunca lanza.
 */
export async function destinoTorneoPorGrupos(
  supabase: SupabaseClient, tournamentId: string, slug: string, elegido: string,
): Promise<string> {
  const ficha = `/torneo/${slug}`
  if (!elegido) return ficha
  try {
    return (await fetchScorerDeTarjetaDeGrupo(supabase, tournamentId, elegido)) ?? ficha
  } catch (err) {
    void captureError(err, { context: 'torneo.score.tarjeta-de-grupo', meta: { slug } })
    return ficha
  }
}

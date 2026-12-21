import type { SupabaseClient } from '@supabase/supabase-js'
import { captureError } from '@/lib/error-tracking'
import { esFuncionInexistente } from '@/lib/data/funcion-inexistente'

/**
 * Asks the base whether the session account manages the round (`is_ronda_manager`, migration 20261207230000): the
 * creator, or an admin with 'play.run' in the tournament of the round's groups.
 *
 * Only the function missing (a base without that migration) degrades to `false`, the creator-only rule, and is
 * reported. Any other error throws (network, 5xx, an expired session, rate limits): the caller retries instead of
 * sending someone who may be scoring to the live view.
 */
export async function fetchIsRondaManager(supabase: Pick<SupabaseClient, 'rpc'>, rondaId: string): Promise<boolean> {
  const { data, error, status } = await supabase.rpc('is_ronda_manager', { p_ronda_id: rondaId })
  if (!error) return data === true
  if (!esFuncionInexistente(error)) throw new Error(`is_ronda_manager: ${error.code || status}`)
  void captureError(new Error(`is_ronda_manager: ${error.code}`), {
    context: 'ronda_manager.degraded',
    level: 'warning',
    meta: { rondaId },
  })
  return false
}

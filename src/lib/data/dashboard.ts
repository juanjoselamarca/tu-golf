/**
 * Capa de datos de /dashboard fuera de Mi Golf: el chequeo del onboarding (usuario sin rondas).
 * Mi Golf lee todo en `src/lib/data/mi-golf.ts` (`cargarMiGolf`). RLS-safe vía el cliente autenticado.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { OR_EXCLUDE_FEDEGOLF } from '@/lib/data/historical-rounds-filters'

// ─────────────────────────── ONBOARDING ───────────────────────────

/**
 * Lightweight check: does this user have ANY rounds (historical or libre)?
 * Used to decide if the onboarding wizard should show instead of the dashboard.
 * Two head-only count queries — fast and RLS-safe.
 */
export async function isNewUser(
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> {
  const [{ count: historicalCount }, { count: rondasCount }] = await Promise.all([
    supabase
      .from('historical_rounds')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', userId)
      .or(OR_EXCLUDE_FEDEGOLF),
    supabase
      .from('rondas_libres')
      .select('*', { count: 'exact', head: true })
      .eq('creador_id', userId),
  ])
  return (historicalCount ?? 0) === 0 && (rondasCount ?? 0) === 0
}

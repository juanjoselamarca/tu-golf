// ─── Capa de datos — quién anota una tarjeta de torneo (migración 20261201100000) ────────────────
//
// Única lectura del cliente del anotador vigente de una tarjeta: el scorer de grupo la sondea (`useAnotadorVigente`)
// para enterarse de que el organizador pasó la tarjeta a otro teléfono. Columnas que authenticated lee de
// `rondas_libres` (anon no ve `anotador_turno` ni `anotadores_previos`; el scorer de grupo siempre tiene sesión).
import type { SupabaseClient } from '@supabase/supabase-js'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_ANOTADOR_VIGENTE_MS } from '@/lib/red/plazos'

export interface AnotadorVigente {
  admin_mode: boolean | null
  admin_user_id: string | null
  anotador_turno: number
  anotadores_previos: string[]
}

/**
 * El anotador vigente de la ronda, o `null` si no se pudo leer (sin señal, plazo, error): quien llama conserva lo que
 * sabía y vuelve a intentar en el próximo sondeo.
 */
export async function leerAnotadorVigente(supabase: Pick<SupabaseClient, 'from'>, rondaId: string): Promise<AnotadorVigente | null> {
  try {
    const { data, error } = await conTimeout(
      supabase.from('rondas_libres').select('admin_mode, admin_user_id, anotador_turno, anotadores_previos').eq('id', rondaId).single(),
      PLAZO_ANOTADOR_VIGENTE_MS,
    )
    if (error || !data) return null
    const d = data as Partial<AnotadorVigente>
    return {
      admin_mode: d.admin_mode ?? null,
      admin_user_id: d.admin_user_id ?? null,
      anotador_turno: typeof d.anotador_turno === 'number' ? d.anotador_turno : 0,
      anotadores_previos: Array.isArray(d.anotadores_previos) ? d.anotadores_previos : [],
    }
  } catch {
    return null
  }
}

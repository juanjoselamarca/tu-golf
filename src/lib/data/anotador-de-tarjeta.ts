// ─── Capa de datos — quién anota una tarjeta de torneo (migración 20261201100000) ────────────────
//
// Única lectura del cliente del anotador vigente de una tarjeta: el scorer de grupo la sondea (`useAnotadorVigente`)
// para enterarse de que el organizador pasó la tarjeta a otro teléfono. Columnas que authenticated lee de
// `rondas_libres` (anon no ve `anotador_turno` ni `anotadores_previos`; el scorer de grupo siempre tiene sesión).
import type { SupabaseClient } from '@supabase/supabase-js'
import { conTimeout } from '@/lib/red/con-timeout'
import { PLAZO_ANOTADOR_VIGENTE_MS } from '@/lib/red/plazos'

/**
 * Sello de «el organizador usó golpes que llegaron tarde» (`rondas_libres.tardios_usados_at`, migración
 * 20261207100000): lo marca `resolver_golpes_tardios` al usar. El scorer lo pinta con la ronda y lo sondea con el
 * anotador; si avanza, repinta desde el servidor (su pantalla y el reenvío de Finalizar no pisan lo usado).
 */
export const COLUMNA_SELLO_TARDIOS = 'tardios_usados_at'

const COLUMNAS_ANOTADOR_VIGENTE = 'admin_mode, admin_user_id, anotador_turno, anotadores_previos'

/** Columna inexistente (42703, PGRST204): la base todavía sin la migración del sello. */
function esFaltaDelSello(code: string | undefined): boolean {
  return code === '42703' || code === 'PGRST204'
}

/**
 * ¿Se usaron tardíos después de lo que está pintado? Solo si el sello del servidor es MÁS NUEVO que el pintado (un
 * sondeo que salió antes de repintar y llega tarde trae uno viejo: no repinta otra vez). Sin sello en el servidor
 * (nunca se usó nada, o la base sin la columna), nunca.
 */
export function tardiosUsadosDespuesDe(sello: string | null | undefined, pintado: string | null | undefined): boolean {
  if (!sello) return false
  if (!pintado) return true
  const a = Date.parse(sello)
  const b = Date.parse(pintado)
  if (Number.isNaN(a) || Number.isNaN(b)) return sello !== pintado
  return a > b
}

export interface AnotadorVigente {
  admin_mode: boolean | null
  admin_user_id: string | null
  anotador_turno: number
  anotadores_previos: string[]
  /** `COLUMNA_SELLO_TARDIOS`; `null` si nunca se usó nada (o la base no tiene la columna). */
  tardios_usados_at: string | null
}

/**
 * El anotador vigente de la ronda, o `null` si no se pudo leer (sin señal, plazo, error): quien llama conserva lo que
 * sabía y vuelve a intentar en el próximo sondeo.
 */
export async function leerAnotadorVigente(supabase: Pick<SupabaseClient, 'from'>, rondaId: string): Promise<AnotadorVigente | null> {
  try {
    let { data, error }: { data: unknown; error: { code?: string } | null } = await conTimeout(
      supabase.from('rondas_libres').select('admin_mode, admin_user_id, anotador_turno, anotadores_previos, tardios_usados_at').eq('id', rondaId).single(),
      PLAZO_ANOTADOR_VIGENTE_MS,
    )
    // Base sin la migración del sello: el anotador se sigue leyendo (sin sello no se repinta por tardíos).
    if (!data && esFaltaDelSello(error?.code)) {
      ;({ data, error } = await conTimeout(
        supabase.from('rondas_libres').select(COLUMNAS_ANOTADOR_VIGENTE).eq('id', rondaId).single(),
        PLAZO_ANOTADOR_VIGENTE_MS,
      ))
    }
    if (error || !data) return null
    const d = data as Partial<AnotadorVigente>
    return {
      admin_mode: d.admin_mode ?? null,
      admin_user_id: d.admin_user_id ?? null,
      anotador_turno: typeof d.anotador_turno === 'number' ? d.anotador_turno : 0,
      anotadores_previos: Array.isArray(d.anotadores_previos) ? d.anotadores_previos : [],
      tardios_usados_at: typeof d.tardios_usados_at === 'string' ? d.tardios_usados_at : null,
    }
  } catch {
    return null
  }
}

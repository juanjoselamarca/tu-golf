/**
 * Lector de las tarjetas oficiales FedeGolf ya guardadas (`historical_rounds` con
 * `import_source = IMPORT_SOURCE_FEDEGOLF`, las escribe `capturarTarjetas`). Mi Golf las
 * pinta sin llamar a fedegolf.cl. RLS: `historical_rounds` también deja leer las rondas
 * públicas de otros, así que el filtro por `user_id` es obligatorio.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { IMPORT_SOURCE_FEDEGOLF } from './historical-rounds-filters'

/** Tarjetas que muestra Mi Golf (decisión de producto 9-dic: las últimas 5). */
export const TARJETAS_FEDEGOLF_EN_MI_GOLF = 5

export interface TarjetaFedegolf {
  id: string
  /** Nombre del club/cancha tal como lo entrega FedeGolf. */
  course_name: string
  course_id: string | null
  played_at: string
  total_gross: number | null
  diferencial: number | null
  holes_played: number | null
  tee_color: string | null
}

const COLUMNAS = 'id, course_name, course_id, played_at, total_gross, diferencial, holes_played, tee_color'

/**
 * Las `limite` tarjetas FedeGolf más recientes del usuario. Orden determinista (fecha,
 * guardado, id). Un error de la base se PROPAGA: nunca un [] que diga "sin tarjetas".
 */
export async function fetchTarjetasFedegolf(
  supabase: SupabaseClient,
  userId: string,
  limite: number = TARJETAS_FEDEGOLF_EN_MI_GOLF,
): Promise<TarjetaFedegolf[]> {
  const { data, error } = await supabase
    .from('historical_rounds')
    .select(COLUMNAS)
    .eq('user_id', userId)
    .eq('import_source', IMPORT_SOURCE_FEDEGOLF)
    .order('played_at', { ascending: false })
    .order('created_at', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false })
    .limit(limite)
  if (error) throw error
  return (data ?? []) as TarjetaFedegolf[]
}

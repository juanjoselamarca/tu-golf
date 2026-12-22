// Totales denormalizados de una tarjeta de torneo (`rounds.total_gross/total_net/total_points`).
//
// Los escribe SOLO `recalcularTotalesDeRonda`, sumando los hoyos guardados: `/api/game` (upsert_score) después de
// cada golpe, y el cierre de la tarjeta (finalizeRound) y del torneo (historial-del-cierre) antes del historial. Los leen el
// historial al cerrar (`historial-torneo`: con total_gross 0 la ronda sale del historial), el leaderboard de rondas
// legadas y el panel del organizador. Por eso una lectura fallida NUNCA se suma como «sin hoyos»: antes el error se
// ignoraba, la suma daba 0 y la tarjeta quedaba con 0 golpes hasta el próximo guardado (o para siempre, si era el
// último hoyo).

import type { SupabaseClient } from '@supabase/supabase-js'

export type TotalesDeRonda = { totalGross: number; totalNet: number; totalPoints: number }

type HoyoGuardado = { gross_score: number | null; net_score: number | null; points: number | null }

/** Suma los hoyos con golpe. Un hoyo con el neto sin derivar (NULL) suma su bruto, no 0 (no regala el hoyo). */
export function sumarTotales(hoyos: readonly HoyoGuardado[]): TotalesDeRonda {
  let totalGross = 0
  let totalNet = 0
  let totalPoints = 0
  for (const h of hoyos) {
    totalGross += h.gross_score ?? 0
    totalNet += h.net_score ?? h.gross_score ?? 0
    totalPoints += h.points ?? 0
  }
  return { totalGross, totalNet, totalPoints }
}

/**
 * Relee los hoyos de la tarjeta y guarda sus totales. Lanza si la lectura o la escritura fallan: quien llama
 * decide (en `/api/game`, 503 para que el scorer reintente) en vez de dejar totales en 0 o viejos sin avisar.
 */
export async function recalcularTotalesDeRonda(svc: SupabaseClient, roundId: string): Promise<TotalesDeRonda> {
  const { data, error } = await svc
    .from('hole_scores')
    .select('gross_score, net_score, points')
    .eq('round_id', roundId)
    .not('gross_score', 'is', null)
  if (error) throw error
  if (!Array.isArray(data)) throw new Error('hole_scores sin filas legibles')

  const totales = sumarTotales(data as HoyoGuardado[])
  const { error: errUpdate } = await svc
    .from('rounds')
    .update({ total_gross: totales.totalGross, total_net: totales.totalNet, total_points: totales.totalPoints })
    .eq('id', roundId)
  if (errUpdate) throw errUpdate
  return totales
}

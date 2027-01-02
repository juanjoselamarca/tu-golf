// La tarjeta de un jugador de la tabla en vivo, lista para `Scorecard`. Las cuentas son las de la ficha del torneo
// (`cuentaDeLaTarjeta`): acá solo se arma con lo que trae la respuesta en vivo.
import type { ScorecardProps } from '@/components/Scorecard'
import type { TablaStableford } from '@/golf/core/stableford-score'
import { cuentaDeLaTarjeta } from '@/golf/leaderboard/tarjeta-del-jugador'
import type { HoyoDeLaTarjeta, LiveFormat, LiveMode, LivePlayer } from '../types'

export interface TarjetasDelEnVivo {
  hoyos: { base: HoyoDeLaTarjeta[]; porRonda?: Record<number, HoyoDeLaTarjeta[]> }
  formato: LiveFormat
  modo: LiveMode
  totalRondas: number
  tablaStableford?: TablaStableford
}

/** `null`: no hay tarjeta que abrir (sin golpes por hoyo, o la respuesta no trae con qué armarla). */
export function tarjetaDelEnVivo(
  p: LivePlayer,
  t: TarjetasDelEnVivo,
): Pick<ScorecardProps, 'holes' | 'scores' | 'courseHandicap' | 'modo' | 'formato'> | null {
  if (!p.tarjeta) return null
  const holes = t.hoyos.porRonda?.[p.tarjeta.ronda] ?? t.hoyos.base
  const scores: Record<string, number> = {}
  p.scores_per_hole.forEach((s, i) => { if (s > 0) scores[String(i + 1)] = s })
  if (!holes.some((h) => scores[String(h.numero)])) return null
  // Un Stroke Play Gross también muestra HCP y neto en la fila: su tarjeta dice en qué hoyos tenía palo (acá no hay el
  // Gross/Neto de la ficha para pedirlo). En Stableford no: el modo cambia los puntos de cada hoyo.
  const conPalos = t.formato === 'stroke_play' && p.net_total != null
  const cuenta = cuentaDeLaTarjeta(
    { hcp: p.tarjeta.hcp, sinIndice: p.sin_indice, holes: p.thru, claveEmpate: p.clave_empate },
    { formato: t.formato, modoJuego: t.modo, vista: conPalos ? 'neto' : t.modo },
  )
  return { holes, scores, ...cuenta, formato: cuenta.formato as ScorecardProps['formato'] }
}

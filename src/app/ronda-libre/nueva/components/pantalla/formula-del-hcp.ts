import type { CourseData } from '@/golf/core/course-handicap'
import { formatearIndice } from '@/golf/handicap-index-range'

/** Un número de la carta con un decimal solo si lo tiene (71.2, 72). */
const numeroDeCarta = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1))

/** La cuenta del HCP con sus números («12.4 × 128 ÷ 113 + (71.2 − 72)»), para revisarla contra la tarjeta del club. */
export function formulaDelHcp(indice: number, { slope, courseRating, par }: CourseData): string {
  // En la cuenta un plus resta: «+2.0» se escribe (−2.0), o la fórmula leída da otro número.
  const conSigno = indice < 0 ? `(−${formatearIndice(-indice)})` : formatearIndice(indice)
  return `${conSigno} × ${numeroDeCarta(slope)} ÷ 113 + (${numeroDeCarta(courseRating)} − ${numeroDeCarta(par)})`
}

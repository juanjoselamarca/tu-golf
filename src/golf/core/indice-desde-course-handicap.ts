/**
 * Inversa del Course Handicap WHS (Regla 6.1): el organizador escribe el HCP de un inscrito y sale el índice.
 *
 * No se despeja a mano la fórmula: se recorren los índices de 1 decimal del rango WHS y se usa la ida canónica
 * (`courseHandicapDeLaCancha`, la misma del motor, con el redondeo 6.2a y la escala de 9 hoyos). Así la vuelta
 * SIEMPRE reproduce el HCP escrito: `courseHandicapDeLaCancha(indiceDesdeCourseHandicap(ch, c), c) === ch`.
 *
 * Varios índices dan el mismo HCP (el redondeo junta ~0,8 de índice en cada entero): se elige el que, sin redondear,
 * queda más cerca del HCP escrito (el centro del tramo); empate → el menor.
 * `null` si la cancha no aporta un rating creíble (sin fórmula no hay inversa) o si ningún índice del rango da ese HCP.
 */
import {
  courseHandicapDeLaCancha,
  courseHandicapDeLaCanchaSinRedondear,
  resolverCourseHandicapDisplay,
  resolverCourseHandicapDisplaySinRedondear,
  type CourseData,
} from './course-handicap'
import { HANDICAP_INDEX_MAX, HANDICAP_INDEX_MIN } from '@/golf/handicap-index-range'

/** Índices de 1 decimal del rango WHS, en décimas enteras para no arrastrar error de coma flotante. */
const DECIMAS_MIN = Math.round(HANDICAP_INDEX_MIN * 10)
const DECIMAS_MAX = Math.round(HANDICAP_INDEX_MAX * 10)

export function indiceDesdeCourseHandicap(
  courseHandicap: number,
  courseData: CourseData | null,
  roundHoles?: number,
): number | null {
  return indiceQueDaElHandicap(
    courseHandicap,
    (indice) => courseHandicapDeLaCancha(indice, courseData, roundHoles),
    (indice) => courseHandicapDeLaCanchaSinRedondear(indice, courseData, roundHoles),
  )
}

/**
 * Inversa del HCP que se MUESTRA en ronda libre (`resolverCourseHandicapDisplay`): el creador escribe «HCP a mano» y
 * sale el índice que, con esos mismos datos de cancha, muestra exactamente ese HCP. A diferencia de
 * `indiceDesdeCourseHandicap`, nunca es `null` por falta de rating: sin cancha creíble lo visible es el índice y la
 * vuelta también lo es. `null` solo si ningún índice del rango WHS da ese HCP.
 */
export function indiceParaHcpVisible(
  hcp: number,
  courseData9h: CourseData | null,
  courseData18h: CourseData | null,
): number | null {
  return indiceQueDaElHandicap(
    hcp,
    (indice) => resolverCourseHandicapDisplay(indice, courseData9h, courseData18h),
    (indice) => resolverCourseHandicapDisplaySinRedondear(indice, courseData9h, courseData18h),
  )
}

/**
 * La búsqueda de la inversa, para cualquier ida: `ida` es el HCP redondeado que da un índice y `idaSinRedondear`
 * el mismo antes del redondeo (desempata). Quien la usa pasa SU ida canónica, así la vuelta reproduce exacto lo que
 * esa ida muestra. `null` si ningún índice del rango da ese HCP o si la ida no tiene fórmula (`idaSinRedondear` null).
 */
export function indiceQueDaElHandicap(
  courseHandicap: number,
  ida: (indice: number) => number | null,
  idaSinRedondear: (indice: number) => number | null,
): number | null {
  if (!Number.isInteger(courseHandicap)) return null
  let mejor: number | null = null
  let mejorDistancia = Infinity
  for (let d = DECIMAS_MIN; d <= DECIMAS_MAX; d++) {
    const indice = d / 10
    if (ida(indice) !== courseHandicap) continue
    const exacto = idaSinRedondear(indice)
    if (exacto == null) return null
    const distancia = Math.abs(exacto - courseHandicap)
    // Estricto: ante empate se queda el menor (se recorre de menor a mayor).
    if (distancia < mejorDistancia - 1e-9) {
      mejor = indice
      mejorDistancia = distancia
    }
  }
  // Sin «-0» hacia la UI (formatearIndice lo pintaría como «+0,0»).
  return mejor === null ? null : mejor + 0
}

import { isSharedBallFormat } from '@/golf/formats'
import { resolverCourseHandicapSinRedondear, type CourseData } from '@/golf/core/course-handicap'
import { asignacionOficialScramble, FOURSOME_PCT_SUMA_OFICIAL, handicapDeEquipo } from '@/golf/formats/team-handicap'

export interface HcpDelEquipo {
  /** El que se muestra: a 18 hoyos y entero, el `handicap_equipo` que se graba al crear. */
  hcp: number
  /** Qué porcentaje del HCP de cada uno entra, en el orden de los miembros. */
  porcentajes: number[]
}

/**
 * El HCP de un equipo antes de crear la ronda, con las mismas piezas que `handicapsDeEquipoDeRondaNueva`: el course handicap
 * de 18 hoyos sin redondear de cada uno con su tee, y un solo redondeo al final. `null` si el formato no tiene HCP de equipo
 * (Best Ball), falta un índice o no están los datos de un tee: no se muestra un número que después cambie.
 */
export function hcpDelEquipoParaMostrar(
  formato: string,
  miembros: ReadonlyArray<{ indice: number | null; datos: CourseData | null }>,
): HcpDelEquipo | null {
  if (!isSharedBallFormat(formato)) return null
  const ch: number[] = []
  for (const { indice, datos } of miembros) {
    if (indice == null || !datos) return null
    ch.push(resolverCourseHandicapSinRedondear(indice, datos, 18))
  }
  const hcp = handicapDeEquipo(formato, ch, { modo: 'oficial' })
  if (hcp == null) return null
  if (formato === 'foursome') return { hcp, porcentajes: ch.map(() => FOURSOME_PCT_SUMA_OFICIAL) }
  // El motor asigna los porcentajes del HCP más bajo al más alto.
  const asignacion = asignacionOficialScramble(ch.length) ?? []
  const delMasBajo = ch.map((_, i) => i).sort((a, b) => ch[a] - ch[b])
  return { hcp, porcentajes: ch.map((_, i) => asignacion[delMasBajo.indexOf(i)] ?? 0) }
}

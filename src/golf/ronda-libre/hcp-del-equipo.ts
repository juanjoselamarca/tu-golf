import { isSharedBallFormat } from '@/golf/formats'
import { resolverCourseHandicapDisplay, resolverCourseHandicapSinRedondear, type CourseData } from '@/golf/core/course-handicap'
import { indiceParaHcpVisible } from '@/golf/core/indice-desde-course-handicap'
import { asignacionOficialScramble, FOURSOME_PCT_SUMA_OFICIAL, handicapDeEquipo } from '@/golf/formats/team-handicap'

/** Los hoyos con que se mide el HCP de equipo que se MUESTRA (`handicap_equipo`): 18 también en una ronda de 9. */
export const hoyosDelHcpVisibleDelEquipo = (holes: number): number => Math.max(18, holes)

export interface HcpDelEquipo {
  /** El que se muestra: a 18 hoyos y entero, el `handicap_equipo` que se graba al crear. */
  hcp: number
  /** Qué porcentaje del HCP de cada uno entra, en el orden de los miembros. */
  porcentajes: number[]
  /** El HCP de cada uno con que se calculó, entero, en el mismo orden: el que va al lado de su porcentaje. */
  hcps: number[]
}

/** El HCP entero de un jugador dentro de la cuenta de su equipo, con los datos de 18 hoyos de su tee. */
const hcpEnElEquipo = (indice: number, datos: CourseData | null): number => resolverCourseHandicapDisplay(indice, datos, datos)

/** «HCP a mano» en un equipo: el índice con que la cuenta del equipo muestra ese mismo HCP (la vuelta de `hcpEnElEquipo`). */
export const indiceParaHcpEnElEquipo = (hcp: number, datos: CourseData | null): number | null => indiceParaHcpVisible(hcp, datos, datos)

/**
 * El HCP de un equipo antes de crear la ronda, con las mismas piezas que `handicapsDeEquipoDeRondaNueva`: el course handicap
 * de 18 hoyos sin redondear de cada uno con su tee, y un solo redondeo al final. `null` si el formato no tiene HCP de equipo
 * (Best Ball), falta un índice o no están los datos de un tee: no se muestra un número que después cambie.
 */
export function hcpDelEquipoParaMostrar(
  formato: string,
  miembros: ReadonlyArray<{ indice: number | null; datos: CourseData | null }>,
  holes: number,
): HcpDelEquipo | null {
  if (!isSharedBallFormat(formato)) return null
  const hoyos = hoyosDelHcpVisibleDelEquipo(holes)
  const ch: number[] = []
  const hcps: number[] = []
  for (const { indice, datos } of miembros) {
    if (indice == null || !datos) return null
    ch.push(resolverCourseHandicapSinRedondear(indice, datos, hoyos))
    hcps.push(hcpEnElEquipo(indice, datos))
  }
  const hcp = handicapDeEquipo(formato, ch, { modo: 'oficial' })
  if (hcp == null) return null
  if (formato === 'foursome') return { hcp, hcps, porcentajes: ch.map(() => FOURSOME_PCT_SUMA_OFICIAL) }
  // El motor asigna los porcentajes del HCP más bajo al más alto.
  const asignacion = asignacionOficialScramble(ch.length) ?? []
  const delMasBajo = ch.map((_, i) => i).sort((a, b) => ch[a] - ch[b])
  return { hcp, hcps, porcentajes: ch.map((_, i) => asignacion[delMasBajo.indexOf(i)] ?? 0) }
}

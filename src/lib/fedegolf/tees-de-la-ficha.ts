/**
 * Filas de `course_tees` que el sync de canchas FedeGolf (`scripts/fedegolf-sync.ts`) guarda para una ficha.
 *
 * - Solo los tees con datos (rating o slope publicados).
 * - El género de la ficha («VARONES» / «DAMAS») es el de todos sus tees.
 * - Sin el rojo de la ficha VARONES (`esRojoDeVarones`): FedeGolf lo publica con el rating y el slope de DAMAS
 *   copiados, y el tee Rojo es solo de damas (decisión de producto 18-dic-2026, `src/golf/courses/tee-solo-damas.ts`).
 *   Sin este filtro, cada sync volvía a crear las filas que borró la migración 20261218130000.
 */
import { esRojoDeVarones } from '@/golf/courses/tee-solo-damas'
import type { FedegolfTeeInfo } from './types'

export interface FilaTeeFedegolf {
  course_id: string
  nombre: string
  slope: number | null
  rating: number | null
  genero: 'M' | 'F'
  fuente: 'fedegolf'
}

export function teesDeLaFichaFedegolf(
  courseId: string,
  tees: readonly Pick<FedegolfTeeInfo, 'label' | 'rating' | 'slope'>[],
  generoDeLaFicha: string | null,
): FilaTeeFedegolf[] {
  const genero: 'M' | 'F' = generoDeLaFicha === 'femenino' ? 'F' : 'M'
  return tees
    .filter((tee) => tee.slope > 0 || tee.rating > 0)
    .map((tee) => ({
      course_id: courseId,
      nombre: tee.label,
      slope: tee.slope > 0 ? Math.round(tee.slope) : null,
      rating: tee.rating > 0 ? tee.rating : null,
      genero,
      fuente: 'fedegolf' as const,
    }))
    .filter((fila) => !esRojoDeVarones(fila))
}

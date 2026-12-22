/**
 * FUENTE ÚNICA de las palabras que acompañan a un apellido sin serlo (las usan `iniciales.ts` y
 * `ronda/nombres-de-la-pareja.ts`). Se comparan sin tildes ni mayúsculas.
 *
 * - Partículas: van pegadas DELANTE del apellido y forman parte de él («de la Fuente», «del Río», «van der Berg»,
 *   «San Martín», «dos Santos»). Nunca son un apellido por sí solas.
 * - Conjunción «y» (también «e»): une dos apellidos («Ortega y Gasset»). No es parte de uno ni de otro, así que no se
 *   puede pegar al de la derecha como una partícula: quien arma un nombre a partir del apellido no adivina con ella.
 */

/** La palabra sin tildes ni mayúsculas, para comparar («Martín» = «MARTIN»). */
export const clave = (palabra: string) => palabra.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const PARTICULAS_DE_APELLIDO: ReadonlySet<string> = new Set([
  'de', 'del', 'la', 'las', 'los', 'el', 'da', 'das', 'do', 'dos', 'di', 'van', 'von', 'der', 'den', 'san', 'santa', 'santo',
])

const CONJUNCIONES_DE_APELLIDOS: ReadonlySet<string> = new Set(['y', 'e'])

/** «de», «del», «la», «van», «der», «San»…: va delante del apellido y es parte de él. */
export function esParticulaDeApellido(palabra: string): boolean {
  return PARTICULAS_DE_APELLIDO.has(clave(palabra))
}

/** «y» / «e» entre dos apellidos («Ortega y Gasset»). */
export function esConjuncionDeApellidos(palabra: string): boolean {
  return CONJUNCIONES_DE_APELLIDOS.has(clave(palabra))
}

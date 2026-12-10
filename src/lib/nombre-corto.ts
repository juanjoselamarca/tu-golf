// Forma corta de un nombre de persona cuando el completo no cabe: inicial del nombre de pila + apellido, conservando lo
// que distingue a padre e hijo (Sr., Jr.) y la inicial del segundo apellido («B.»). FUENTE ÚNICA para las vistas que
// achican un nombre por espacio (la fila de la copa). No confundir con `apellidosDelMatch` (copa-texto: solo el apellido,
// para el titular) ni con `nombresCortos` (Timba: primer nombre).
//   «Juan José Lamarca» → «J. Lamarca» · «Alberto Chadwick Sr.» → «A. Chadwick Sr.» · «Jorge Lamarca B.» → «J. Lamarca B.»

/** Lo que va DESPUÉS del apellido y se conserva: sufijos de generación y una inicial con punto. */
const COLA_DEL_NOMBRE = /^(?:sr|jr|ii|iii|iv|hijo|padre)\.?$|^\p{Lu}\.$/iu

function partesDelNombre(nombre: string): { partes: string[]; fin: number } {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  let fin = partes.length
  while (fin > 1 && COLA_DEL_NOMBRE.test(partes[fin - 1])) fin--
  return { partes, fin }
}

/**
 * Parte un nombre en lo de adelante y el bloque «apellido + cola» que nunca debe separarse al partir línea
 * («Cristián Ross Sr.» → «Cristián» + «Ross Sr.»; «Jorge Lamarca B.» → «Jorge» + «Lamarca B.»).
 */
export function apellidoConCola(nombre: string): { antes: string; apellidoYCola: string } {
  const { partes, fin } = partesDelNombre(nombre)
  if (partes.length === 0) return { antes: '', apellidoYCola: '' }
  const inicio = Math.max(0, fin - 1)
  return { antes: partes.slice(0, inicio).join(' '), apellidoYCola: partes.slice(inicio).join(' ') }
}

export function nombreCortoDePersona(nombre: string): string {
  const { partes, fin } = partesDelNombre(nombre)
  // Nombre + apellido como mínimo antes de la cola; si no, ya es corto.
  if (fin < 2) return partes.join(' ')
  const inicial = `${Array.from(partes[0])[0].toUpperCase()}.`
  return [inicial, partes[fin - 1], ...partes.slice(fin)].join(' ')
}

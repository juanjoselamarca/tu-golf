// Forma corta de un nombre de persona cuando el completo no cabe: inicial del nombre de pila + apellido, conservando lo
// que distingue a padre e hijo (Sr., Jr.) y la inicial del segundo apellido («B.»). FUENTE ÚNICA para las vistas que
// achican un nombre por espacio (la fila de la copa). No confundir con `apellidosDelMatch` (copa-texto: solo el apellido,
// para el titular) ni con `nombresCortos` (Timba: primer nombre).
//   «Juan José Lamarca» → «J. Lamarca» · «Alberto Chadwick Sr.» → «A. Chadwick Sr.» · «Jorge Lamarca B.» → «J. Lamarca B.»

/** Lo que va DESPUÉS del apellido y se conserva: sufijos de generación y una inicial con punto. */
const COLA_DEL_NOMBRE = /^(?:sr|jr|ii|iii|iv|hijo|padre)\.?$|^\p{Lu}\.$/iu

export function nombreCortoDePersona(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  let fin = partes.length
  while (fin > 1 && COLA_DEL_NOMBRE.test(partes[fin - 1])) fin--
  // Nombre + apellido como mínimo antes de la cola; si no, ya es corto.
  if (fin < 2) return partes.join(' ')
  const inicial = `${Array.from(partes[0])[0].toUpperCase()}.`
  return [inicial, partes[fin - 1], ...partes.slice(fin)].join(' ')
}

import { esConjuncionDeApellidos, esParticulaDeApellido } from './particulas-de-apellido'

/**
 * Cuál de las palabras (sin partículas ni cola) es el apellido paterno: la tercera si son 4 o más, si no la última. Con
 * tres, un apellido unido al medio es el paterno: «Maximiliano Fernández-Concha Errázuriz» no es «Errázuriz». Salvo que
 * la última sea un número: en el avatar es lo que distingue a dos invitados («Juan Pérez-Cotapos 2» → «J2»).
 */
function indiceDelPaterno(palabras: readonly string[]): number {
  if (palabras.length >= 4) return 2
  if (palabras.length === 3 && /^.{2,}-.{2,}$/u.test(palabras[1]) && !esNumeroSuelto(palabras[2])) return 1
  return palabras.length - 1
}

/**
 * Iniciales de una persona para un avatar, a la chilena: nombre + apellido paterno. Con 2 o 3 palabras, la primera y
 * la última («Tomás Sim Lamarca» → «TL»); con 4 o más (dos nombres y dos apellidos), la primera y la tercera
 * («Juan Pablo Pérez González» → «JP»: el paterno, no el materno). Una sola palabra, sus dos primeras letras; vacío, «?».
 *
 * Las partículas de apellido y la «y» entre apellidos (`particulas-de-apellido.ts`) no cuentan como palabra: «Pedro de
 * la Maza» → «PM», «María de los Ángeles Pérez Soto» → «MP», «Virgil van Dijk» → «VD». Si sacarlas deja menos de dos
 * palabras, se usa el nombre completo.
 *
 * Única fuente (revisión UX LB Open A7): el panel usaba esta regla y la tarjeta del anotador la de las dos primeras
 * palabras, y el mismo jugador salía «TL» en uno y «TS» en el otro.
 */
export function inicialesDelNombre(nombre: string): string {
  // Sin la cola (Sr., Jr., «B.»): «Jorge Lamarca B.» es «JL», como la fila («J. Lamarca B.») y el titular («Lamarca»).
  const conCola = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  const todas = conCola.slice(0, finSinCola(conCola, esColaDelNombre))
  const sinParticulas = todas.filter(p => !esParticulaDeApellido(p) && !esConjuncionDeApellidos(p))
  const partes = sinParticulas.length >= 2 ? sinParticulas : todas
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  const apellido = partes[indiceDelPaterno(partes)]
  return (partes[0][0] + apellido[0]).toUpperCase()
}

/**
 * Lo que va DESPUÉS del apellido y se conserva al acortar: sufijos de generación (Sr., Jr., Hijo, II) y la inicial del
 * segundo apellido («Jorge Lamarca B.»). Es la cola de las INICIALES del avatar (`inicialesDelNombre`): ahí un número
 * sí cuenta («Invitado 1» → «I1», «Juan Pérez 2» → «J2»: es lo que distingue a los invitados).
 */
export const COLA_DEL_NOMBRE = /^(?:sr|jr|ii|iii|iv|hijo|padre)\.?$|^\p{Lu}\.$/iu

/**
 * Una palabra que es solo un número («1», «12»). Fuente única: nunca es apellido (`esColaDelApellido`) y la línea del
 * espectador la deja pegada al nombre (`lastName`).
 */
export const esNumeroSuelto = (palabra: string): boolean => /^\d+$/.test(palabra)

/** La cola de las iniciales del avatar: el número NO es cola («Invitado 1» → «I1»). */
export const esColaDelNombre = (palabra: string): boolean => COLA_DEL_NOMBRE.test(palabra)

/**
 * La cola del APELLIDO que se muestra (`partesDelNombre`, la fila de la copa en `nombre-corto`): la de arriba más un
 * número suelto, que nunca es apellido. «Jugador 1» (los datos de «Ver ejemplo») e «Invitado 1» quedan enteros y sin
 * partir, no «1» a secas en el titular del match ni «Jugador / 1» en dos líneas.
 */
export const esColaDelApellido = (palabra: string): boolean => esColaDelNombre(palabra) || esNumeroSuelto(palabra)

/**
 * Dónde termina el nombre sin su cola: índice de la primera palabra de la cola. Nunca se come la primera palabra.
 * Por defecto con la cola del apellido; las iniciales del avatar pasan `esColaDelNombre` (el número cuenta).
 */
export function finSinCola(palabras: readonly string[], esCola: (palabra: string) => boolean = esColaDelApellido): number {
  let fin = palabras.length
  while (fin > 1 && esCola(palabras[fin - 1])) fin--
  return fin
}

/**
 * Inicial del nombre de pila + apellido paterno, a la chilena (la misma regla que `inicialesDelNombre`): «Juan José
 * Lamarca» → «J. Lamarca», «Juan Pablo Pérez González» → «J. Pérez», «Pedro de la Maza» → «P. de la Maza». Un sufijo
 * (Sr., Jr., Hijo) se conserva: en un Padre e Hijo es lo que los distingue («A. Chadwick Sr.»). Para filas angostas
 * (la fila del match de la copa a 390 px): el nombre entero se partía en 2 o 3 líneas (revisión del espectador, LB Open
 * 10-dic). Una sola palabra queda igual.
 */
export function nombreConInicial(nombre: string): string {
  const p = partesDelNombre(nombre)
  if (!p.apellido) return p.completo
  return `${p.pila[0].toUpperCase()}. ${p.apellido}${p.sufijo ? ` ${p.sufijo}` : ''}`
}

/**
 * Nombre de pila, apellido paterno (con sus partículas) y sufijo (Sr., Jr., Hijo) de una persona, a la chilena. Fuente
 * única del «apellido» que se muestra: la fila del match (`nombreConInicial`) y el titular de la copa
 * (`apellidosDelMatch`) usaban reglas distintas y el mismo jugador salía «J. Pérez» en la fila y «González» al centro.
 * `apellido` es null cuando el nombre no alcanza (una sola palabra, o solo partículas). `finDelApellido` es cuántas
 * palabras de `completo` van hasta el paterno inclusive: buscarlo por texto falla en «Juan Carlos González González».
 */
export function partesDelNombre(nombre: string): { pila: string; apellido: string | null; sufijo: string | null; completo: string; finDelApellido: number } {
  const todas = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  const completo = todas.join(' ')
  // La cola (Sr., Jr., «B.») sale del final; nunca se come el nombre de pila («Pancho Sr.» queda entero).
  const fin = finSinCola(todas)
  const sufijo = fin < todas.length ? todas.slice(fin).join(' ') : null
  const partes = todas.slice(0, fin)
  const pila = partes[0] ?? completo
  const sinApellido = { pila, apellido: null, sufijo, completo, finDelApellido: fin }
  if (partes.length < 2) return sinApellido
  const palabras = partes.map((p, i) => ({ p, i })).filter(({ p }) => !esParticulaDeApellido(p) && !esConjuncionDeApellidos(p))
  if (palabras.length < 2) return sinApellido
  const paterno = palabras[indiceDelPaterno(palabras.map(({ p }) => p))].i
  // Las partículas pegadas antes del paterno van con él («de la Maza»).
  let desde = paterno
  while (desde > 1 && esParticulaDeApellido(partes[desde - 1])) desde--
  return { pila, apellido: partes.slice(desde, paterno + 1).join(' '), sufijo, completo, finDelApellido: paterno + 1 }
}

/**
 * Los dos nombres de un match con `nombreConInicial`; si así quedan iguales («J. Lamarca» y «J. Lamarca»), enteros.
 */
export function nombresConInicialDelPar(a: string, b: string): { a: string; b: string } {
  const ca = nombreConInicial(a)
  const cb = nombreConInicial(b)
  return ca.toLowerCase() === cb.toLowerCase() ? { a, b } : { a: ca, b: cb }
}

/**
 * Los nombres cortos de un grupo que se lee junto (las parejas de una Timba): `nombreConInicial`; los que así quedan
 * iguales («Pedro Lamarca» y «Pablo Lamarca»), el nombre de pila y la inicial del apellido («Pedro L.», «Pablo L.»), y si
 * tampoco se distinguen, enteros. Mismo orden que `nombres`.
 */
export function nombresCortosDelGrupo(nombres: readonly string[]): string[] {
  const unicoEn = (lista: readonly string[], i: number) => lista.every((n, j) => j === i || n.toLowerCase() !== lista[i].toLowerCase())
  const conInicial = nombres.map(nombreConInicial)
  const conPila = nombres.map(n => {
    const p = partesDelNombre(n)
    return p.apellido ? `${p.pila} ${p.apellido[0].toUpperCase()}.` : p.completo
  })
  return nombres.map((n, i) => (unicoEn(conInicial, i) ? conInicial[i] : unicoEn(conPila, i) ? conPila[i] : n))
}

/**
 * Los mismos nombres sin la segunda parte de un apellido con guion («M. Fernández-Larraín» → «M. Fernández»), para cuando ni
 * el corto cabe. El que así queda igual a otro sigue como estaba. Mismo orden que `nombres`.
 */
export function nombresSinSegundoApellido(nombres: readonly string[]): string[] {
  const sin = nombres.map(n => n.replace(/(\s[^\s-]+)-\S+$/, '$1'))
  return nombres.map((n, i) => (sin.some((s, j) => j !== i && s.toLowerCase() === sin[i].toLowerCase()) ? n : sin[i]))
}

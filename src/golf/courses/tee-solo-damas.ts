// src/golf/courses/tee-solo-damas.ts
//
// FUENTE ÚNICA de «este tee no existe para este género». Decisión de producto (Juanjo, 18-dic-2026): el tee Rojo es
// SOLO de damas; no existe rojo de varones en ninguna parte de la app.
//
// Por qué hace falta: FedeGolf publica en la ficha VARONES de cada cancha una fila «rojo» (o «rojo - caballeros») con
// `genero='M'` que trae el rating y el slope de DAMAS copiados (Las Brisas 72,3/124; Los Leones 74,8). Es un tee
// inventado: medir a un varón con esa fila le da un hándicap con la carta de las damas. El código las ignora en todas
// partes (también mientras sigan en `course_tees`, hasta que las borre su migración, que va en un PR aparte) y los
// importadores ya no las crean (`esRojoDeVarones`), pero el texto «rojo»
// puede seguir llegando a un varón por herencia (tee del torneo, default de categoría, tee de una ronda libre): ahí el
// resolver lo trata como SIN TEE (`teeNoExisteParaElGenero`) y el gate de inicio lo pide, en vez de caer en silencio a
// la fila DAMAS o a un rating que no es el suyo.

import { canonicalColor, extractTeeColor } from './tee-resolver'
import { normalizeGender } from './gender-variant'


/**
 * ¿El nombre es un tee rojo? «rojo», «Roja», «rojo - caballeros», «Rojo Damas», «red», «rojo_norte_sur»
 * (multi-recorrido: el color va primero). El color es la primera palabra que es un color (`extractTeeColor`).
 */
export function esTeeRojo(nombre: string | null | undefined): boolean {
  const color = extractTeeColor(nombre)
  // Sin constante de módulo: tee-resolver importa este archivo (import circular); se evalúa al llamar.
  return color != null && canonicalColor(color) === canonicalColor('rojo')
}

/**
 * ¿Ese tee no existe para ese género? Hoy, solo el rojo para varones. `genero` acepta cualquier forma que entienda
 * `normalizeGender` ('M', 'masculino', 'Varones'…); sin género conocido no se descarta nada (no se adivina).
 */
export function teeNoExisteParaElGenero(nombre: string | null | undefined, genero: string | null | undefined): boolean {
  return normalizeGender(genero) === 'M' && esTeeRojo(nombre)
}

/** Fila de `course_tees` que no debe existir: un rojo con `genero='M'`. */
export function esRojoDeVarones(tee: { nombre?: string | null; genero?: string | null }): boolean {
  return teeNoExisteParaElGenero(tee.nombre, tee.genero)
}

/** La lista sin las filas de rojo de varones (el resto, en el mismo orden). */
export function sinRojoDeVarones<T extends { nombre?: string | null; genero?: string | null }>(tees: readonly T[]): T[] {
  return tees.filter((t) => !esRojoDeVarones(t))
}

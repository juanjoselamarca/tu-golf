// src/golf/courses/tees-de-recorridos.ts
//
// Tees de una cancha multi-recorrido (27/36 hoyos). El catálogo los nombra
// `<color>_<recorrido>_<recorrido>` ("blanco_norte_sur"), pero el ORDEN de los
// recorridos no es alfabético ni estable entre canchas: Las Rocas publica
// "blanco_roja_azul" y "blanco_azul_blanca", Las Brisas "azul_norte_este", y
// Marbella usa recorridos con espacio ("azul_andes pro_pacifico norte").
// Por eso un tee pertenece a la combinación si sus recorridos son el MISMO
// CONJUNTO que los elegidos, sin importar el orden.

import { teeHeredadoPara } from './tee-solo-damas'

/** Lo mínimo que se necesita de un tee para filtrarlo. */
interface TeeConNombre {
  nombre: string
}

/**
 * Tee que la app PRESELECCIONA cuando no hay uno elegido que siga siendo
 * válido. Distinto de `TEE_POR_DEFECTO` (`src/golf/ronda-libre/tee-del-jugador.ts`),
 * que sólo rescata al leer filas antiguas guardadas sin tee.
 */
export const TEE_SUGERIDO_POR_DEFECTO = 'blanco'

function normalizar(texto: string): string {
  return texto.trim().toLowerCase()
}

/** "blanco_norte_sur" → "blanco". Un tee sin recorridos se devuelve entero. */
export function colorDeTee(nombre: string): string {
  return normalizar(nombre).split('_')[0]
}

/** "azul_norte_este" → ["norte", "este"]; un tee sin recorridos → []. Los recorridos pueden tener espacios, no «_». */
function recorridosDelTee(nombre: string): string[] {
  return normalizar(nombre).split('_').slice(1)
}

/**
 * ¿El tee es de los recorridos que se juegan? Con dos, sus recorridos son ese mismo par (en cualquier orden). Con uno
 * (una ronda de 9 en un solo nueve), el tee es de alguna combinación que lo incluye: el catálogo no publica tees de un
 * nueve suelto. Sin recorridos no hay nada que filtrar y cualquier tee vale.
 */
export function teeEsDeLosRecorridos(nombre: string, recorridos: string[]): boolean {
  if (recorridos.length === 0 || recorridos.length > 2) return true
  const delTee = recorridosDelTee(nombre)
  const elegidos = recorridos.map(normalizar)
  if (elegidos.length === 1) return delTee.includes(elegidos[0])
  return delTee.length === 2 && elegidos.every(r => delTee.includes(r)) && elegidos[0] !== elegidos[1]
}

/**
 * Tees de los recorridos elegidos. Con un solo nueve, uno por color (el primero publicado): «azul_norte_este» y
 * «azul_norte_sur» son el mismo tee azul de Norte, y mostrar los dos sería un «Azul» repetido. Si el catálogo no
 * publica tees para la selección se devuelven todos: quedarse sin tees visibles dejaría al jugador sin poder elegir
 * desde dónde sale.
 */
export function teesDeLosRecorridos<T extends TeeConNombre>(tees: T[], recorridos: string[]): T[] {
  let filtrados = tees.filter(t => teeEsDeLosRecorridos(t.nombre, recorridos))
  if (recorridos.length === 1) {
    const vistos = new Set<string>()
    filtrados = filtrados.filter(t => !vistos.has(colorDeTee(t.nombre)) && !!vistos.add(colorDeTee(t.nombre)))
  }
  return filtrados.length > 0 ? filtrados : tees
}

/**
 * El tee de la ronda cuando la cancha no publica ninguno que sugerirle a quien juega (un varón en una ficha que solo
 * publica el rojo de damas): queda vacío, su tarjeta dice «Elige tee» y el formulario no deja crear la ronda.
 */
export const SIN_TEE_ELEGIDO = ''

/**
 * Tee a dejar elegido cuando cambian los tees disponibles (otra cancha u otra
 * combinación de recorridos). En orden:
 *   1. el tee actual, si sigue disponible — nunca se pisa una elección válida;
 *   2. el mismo color en la nueva combinación — quien sale de azules sigue en azules. Con un solo nueve los tees de un
 *      color son el MISMO tee (en un 9 en Roja, «azul_roja_blanca» y «azul_roja_azul» son los azules de Roja) y la
 *      lista muestra uno: el actual pasa a ese, el que se ve marcado. Conservar el otro nombre dejaría la ronda con un
 *      tee que no está en la lista, sin ninguna opción marcada;
 *   3. blanco; 4. el primero publicado.
 * Devuelve `null` si no hay tees (la cancha no publica ninguno): el caller
 * conserva lo que tenía.
 *
 * `genero` = el de quien juega ese tee (el creador, para el tee de la ronda). Los pasos 3 y 4 son una sugerencia
 * (implícita): nunca le sugieren a un varón un tee que no existe para él (el rojo, `teeHeredadoPara`). Los pasos 1 y
 * 2 siguen lo que ya eligió (el mismo tee o su color en la otra combinación) y se respetan sin filtro de género: el
 * filtro es para lo que se hereda, no para una elección. Sin otro tee que sugerirle: null.
 */
/**
 * Pasos 1 y 2 de `teeSugerido`: el mismo tee si está en la lista, o el de su color (el tee de la otra combinación de
 * nueves). Sin ninguno de los dos: null, sin sugerir otro. `nombres` = la lista que se muestra (`teesDeLosRecorridos`).
 */
export function teeIgualODelMismoColor(nombres: string[], tee: string | null | undefined): string | null {
  if (!tee) return null
  const todos = nombres.map(normalizar)
  const actual = normalizar(tee)
  if (todos.includes(actual)) return actual
  return todos.find(n => colorDeTee(n) === colorDeTee(actual)) ?? null
}

export function teeSugerido<T extends TeeConNombre>(
  tees: T[],
  recorridos: string[],
  teeActual: string | null | undefined,
  genero?: string | null,
): string | null {
  const disponibles = teesDeLosRecorridos(tees, recorridos)
  if (disponibles.length === 0) return null
  const todos = disponibles.map(t => normalizar(t.nombre))

  const elegido = teeIgualODelMismoColor(todos, teeActual)
  if (elegido) return elegido

  const nombres = todos.filter(n => teeHeredadoPara(n, genero) != null)
  if (nombres.length === 0) return null

  return nombres.find(n => colorDeTee(n) === TEE_SUGERIDO_POR_DEFECTO) ?? nombres[0]
}

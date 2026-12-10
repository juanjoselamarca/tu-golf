// Forma corta de un nombre de persona cuando el completo no cabe: inicial del nombre de pila + apellido, conservando lo
// que distingue a padre e hijo (Sr., Jr.) y la inicial del segundo apellido («B.»). FUENTE ÚNICA para las vistas que
// achican un nombre por espacio (la fila de la copa). No confundir con `apellidosDelMatch` (copa-texto: solo el apellido,
// para el titular) ni con `nombresCortos` (Timba: primer nombre).
//   «Juan José Lamarca» → «J. Lamarca» · «Alberto Chadwick Sr.» → «A. Chadwick Sr.» · «Jorge Lamarca B.» → «J. Lamarca B.»

import { COLA_DEL_NOMBRE, nombreConInicial } from '@/lib/iniciales'

function palabrasYCola(nombre: string): { partes: string[]; fin: number } {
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
  const { partes, fin } = palabrasYCola(nombre)
  if (partes.length === 0) return { antes: '', apellidoYCola: '' }
  const inicio = Math.max(0, fin - 1)
  return { antes: partes.slice(0, inicio).join(' '), apellidoYCola: partes.slice(inicio).join(' ') }
}

/**
 * Inicial + apellido PATERNO + cola: el mismo apellido que el titular de la copa (`partesDelNombre`), así la fila y el
 * titular nunca nombran distinto al mismo jugador («Juan Pablo Pérez González» → «J. Pérez», «Pedro de la Maza» →
 * «P. de la Maza»).
 */
export function nombreCortoDePersona(nombre: string): string {
  return nombreConInicial(nombre)
}

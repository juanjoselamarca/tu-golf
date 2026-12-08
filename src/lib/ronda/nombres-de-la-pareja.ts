/**
 * Los nombres de una pareja bajo su apellido (anotador de la salida del Padre-Hijo, diseño v26: «LAMARCA» y debajo
 * «Juan José · Tomás»). Si todos comparten un apellido (una palabra que no es la primera en ninguno), se corta cada
 * nombre ahí: queda el nombre de pila. Sin apellido común, los nombres completos (nunca se adivina cuál es el apellido).
 */

import { nombreDelSiguienteGrupo } from '@/golf/torneo/salidas'

const clave = (palabra: string) => palabra.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const partesDe = (nombres: readonly string[]) => nombres.map((n) => n.trim().split(/\s+/).filter(Boolean))

/** El apellido que comparten todos (una palabra que no es la primera en ninguno), tal como lo escribe el primero; null si no hay. */
export function apellidoComun(nombres: readonly string[]): string | null {
  const partes = partesDe(nombres)
  if (partes.length < 2 || partes.some((p) => p.length < 2)) return null
  const apellidos = (p: string[]) => new Set(p.slice(1).map(clave))
  return partes[0].slice(1).find((w) => partes.every((p) => apellidos(p).has(clave(w)))) ?? null
}

/**
 * El nombre de una pareja armada en el panel (Padre-Hijo): su apellido común («Lamarca»); con apellidos distintos, el
 * último apellido de cada uno («Lamarca / Undurraga», como `apellidosDelMatch`). Si alguno no tiene apellido o el nombre
 * ya lo usa otro grupo, «Pareja N» (`nombreDelSiguienteGrupo`). Sin prefijos «P1»: en el tablero se leen como posición.
 */
export function nombreDeLaPareja(nombres: readonly [string, string], existentes: readonly string[]): string {
  const partes = partesDe(nombres)
  const comun = apellidoComun(nombres)
  const propuesto = comun
    ?? (partes.every((p) => p.length >= 2) ? `${partes[0][partes[0].length - 1]} / ${partes[1][partes[1].length - 1]}` : null)
  const usado = (n: string) => existentes.some((e) => e.trim().toLowerCase() === n.toLowerCase())
  return propuesto && !usado(propuesto) ? propuesto : nombreDelSiguienteGrupo(existentes, 'pareja')
}

export function nombresSinApellidoComun(nombres: readonly string[]): string[] {
  const partes = partesDe(nombres)
  const comun = apellidoComun(nombres)
  if (!comun) return nombres.map((n) => n.trim())
  return partes.map((p) => p.slice(0, p.findIndex((w, i) => i > 0 && clave(w) === clave(comun))).join(' '))
}

/** «Juan José · Tomás». */
export function lineaDeNombresDeLaPareja(nombres: readonly string[]): string {
  return nombresSinApellidoComun(nombres).join(' · ')
}

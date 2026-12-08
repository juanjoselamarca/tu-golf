/**
 * Los nombres de una pareja bajo su apellido (anotador de la salida del Padre-Hijo, diseño v26: «LAMARCA» y debajo
 * «Juan José · Tomás»). Si todos comparten un apellido (`apellidoComun`), se corta cada
 * nombre ahí: queda el nombre de pila. Sin apellido común, los nombres completos (nunca se adivina cuál es el apellido).
 */

import { nombreDelSiguienteGrupo } from '@/golf/torneo/salidas'

const clave = (palabra: string) => palabra.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const partesDe = (nombres: readonly string[]) => nombres.map((n) => n.trim().split(/\s+/).filter(Boolean))

/**
 * El apellido que comparten todos, tal como lo escribe el primero; null si no hay. Solo vale una palabra que en TODOS es
 * el último o el penúltimo token (el apellido paterno va ahí: «Juan Lamarca», «Juan José Lamarca Ruiz») y que además
 * se lee como apellido sin dudas: es el último en alguno, o en alguno va precedido de dos nombres. Si califican dos, el
 * de más a la izquierda (el paterno). Con el mismo último y un penúltimo compartido sin dos nombres delante en ninguno,
 * null (puede ser segundo nombre). Así «Juan Pablo
 * Lamarca» y «Pedro Pablo Soto» no comparten «Pablo»; ante la duda, no se adivina (el que llama cae a otro nombre).
 */
export function apellidoComun(nombres: readonly string[]): string | null {
  const partes = partesDe(nombres)
  if (partes.length < 2 || partes.some((p) => p.length < 2)) return null
  const posicion = (p: string[], w: string) => {
    const n = p.length
    if (clave(p[n - 1]) === clave(w)) return 'ultimo'
    if (n >= 3 && clave(p[n - 2]) === clave(w)) return n - 2 >= 2 ? 'penultimo-claro' : 'penultimo'
    return null
  }
  // Mismo último y un penúltimo compartido que en ninguno va tras dos nombres («Juan Pablo Soto» / «Pedro Pablo Soto»,
  // «Juan Lamarca Ruiz» / «Tomás Lamarca Ruiz»): no se sabe si es segundo nombre o apellido paterno. No se adivina.
  const mismoUltimo = partes.every((p) => clave(p[p.length - 1]) === clave(partes[0][partes[0].length - 1]))
  const penultimoDudoso = partes.every((p) => p.length === 3)
    && partes.every((p) => clave(p[p.length - 2]) === clave(partes[0][partes[0].length - 2]))
  if (mismoUltimo && penultimoDudoso) return null
  // De izquierda a derecha: si califican dos (paterno y materno), queda el paterno.
  return partes[0].slice(1).find((w) => {
    const pos = partes.map((p) => posicion(p, w))
    return pos.every((x) => x != null) && pos.some((x) => x === 'ultimo' || x === 'penultimo-claro')
  }) ?? null
}

/**
 * El nombre de una pareja armada en el panel (Padre-Hijo): su apellido común («Lamarca»); con apellidos distintos, el
 * apellido de cada uno si ambos son «nombre apellido» («Lamarca / Undurraga»). Si no, o el nombre
 * ya lo usa otro grupo, «Pareja N» (`nombreDelSiguienteGrupo`). Sin prefijos «P1»: en el tablero se leen como posición.
 */
export function nombreDeLaPareja(nombres: readonly [string, string], existentes: readonly string[]): string {
  const partes = partesDe(nombres)
  const comun = apellidoComun(nombres)
  // Sin apellido común, «A / B» solo con nombre y un apellido cada uno: con más palabras el último puede ser el materno
  // («Juan Lamarca Ruiz» no es «Ruiz») y no se adivina.
  const propuesto = comun
    ?? (partes.every((p) => p.length === 2) ? `${partes[0][1]} / ${partes[1][1]}` : null)
  const usado = (n: string) => existentes.some((e) => e.trim().toLowerCase() === n.toLowerCase())
  return propuesto && !usado(propuesto) ? propuesto : nombreDelSiguienteGrupo(existentes, 'pareja')
}

/**
 * Los nombres sin lo que comparten al final, para leerlos en una línea angosta. Con `apellidoComun`, se corta desde él.
 * Sin él, si todos terminan con las MISMAS palabras («Juan Lamarca Ruiz» / «Tomás Lamarca Ruiz»), se omiten esas
 * palabras y quedan los nombres de pila («Juan · Tomás»): para mostrar no hace falta saber si son apellidos (el nombre del
 * equipo sí, y ahí `apellidoComun` no adivina). Siempre queda al menos una palabra por persona.
 */
export function nombresSinApellidoComun(nombres: readonly string[]): string[] {
  const completos = nombres.map((n) => n.trim())
  const acortados = acortar(nombres)
  if (!repetidos(acortados) || repetidos(completos)) return acortados
  // Al acortar quedaron iguales dos que no lo eran: se cortó justo lo que los distingue (padre e hijo). Se quita SOLO el
  // apellido común y queda lo que sigue («Juan José Lamarca Ruiz» / «Juan José Lamarca Pérez» → «Juan José Ruiz» /
  // «Juan José Pérez»; «Juan Pérez» / «Juan Pérez Jr» → «Juan» / «Juan Jr»). Esto no puede volver a dejarlos iguales:
  // si coincidieran lo de antes y lo de después del común, los completos también serían iguales y no se llega acá.
  return sinApellidoComun(nombres) ?? completos
}

/** ¿Hay dos iguales (sin mirar tildes, mayúsculas ni espacios de más)? */
function repetidos(xs: readonly string[]): boolean {
  return new Set(xs.map((x) => x.split(/\s+/).map(clave).join(' '))).size < xs.length
}

/** Cada nombre sin la palabra de `apellidoComun` (lo de antes y lo de después quedan); null si no hay apellido común. */
function sinApellidoComun(nombres: readonly string[]): string[] | null {
  const comun = apellidoComun(nombres)
  if (!comun) return null
  return partesDe(nombres).map((p) => {
    const i = p.findIndex((w, j) => j > 0 && clave(w) === clave(comun))
    return [...p.slice(0, i), ...p.slice(i + 1)].join(' ')
  })
}

function acortar(nombres: readonly string[]): string[] {
  const partes = partesDe(nombres)
  const comun = apellidoComun(nombres)
  if (!comun) {
    if (partes.length < 2) return nombres.map((n) => n.trim())
    const max = Math.min(...partes.map((p) => p.length)) - 1
    let k = 0
    while (k < max && partes.every((p) => clave(p[p.length - 1 - k]) === clave(partes[0][partes[0].length - 1 - k]))) k++
    return k === 0 ? nombres.map((n) => n.trim()) : partes.map((p) => p.slice(0, p.length - k).join(' '))
  }
  return partes.map((p) => p.slice(0, p.findIndex((w, i) => i > 0 && clave(w) === clave(comun))).join(' '))
}

/** «Juan José · Tomás». */
export function lineaDeNombresDeLaPareja(nombres: readonly string[]): string {
  return nombresSinApellidoComun(nombres).join(' · ')
}

/**
 * La misma línea, para mostrar en una columna angosta: dentro de cada nombre los espacios no cortan (U+00A0) y el único
 * corte posible es después de « ·», así queda un nombre por línea («Juan José Lamarca Ruiz ·» / «Juan José Lamarca Pérez»)
 * y nunca se separa un nombre de su apellido.
 */
const NBSP = '\u00A0'

export function lineaDeNombresConCorteEnElSeparador(nombres: readonly string[]): string {
  return nombresSinApellidoComun(nombres).map((n) => n.split(/\s+/).join(NBSP)).join(`${NBSP}· `)
}

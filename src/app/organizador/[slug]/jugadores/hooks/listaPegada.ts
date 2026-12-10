import { parsearHandicap } from '@/golf/handicap-index-range'

/** Una línea de la lista pegada en «Varios»: el nombre y, si venía, su hándicap. */
export interface LineaDeLaLista {
  name: string
  hcp: number | null
}

/** Al final de la línea: el hándicap (con signo y coma o punto decimal). Tras coma, punto y coma o tab
 *  cualquier número; tras un ESPACIO solo uno con signo o decimal ("Ana +2", "Juan Pérez 18,5"), porque
 *  "Invitado 1" es un nombre, no "Invitado" con hándicap 1. */
const HCP_AL_FINAL = /(?:[,;\t]\s*|\s+(?=[+-]|\d+[.,]\d))([+-]?\d+(?:[.,]\d+)?)$/

/** Separadores sobrantes al final ("Juan;18,5;" de una planilla). */
const SEPARADORES_AL_FINAL = /[\s,;\t]+$/

/** Parsea una línea de texto en {nombre, handicap}.
 *  Acepta "Nombre", "Nombre, 18.4", "Nombre 18,5", "Nombre<TAB>18,5" (Excel chileno),
 *  "Nombre, email@x.com, 18.4" y el plus "Nombre, +2" (−2).
 *  El hándicap se saca del FINAL antes de partir por comas: si no, "18,5" quedaba en 18.
 *  Es opcional; si la línea no termina en un número, queda null. */
export function parseBatchLine(line: string): LineaDeLaLista | null {
  const trimmed = line.trim().replace(SEPARADORES_AL_FINAL, '')
  if (!trimmed) return null
  const m = HCP_AL_FINAL.exec(trimmed)
  const resto = m ? trimmed.slice(0, m.index) : trimmed
  const name = resto.split(/[,;\t]+/).map(s => s.trim()).find(Boolean)
  if (!name) return null
  return { name, hcp: m ? parsearHandicap(m[1]) : null }
}

/** La lista pegada entera: las líneas válidas y los nombres repetidos (sin distinguir mayúsculas), cada uno una vez. */
export function leerListaPegada(texto: string): { lineas: LineaDeLaLista[]; repetidos: string[] } {
  const lineas = texto.split('\n').map(parseBatchLine).filter((e): e is LineaDeLaLista => e !== null)
  const cuenta = new Map<string, number>()
  for (const { name } of lineas) {
    const clave = name.toLowerCase()
    cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1)
  }
  const repetidos: string[] = []
  const vistos = new Set<string>()
  for (const { name } of lineas) {
    const clave = name.toLowerCase()
    if ((cuenta.get(clave) ?? 0) > 1 && !vistos.has(clave)) {
      vistos.add(clave)
      repetidos.push(name)
    }
  }
  return { lineas, repetidos }
}

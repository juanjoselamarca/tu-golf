import { esIndiceDeHandicapValido, formatearHandicap, parsearHandicap } from '@/golf/handicap-index-range'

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

/** La línea partida: las partes de texto (separadas por coma, punto y coma o tab) y el hándicap del final, si hay. */
function partirLinea(line: string): { partes: string[]; hcp: string | null } {
  const trimmed = line.trim().replace(SEPARADORES_AL_FINAL, '')
  const m = HCP_AL_FINAL.exec(trimmed)
  const resto = m ? trimmed.slice(0, m.index) : trimmed
  return { partes: resto.split(/[,;\t]+/).map(s => s.trim()).filter(Boolean), hcp: m ? m[1] : null }
}

/** Parsea una línea de texto en {nombre, handicap}.
 *  Acepta "Nombre", "Nombre, 18.4", "Nombre 18,5", "Nombre<TAB>18,5" (Excel chileno),
 *  "Nombre, email@x.com, 18.4" y el plus "Nombre, +2" (−2).
 *  El hándicap se saca del FINAL antes de partir por comas: si no, "18,5" quedaba en 18.
 *  Es opcional; si la línea no termina en un número, queda null. */
export function parseBatchLine(line: string): LineaDeLaLista | null {
  const { partes, hcp } = partirLinea(line)
  const name = partes[0]
  if (!name) return null
  return { name, hcp: hcp != null ? parsearHandicap(hcp) : null }
}

/** Una línea vuelta a escribir para el campo (las que no entraron quedan escritas). "+2" es el plus (−2). */
export function escribirLinea({ name, hcp }: LineaDeLaLista): string {
  return hcp == null ? name : `${name}, ${formatearHandicap(hcp)}`
}

/** ¿El número de la línea es un índice que el servidor rechaza? Mismo predicado que `/api/torneos/[slug]/players`. */
export function hcpFueraDeRango(l: LineaDeLaLista): boolean {
  return l.hcp != null && !esIndiceDeHandicapValido(l.hcp)
}

/** Lo que se descarta de una línea: el texto que trae además del nombre, sin el hándicap ni un email. */
export interface LineaConDescarte {
  name: string
  descartado: string
}

/**
 * La lista pegada entera: las líneas válidas, los nombres repetidos (sin distinguir mayúsculas), cada uno una vez,
 * y las líneas donde se descarta texto: "Pérez, Juan" (planilla de club) inscribe a «Pérez», y hay que verlo antes.
 */
export function leerListaPegada(texto: string): { lineas: LineaDeLaLista[]; repetidos: string[]; descartes: LineaConDescarte[] } {
  const lineas: LineaDeLaLista[] = []
  const descartes: LineaConDescarte[] = []
  for (const fila of texto.split('\n')) {
    const linea = parseBatchLine(fila)
    if (!linea) continue
    lineas.push(linea)
    const sobra = partirLinea(fila).partes.slice(1).filter(p => !p.includes('@'))
    if (sobra.length > 0) descartes.push({ name: linea.name, descartado: sobra.join(', ') })
  }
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
  return { lineas, repetidos, descartes }
}

/** Una línea que el servidor no inscribió, con el motivo que dio (o el de la conexión). */
export interface LineaFallida extends LineaDeLaLista {
  motivo: string
}

/** Lo que devuelve inscribir un lote: cuántos entraron y cuáles no. */
export interface ResultadoDeInscribir {
  agregados: number
  fallidas: LineaFallida[]
}

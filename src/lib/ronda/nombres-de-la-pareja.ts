/**
 * Los nombres de una pareja bajo su apellido (anotador de la salida del Padre-Hijo, diseño v26: «LAMARCA» y debajo
 * «Juan José · Tomás»). Si todos comparten un apellido (una palabra que no es la primera en ninguno), se corta cada
 * nombre ahí: queda el nombre de pila. Sin apellido común, los nombres completos (nunca se adivina cuál es el apellido).
 */

const clave = (palabra: string) => palabra.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function nombresSinApellidoComun(nombres: readonly string[]): string[] {
  const partes = nombres.map((n) => n.trim().split(/\s+/).filter(Boolean))
  if (partes.length < 2 || partes.some((p) => p.length < 2)) return nombres.map((n) => n.trim())
  const apellidos = (p: string[]) => new Set(p.slice(1).map(clave))
  const comun = partes[0].slice(1).find((w) => partes.every((p) => apellidos(p).has(clave(w))))
  if (!comun) return nombres.map((n) => n.trim())
  return partes.map((p) => p.slice(0, p.findIndex((w, i) => i > 0 && clave(w) === clave(comun))).join(' '))
}

/** «Juan José · Tomás». */
export function lineaDeNombresDeLaPareja(nombres: readonly string[]): string {
  return nombresSinApellidoComun(nombres).join(' · ')
}

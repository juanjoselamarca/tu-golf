import { normalizeGender } from '@/golf/courses/gender-variant'
import { nombreVisibleDelTee } from '@/golf/courses/opciones-de-tee'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

/** Un tee de la cancha como se puede escribir en una lista: «Rojo · Damas» → color «rojo», carta F. */
export interface TeeDeLaLista {
  id: string
  texto: string
  /** Solo el color, como está en la cancha. */
  color: string
  clave: string
  genero: 'M' | 'F' | null
}

/** Sin los signos que separan las partes de una línea: lo que se escribe de vuelta se tiene que leer igual. */
export const enUnaParte = (texto: string) =>
  texto.replace(/[,;:\t|()·]+|\s[-–—/]\s/g, ' ').replace(/\s+/g, ' ').trim()

/** «Blancas», «blanco», «Blanca» → «blanc»: el club lo escribe de las tres formas. */
const claveDelColor = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/(?:es|as|os|a|o|s)$/, '')

/** Los tees de la cancha, en el orden en que vienen: primero los de la carta del torneo. */
export function teesDeLaLista(tees: readonly CourseTeeRow[]): TeeDeLaLista[] {
  return tees.map((t) => ({
    id: t.id, color: enUnaParte(t.nombre), texto: enUnaParte(nombreVisibleDelTee(t, tees)), clave: claveDelColor(t.nombre), genero: normalizeGender(t.genero),
  }))
}

/**
 * Los tees que nombra un texto («azul», «tee azul», «salida blancas», «rojo damas»); vacío si no es uno de la cancha. Más
 * de uno = el color está en las dos cartas y no dice cuál: cada una tiene su rating y su slope, así que hay que preguntar.
 */
export function teesDelTexto(texto: string, tees: readonly TeeDeLaLista[]): TeeDeLaLista[] {
  const exacto = tees.find((x) => x.texto.toLowerCase() === texto.toLowerCase())
  if (exacto && tees.filter((x) => x.clave === exacto.clave).length === 1) return [exacto]
  let t = texto.toLowerCase().replace(/·/g, ' ').replace(/^(?:tees?|salidas?)\s+(?:de\s+)?/, '').trim()
  const carta = /\s+(damas?|mujeres?|varones|var[oó]n|caballeros?|hombres?)$/.exec(t)
  if (carta) t = t.slice(0, carta.index)
  const genero = carta ? (/^(?:dama|mujer)/.test(carta[1]) ? 'F' : 'M') : null
  const clave = claveDelColor(t)
  const delColor = clave ? tees.filter((x) => x.clave === clave) : []
  if (genero) return delColor.filter((x) => x.genero === genero).slice(0, 1)
  const [varones, damas] = [delColor.find((x) => x.genero === 'M'), delColor.find((x) => x.genero === 'F')]
  return varones && damas ? [varones, damas] : delColor.slice(0, 1)
}

import { normalizeGender } from '@/golf/courses/gender-variant'
import { nombreVisibleDelTee } from '@/golf/courses/opciones-de-tee'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

/** Un tee de la cancha como se puede escribir en una lista: «Rojo · Damas» → color «rojo», carta F. */
export interface TeeDeLaLista {
  id: string
  texto: string
  clave: string
  genero: 'M' | 'F' | null
}

/** «Blancas», «blanco», «Blanca» → «blanc»: el club lo escribe de las tres formas. */
const claveDelColor = (texto: string) =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/(?:es|as|os|a|o|s)$/, '')

/** Los tees de la cancha, en el orden en que vienen: primero los de la carta del torneo. */
export function teesDeLaLista(tees: readonly CourseTeeRow[]): TeeDeLaLista[] {
  return tees.map((t) => ({
    id: t.id, texto: nombreVisibleDelTee(t, tees).replace(' · ', ' '), clave: claveDelColor(t.nombre), genero: normalizeGender(t.genero),
  }))
}

/** El tee que nombra un texto («azul», «tee azul», «salida blancas», «rojo damas»), o null si no es uno de la cancha. */
export function textoATee(texto: string, tees: readonly TeeDeLaLista[]): string | null {
  let t = texto.toLowerCase().replace(/·/g, ' ').replace(/^(?:tees?|salidas?)\s+(?:de\s+)?/, '').trim()
  const carta = /\s+(damas?|mujeres?|varones|var[oó]n|caballeros?|hombres?)$/.exec(t)
  if (carta) t = t.slice(0, carta.index)
  const genero = carta ? (/^(?:dama|mujer)/.test(carta[1]) ? 'F' : 'M') : null
  const clave = claveDelColor(t)
  const delColor = clave ? tees.filter((x) => x.clave === clave) : []
  const elegido = genero ? delColor.find((x) => x.genero === genero) : delColor[0]
  return elegido?.id ?? null
}

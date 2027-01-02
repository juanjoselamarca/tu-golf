import { teeLabel } from '@/golf/courses/category-tee-options'
import { colorDeTee } from '@/golf/courses/tees-de-recorridos'
import { sinTeesParaElGenero } from '@/golf/courses/tee-solo-damas'
import { nombreDeLaCarta, normalizeGender } from '@/golf/courses/gender-variant'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'

/**
 * Cómo se nombra cada tee de la cancha en pantalla, la misma regla que `SelectorDeTeeDelJugador`: en 27 hoyos llegan
 * sólo los de la combinación («blanco_roja_azul») y basta el color; si hay colores repetidos, el nombre completo. El rojo
 * de la carta de DAMAS en una ficha VARONES dice «Rojo · Damas».
 */
export function nombresDeTees(tees: CourseTee[]): (tee: string | null) => string | null {
  const coloresDeTee = tees.map(t => colorDeTee(t.nombre))
  const bastaElColor = new Set(coloresDeTee).size === coloresDeTee.length
  return tee => {
    if (!tee) return null
    const val = tee.toLowerCase()
    const t = tees.find(x => x.nombre.toLowerCase() === val)
    const nombre = teeLabel(bastaElColor ? colorDeTee(val) : val)
    const genero = t?.deOtraCarta ? normalizeGender(t.genero) : null
    return genero ? `${nombre} · ${nombreDeLaCarta(genero)}` : nombre
  }
}

/**
 * El tee de un jugador como se nombra junto a su HCP. `null` también cuando la cancha no publica ninguno para él (un varón en
 * una carta que solo tiene el Rojo de damas): el que lleva por defecto no existe ahí, así que no se nombra.
 */
export function nombresDelTeeDeCadaUno(tees: CourseTee[]): (tee: string | null, genero: string | null | undefined) => string | null {
  const nombreDe = nombresDeTees(tees)
  return (tee, genero) => (sinTeesParaElGenero(tees, genero) ? null : nombreDe(tee))
}

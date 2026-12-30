import { teeLabel } from '@/golf/courses/category-tee-options'
import { colorDeTee } from '@/golf/courses/tees-de-recorridos'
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

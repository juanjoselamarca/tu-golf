import { canchaDeLaRonda, clubOficial, monogramaDelClub, nombreConRecorrido, type FichaDeLaRonda } from '@/golf/courses/club-oficial'
import { logoDelClub } from '@/golf/courses/logos-de-clubes'

/**
 * Cómo se presenta la cancha elegida: el nombre oficial FedeGolf del club (nunca recortado) como «Club (recorrido)» y su
 * escudo; sin logo cargado, el monograma. Con la `ficha` de la base se reconoce el club aunque el elegido sea solo el recorrido.
 */
export function identidadDelClub(nombre: string, ficha: FichaDeLaRonda | null = null) {
  const { club, recorrido } = canchaDeLaRonda(nombre, ficha)
  return {
    titulo: nombreConRecorrido(club, recorrido) || nombre,
    escudo: { logo: logoDelClub(clubOficial(club)), monograma: monogramaDelClub(club) },
  }
}

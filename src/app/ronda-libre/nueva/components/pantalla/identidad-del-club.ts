import { clubOficial, monogramaDelClub, nombreConRecorrido } from '@/golf/courses/club-oficial'
import { logoDelClub } from '@/golf/courses/logos-de-clubes'

/**
 * Cómo se presenta la cancha elegida: el nombre oficial FedeGolf del club (nunca recortado) como «Club (recorrido)» y su
 * escudo; sin logo cargado, el monograma.
 */
export function identidadDelClub(nombre: string) {
  const club = clubOficial(nombre)
  return {
    titulo: nombreConRecorrido(club.nombre, club.recorrido) || nombre,
    escudo: { logo: logoDelClub(club), monograma: monogramaDelClub(club.nombre) },
  }
}

/**
 * Piezas comunes de los view-models de Mi Golf (`view-models.ts`, `en-juego-vm.ts`, `rondas-vm.ts`): el bloque con su
 * estado de error, el club oficial con su monograma y el filtro de inscripción aprobada. Puras.
 */
import type { TorneoQueJuego } from '@/lib/data/mi-golf'
import { clubOficial, monogramaDelClub, type ClubOficial } from '@/golf/courses/club-oficial'
import { logoDelClub } from '@/golf/courses/logos-de-clubes'
import { inscritoAprobado } from '@/golf/tournament-status'

/** Un bloque de la vista: su modelo, o error (el dato del que depende no se pudo leer). */
export type BloqueVM<T> = ({ estado: 'ok' } & T) | { estado: 'error' }

export const ERROR = { estado: 'error' } as const

/** El club de una cancha como se muestra: nombre oficial FedeGolf y su monograma. */
export interface ClubVM extends ClubOficial {
  monograma: string
  /** Logo del club (`logoDelClub`); sin logo, la vista usa el monograma. */
  logo: string | null
}

/**
 * Color del monograma del club dentro de su caja blanca (la caja del logo es blanca en claro y en oscuro, porque los
 * logos vienen sobre blanco). Es el --text-2 del modo claro, fijo: el token cambiaría a gris claro en oscuro y sobre
 * blanco no se leería. 5.67:1 sobre #fafaf7 (AA).
 */
export const COLOR_MONOGRAMA_SOBRE_BLANCO = '#5a6573'

export function clubVM(courseName: string | null | undefined, clubIdFedegolf?: number | null): ClubVM {
  const club = clubOficial(courseName, { clubIdFedegolf })
  return { ...club, monograma: monogramaDelClub(club.nombre), logo: logoDelClub(club) }
}

/**
 * Torneos donde el usuario está aprobado (`inscritoAprobado`). Pending y waitlist se listan en
 * «Juegas» con su estado, pero no son "en juego", "próximo" ni "terminados": todavía no juegan.
 */
export const aprobados = (torneos: TorneoQueJuego[]) => torneos.filter((t) => inscritoAprobado(t.miInscripcion))

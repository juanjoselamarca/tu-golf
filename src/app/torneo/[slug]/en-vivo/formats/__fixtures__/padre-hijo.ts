/**
 * Casos del mockup aprobado del Padre-Hijo (`.claude/lb-transiciones/gen-borrador.mjs` → BASE y CASOS_PH;
 * criterios-aceptacion.md §A). Hoyos 10-18 (9 por ronda), par 4 en todos. Cada pareja trae su hoyo a hoyo con el
 * bruto de los hoyos jugados en orden desde el 10, para que la tira pueda decir «eagle en el 16».
 */

import type { LiveTeam } from '../../types'

export const HOYOS_PH = 9

const NOMBRES: Record<string, string> = {
  lam: 'Lamarca · Lamarca', ros: 'Ross · Ross', cha: 'Chadwick · Chadwick', vid: 'Vidal · Vidal', sot: 'Soto · Soto',
}

/**
 * Una pareja: neto, thru y, opcional, el bruto del último hoyo jugado (los anteriores van a par). El neto del mockup
 * es el neto por SI de lo jugado: bruto vs par (neto + 2) menos los 2 golpes ya recibidos (`golpes_jugados`).
 */
export function pareja(id: string, neto: number, thru: number, brutoDelUltimo = 4): LiveTeam {
  const hoyos = Array.from({ length: HOYOS_PH }, (_, i) => ({
    numero: 10 + i, par: 4, gross: i < thru ? (i === thru - 1 ? brutoDelUltimo : 4) : null,
  }))
  return {
    id, name: NOMBRES[id] ?? id, players: [{ id: `${id}-1`, name: `${id} padre` }, { id: `${id}-2`, name: `${id} hijo` }] as LiveTeam['players'],
    team_scores_per_hole: [], team_total: 0, vs_par: neto, thru, modo: 'neto', gross_vs_par: thru > 0 ? neto + 2 : 0, golpes_jugados: thru > 0 ? 2 : 0, hoyos,
  }
}

export const BASE_PH: LiveTeam[] = [pareja('lam', -4, 6), pareja('ros', -3, 5), pareja('cha', -2, 6), pareja('vid', -2, 5), pareja('sot', -1, 6)]

/** Después de cada caso, en el orden del motor (el de la tabla). */
export const CASOS_PH = {
  /** Chadwick hace eagle en el 16 y pasa a liderar. */
  eagle: [pareja('cha', -5, 7, 2), pareja('lam', -4, 6), pareja('ros', -3, 5), pareja('vid', -2, 5), pareja('sot', -1, 6)],
  /** Chadwick (birdie en el 16) y Vidal (birdie en el 15) suben a T2 en la misma actualización. */
  subenDos: [pareja('lam', -4, 6), pareja('cha', -3, 7, 3), pareja('vid', -3, 6, 3), pareja('ros', -3, 5), pareja('sot', -1, 6)],
  /** Ross hace bogey en el 15 y baja a T2. */
  bajaUna: [pareja('lam', -4, 6), pareja('cha', -2, 6), pareja('vid', -2, 5), pareja('ros', -2, 6, 5), pareja('sot', -1, 6)],
  /** Ross hace birdie en el 15 y alcanza a Lamarca. */
  empatan: [pareja('lam', -4, 6), pareja('ros', -4, 6, 3), pareja('cha', -2, 6), pareja('vid', -2, 5), pareja('sot', -1, 6)],
  /** El comité corrige el neto de Chadwick (mismo thru). */
  comite: [pareja('lam', -4, 6), pareja('cha', -3, 6), pareja('ros', -3, 5), pareja('vid', -2, 5), pareja('sot', -1, 6)],
}

/** Todas terminadas, con empate en el 1º (lo resuelve el desempate del torneo, no el GWI). */
export const TERMINADAS_PH: LiveTeam[] = [
  pareja('lam', -6, 9), pareja('ros', -6, 9), pareja('cha', -4, 9), pareja('vid', -3, 9), pareja('sot', -1, 9),
]

// src/app/torneo/[slug]/en-vivo/progreso-en-vivo.ts
// Progreso del encabezado del en vivo: cuántos terminaron su ronda.
//
// En un formato de equipos (scramble, best ball, foursome) la unidad que termina es el
// equipo, no el jugador: contar jugadores mostraba «0 de 4 rondas completadas» en un
// torneo de 2 parejas (LB-17).
//
// Match play por grupos (la copa): un match decidido antes del último hoyo (4&3) terminó su ronda aunque su THRU
// no llegue al total (`matchDeCopaTerminado`); antes el Ryder del LB Open mostraba «4 de 12» con 5 matches cerrados.

import { isTeamFormat } from '@/golf/formats'

export interface ProgresoEnVivo {
  completados: number
  total: number
  /** Texto completo, p. ej. «1 de 2 parejas terminó». */
  texto: string
}

interface ConThru { thru: number; group_id?: string | null }
interface EquipoConThru extends ConThru { players?: unknown[] }

export function progresoDelEnVivo(
  format: string,
  holeCount: number,
  players: ConThru[],
  teams: EquipoConThru[],
  /** Copa: ids de grupo (= match) ya terminados (`matchDeCopaTerminado`). */
  gruposTerminados: ReadonlySet<string> = new Set(),
  /** Copa: cuántos matches tiene. En una copa se cuentan matches, no jugadores: «0 de 12 rondas» en una copa de 6
   *  matches confundía al espectador (revisión LB Open, 10-dic). */
  matchesDeLaCopa?: number,
): ProgresoEnVivo {
  if (matchesDeLaCopa != null && matchesDeLaCopa > 0) {
    const completados = Math.min(gruposTerminados.size, matchesDeLaCopa)
    const unidad = matchesDeLaCopa === 1 ? 'match' : 'matches'
    const verbo = completados === 1 ? 'terminó' : 'terminaron'
    return { completados, total: matchesDeLaCopa, texto: `${completados} de ${matchesDeLaCopa} ${unidad} ${verbo}` }
  }
  if (isTeamFormat(format)) {
    const total = teams.length
    const completados = teams.filter((t) => t.thru >= holeCount).length
    const parejas = total > 0 && teams.every((t) => (t.players?.length ?? 0) === 2)
    const unidad = parejas
      ? (total === 1 ? 'pareja' : 'parejas')
      : (total === 1 ? 'equipo' : 'equipos')
    const verbo = completados === 1 ? 'terminó' : 'terminaron'
    return { completados, total, texto: `${completados} de ${total} ${unidad} ${verbo}` }
  }
  const total = players.length
  const completados = players.filter((p) => p.thru >= holeCount || (p.group_id != null && gruposTerminados.has(p.group_id))).length
  return { completados, total, texto: `${completados} de ${total} rondas completadas` }
}

/** ¿Alguien ya jugó un hoyo? Sin eso el torneo está «Por comenzar», no «En vivo» (revisión LB Open, 10-dic). */
export function yaSeJuegaAlgunHoyo(
  players: readonly ConThru[], teams: readonly ConThru[],
  otros: { matchesDeLaCopa?: readonly { jugados: number }[]; tablaDeEquiposCaida?: boolean } = {},
): boolean {
  // Con la tabla de equipos caída `teams` puede venir vacía a media ronda: no se degrada a «Por comenzar».
  if (otros.tablaDeEquiposCaida) return true
  return players.some((p) => p.thru > 0) || teams.some((t) => t.thru > 0) || (otros.matchesDeLaCopa ?? []).some((m) => m.jugados > 0)
}

/**
 * ¿Se puede decir «Los demás jugadores están en cancha…»? Solo si de verdad queda alguien por terminar (LB-33):
 * antes salía con todas las tarjetas cerradas, al lado de «3 de 3 parejas terminaron».
 */
export function quedaAlguienEnCancha(progreso: Pick<ProgresoEnVivo, 'completados' | 'total'>): boolean {
  return progreso.total > 0 && progreso.completados < progreso.total
}

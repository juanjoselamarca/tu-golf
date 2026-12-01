// src/app/torneo/[slug]/en-vivo/progreso-en-vivo.ts
// Progreso del encabezado del en vivo: cuántos terminaron su ronda.
//
// En un formato de equipos (scramble, best ball, foursome) la unidad que termina es el
// equipo, no el jugador: contar jugadores mostraba «0 de 4 rondas completadas» en un
// torneo de 2 parejas (LB-17).

import { isTeamFormat } from '@/golf/formats'

export interface ProgresoEnVivo {
  completados: number
  total: number
  /** Texto completo, p. ej. «1 de 2 parejas terminó». */
  texto: string
}

interface ConThru { thru: number }
interface EquipoConThru extends ConThru { players?: unknown[] }

export function progresoDelEnVivo(
  format: string,
  holeCount: number,
  players: ConThru[],
  teams: EquipoConThru[],
): ProgresoEnVivo {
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
  const completados = players.filter((p) => p.thru >= holeCount).length
  return { completados, total, texto: `${completados} de ${total} rondas completadas` }
}

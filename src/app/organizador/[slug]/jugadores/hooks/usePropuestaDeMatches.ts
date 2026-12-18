// hooks/usePropuestaDeMatches.ts
//
// Pantalla 7 del diseño v4: al cerrar la inscripción la app propone los matches de la copa, con su salida, el HCP de
// cada jugador, quién recibe golpes y quién anota. No escribe nada: «Usar estos matches» es `useArmadoRapido.armarMatches`
// y la propuesta corre sus mismas piezas (`entradaDelCruce` → `propuestaDeMatches`). Un anotador por salida
// (`anotadoresPorSalida`), con el nombre que ya conoce el panel (`useAnotadorDeGrupos`).

import { useMemo } from 'react'
import { datoDeHandicapDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { huellaDeLaPropuesta, type PropuestaDeMatches } from '@/golf/torneo/armado-de-matches'
import { inscritoAprobado } from '@/golf/tournament-status'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { ladoDeLaCategoria, type LadoDeLaCopa } from '@/lib/data/tournaments/copa'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import type { Player, Tournament, TournamentGroup } from '../types'
import { propuestaDelCruce } from './entradaDelCruce'
import { filasDeLaPropuesta, type FilaDelMatchPropuesto } from './matchesPropuestos'
import type { HcpDeJuegoDelMatch } from './useHcpDeJuegoDelMatch'
import { elTeeDecideElHcp, idsSinTee } from '@/golf/courses/jugadores-sin-tee'

interface Args {
  tournament: Pick<Tournament, 'organizer_id' | 'hcp_calc_mode' | 'modo_juego' | 'tees' | 'date_start'>
  players: Player[]
  groups: TournamentGroup[]
  /** Los dos lados de la copa; null = no es copa (no hay propuesta). */
  lados: Record<LadoDeCopa, LadoDeLaCopa> | null
  horario: { inicio: string; intervalo: number; porSalida: number }
  /** Los grupos se pueden rearmar (antes de iniciar y sin grupos fijos). */
  activo: boolean
  hcpDeJuego: HcpDeJuegoDelMatch | null
  courseTees: CourseTeeRow[]
  /** Nombre por cuenta que ya conoce el panel (`useAnotadorDeGrupos().nombres`): el anotador que no juega. null = sin ese dato. */
  nombresDeAnotadores: ReadonlyMap<string, string> | null
}

export interface PropuestaDelPanel {
  propuesta: PropuestaDeMatches
  /** `huellaDeLaPropuesta`: «Usar estos matches» la compara con la de la lista recién leída. */
  huella: string
  filas: FilaDelMatchPropuesto[]
  /** El rótulo de la columna: «HCP» (de juego) o el del número inscrito («Índice»/«HCP»). */
  columna: string
}

/** null = no hay nada que proponer (no es copa, no se puede rearmar o no queda nadie con equipo sin match). */
export function usePropuestaDeMatches(a: Args): PropuestaDelPanel | null {
  const { tournament, players, groups, lados, horario, activo, hcpDeJuego, courseTees, nombresDeAnotadores } = a
  const { inicio, intervalo, porSalida } = horario
  return useMemo(() => {
    if (!activo || !lados) return null
    const porId = new Map(players.map((p) => [p.id, p]))
    const ladoDe = (id: string) => ladoDeLaCategoria(porId.get(id)?.category_id, lados)
    const propuesta = propuestaDelCruce(players, groups, ladoDe, tournament, { inicio, intervalo, porSalida })
    if (propuesta.matches.length === 0) return null
    const aprobados = players.filter((p) => inscritoAprobado(p.status))
    const nombrePorCuenta = new Map(aprobados.filter((p) => p.user_id).map((p) => [p.user_id as string, nombreDelInscrito(p)]))
    const pres = presentacionHandicapInscrito(tournament.hcp_calc_mode)
    const filas = filasDeLaPropuesta(propuesta.matches, {
      hcpDeJuego,
      // Solo frena el sin tee cuyo tee decide el HCP (neto WHS); en gross el tee no cambia el match (decisión 18-dic).
      sinTee: new Set(elTeeDecideElHcp(tournament.hcp_calc_mode, tournament.modo_juego) ? idsSinTee(players, courseTees, tournament.tees ?? null) : []),
      numeroInscrito: (id) => {
        const p = porId.get(id)
        const v = p ? datoDeHandicapDelInscrito(p, tournament.hcp_calc_mode) : null
        return v != null ? pres.formatear(v) : null
      },
      nombreDeCuenta: (u) => nombrePorCuenta.get(u) ?? (u !== tournament.organizer_id ? nombresDeAnotadores?.get(u) ?? null : null),
      organizerId: tournament.organizer_id,
    })
    return { propuesta, huella: huellaDeLaPropuesta(propuesta), filas, columna: hcpDeJuego ? 'HCP' : pres.rotulo }
  }, [activo, lados, players, groups, tournament.hcp_calc_mode, tournament.modo_juego, tournament.organizer_id, tournament.tees, tournament.date_start, inicio, intervalo, porSalida, hcpDeJuego, courseTees, nombresDeAnotadores])
}

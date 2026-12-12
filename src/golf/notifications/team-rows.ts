// The teams of a shared-ball round (scramble, foursome) as a follower reads them. Their score lives only in
// `ronda_equipos`. Same engine and same place as the table of the round: canonical standings +
// `posicionesDeEquiposRondaLibre`. Pure.

import type { Equipo } from '@/app/ronda-libre/[codigo]/types'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import type { ScrambleTeam } from '@/golf/formats'
import { computeScrambleStandings, computeFoursomeStandings } from '@/golf/leaderboard/team-standings'
import { scorePrimarioDeEquipo } from '@/golf/leaderboard/team-tiebreak'
import { faltaHandicapDeClub } from '@/golf/ronda-libre/equipos-de-club'
import { juegaContraElPar, posicionesDeEquiposRondaLibre } from '@/golf/ronda-libre/resultado-de-equipos'
import type { TeamRow } from './team-notification'

export type TeamHole = { numero: number; par: number; stroke_index: number }

export interface TeamRowsInput {
  equipos: Equipo[]
  /** The holes of THIS round (10..18 in a back nine), not the whole course. */
  holes: TeamHole[]
  formato: FormatoJuego
  modo: ModoJuego
  /** Card of a 9-hole cup in play (`netoEnVivoDeLaTarjeta`): the same net as the tournament's table. */
  netoEnVivoConHcpCompleto?: boolean
}

export function buildTeamRows({ equipos, holes, formato, modo, netoEnVivoConHcpCompleto = false }: TeamRowsInput): TeamRow[] {
  const parTotal = holes.reduce((a, h) => a + h.par, 0)
  const teams: ScrambleTeam[] = equipos.map(e => ({
    id: e.id,
    nombre: e.nombre,
    scores: e.scores,
    teamHandicap: e.handicap_equipo,
    teamHandicapJuego: e.handicap_equipo_juego,
  }))
  const results = formato === 'foursome'
    ? computeFoursomeStandings(teams, {}, holes, parTotal, formato, modo, undefined, netoEnVivoConHcpCompleto)
    : computeScrambleStandings(teams, holes, parTotal, formato, modo, undefined, netoEnVivoConHcpCompleto)
  const places = juegaContraElPar(results.length)
    ? results.map(() => null)
    : posicionesDeEquiposRondaLibre(results.map(r => ({ diff: scorePrimarioDeEquipo(r, formato, modo), holesPlayed: r.holesPlayed })))
  const withoutHandicap = new Set(equipos.filter(e => faltaHandicapDeClub(e, modo)).map(e => e.id))
  return results.map((r, i) => ({
    id: r.teamId,
    name: r.teamNombre,
    position: places[i],
    thru: r.holesPlayed,
    gross: { strokes: r.totalGross, vsPar: r.overUnderGross },
    netVsPar: modo === 'neto' && !withoutHandicap.has(r.teamId) ? r.overUnderNeto : null,
    missingHandicap: withoutHandicap.has(r.teamId),
  }))
}

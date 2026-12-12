// What a follower reads about a team: one notification per team, replaced on every hole it closes. The same text in a
// round (`spectator`) and in a tournament (`tournament-follow`). Pure: the rows come already ranked.

import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { nombrarEquipos, sinGanadorNeto } from '@/golf/ronda-libre/resultado-de-equipos'
import { formatVsPar } from '@/golf/share/vs-par'

/** A team as its table shows it. */
export interface TeamRow {
  /** `ronda_equipos.id`. */
  id: string
  name: string
  /** Place in the table ("1", "T2"); null = no place (has not started, or plays alone). */
  position: string | null
  thru: number
  gross: { strokes: number; vsPar: number }
  /** Net vs par when net decides the competition; null = gross decides it, or the team has no handicap. */
  netVsPar: number | null
  /** It plays a net round without its handicap: whoever won is not known. */
  missingHandicap?: boolean
}

/** "Los Tigres · Thru 5". */
export function teamTitle(team: Pick<TeamRow, 'name' | 'thru'>, totalHoles: number): string {
  return `${team.name} · ${THRU_LABEL} ${formatThru(team.thru, totalHoles)}`
}

/** "-3 neto (19 gross)" when net decides; "-1 (19)" when gross does. */
function teamScore({ gross, netVsPar }: TeamRow): string {
  return netVsPar == null
    ? `${formatVsPar(gross.vsPar)} (${gross.strokes})`
    : `${formatVsPar(netVsPar)} neto (${gross.strokes} gross)`
}

/** "T2 · -3 neto (19 gross)". */
export function teamLine(team: TeamRow): string {
  return [team.position, teamScore(team)].filter(Boolean).join(' · ')
}

/** Who won: "Los Tigres · -8 neto (54 gross)"; tied, "Los Tigres y Las Águilas · -8 neto". null = nobody scored. */
export function winnersLine(teams: readonly TeamRow[]): string | null {
  const started = teams.filter((t) => t.thru > 0)
  const winners = started.length === 1 ? started : started.filter((t) => esPrimerLugar(t.position))
  if (winners.length === 0) return null
  if (sinGanadorNeto(teams.map((t) => ({ diff: t.netVsPar ?? t.gross.vsPar, holesPlayed: t.thru, sinHandicap: t.missingHandicap })))) {
    return 'Sin ganador neto (falta un hándicap)'
  }
  const [first] = winners
  const score = winners.length === 1 ? teamScore(first) : `${formatVsPar(first.netVsPar ?? first.gross.vsPar)}${first.netVsPar == null ? '' : ' neto'}`
  return `${nombrarEquipos(winners.map((t) => t.name))} · ${score}`
}

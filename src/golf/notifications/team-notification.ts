// What a follower reads about a team: one notification per team, replaced on every hole it closes. The same text in a
// round (`spectator`) and in a tournament (`tournament-follow`). Pure: the rows come already ranked.

import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { COPY_SIN_GANADOR_NETO, nombrarEquipos, sinGanadorNeto } from '@/golf/ronda-libre/resultado-de-equipos'
import { formatVsPar } from '@/golf/share/vs-par'
import { COPY_CLASIFICACION_BRUTA, COPY_SCORE_BRUTO } from '@/lib/vista-publica-copy'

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
  /** Net decides the competition and this reader only sees the gross: its first place may not be who won. */
  netHidden?: boolean
}

/** "Los Tigres · Thru 5". */
export function teamTitle(team: Pick<TeamRow, 'name' | 'thru'>, totalHoles: number): string {
  return `${team.name} · ${THRU_LABEL} ${formatThru(team.thru, totalHoles)}`
}

const grossScore = ({ gross }: TeamRow) => `${formatVsPar(gross.vsPar)} (${gross.strokes})`

/** "-3 neto (19 gross)" when net decides; "-1 (19)" when gross does; "Gross -1 (19)" for a gross in a net competition. */
function teamScore(team: TeamRow): string {
  if (team.netVsPar != null) return `${formatVsPar(team.netVsPar)} neto (${team.gross.strokes} gross)`
  return team.netHidden || team.missingHandicap ? `${COPY_SCORE_BRUTO} ${grossScore(team)}` : grossScore(team)
}

/** "Pos T2": a notification has no column header to say what the number is. null = no place. */
export function placeLabel(position: string | null): string | null {
  return position && `Pos ${position}`
}

/** "Pos T2 · -3 neto (19 gross)". */
export function teamLine(team: TeamRow): string {
  return [placeLabel(team.position), teamScore(team)].filter(Boolean).join(' · ')
}

/** Who won: "Los Tigres · -8 neto (54 gross)"; tied, "Los Tigres y Las Águilas · -8 neto"; with the net hidden, "Clasificación gross: …". null = nobody scored. */
export function winnersLine(teams: readonly TeamRow[]): string | null {
  const started = teams.filter((t) => t.thru > 0)
  const winners = started.length === 1 ? started : started.filter((t) => esPrimerLugar(t.position))
  if (winners.length === 0) return null
  if (sinGanadorNeto(teams.map((t) => ({ diff: t.netVsPar ?? t.gross.vsPar, holesPlayed: t.thru, sinHandicap: t.missingHandicap })))) {
    return COPY_SIN_GANADOR_NETO
  }
  const [first] = winners
  const names = nombrarEquipos(winners.map((t) => t.name))
  if (first.netHidden) return `${COPY_CLASIFICACION_BRUTA}: ${names} · ${winners.length === 1 ? grossScore(first) : formatVsPar(first.gross.vsPar)}`
  const score = winners.length === 1 ? teamScore(first) : `${formatVsPar(first.netVsPar ?? first.gross.vsPar)}${first.netVsPar == null ? '' : ' neto'}`
  return `${names} · ${score}`
}

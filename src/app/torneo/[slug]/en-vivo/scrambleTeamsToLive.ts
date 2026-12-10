import type { ScrambleTeamResult, BestBallTeamResult } from '@/golf/formats'
import { golpesDeLaVuelta } from '@/golf/leaderboard/neto-en-vivo'
import type { LiveTeam, LivePlayer } from './types'

/** Nombres de jugadores por teamId (para la columna "Jugadores"). */
export type TeamMemberNames = Record<string, string[]>

/** Clave de empate que agrega `rankTeamsWithCountback` (ausente en resultados sin ordenar). */
type ConClave = { claveEmpate?: string | null }

function nameToLivePlayer(name: string, i: number): LivePlayer {
  return {
    id: `member-${i}`,
    name,
    // Sin `handicap_index`: el board de equipos no lo muestra (y 0 sería un centinela).
    scores_per_hole: [],
    gross_total: 0,
    vs_par: 0,
    thru: 0,
    clave_empate: null, // miembro de equipo: no tiene posición propia
  }
}

/**
 * Mapea los resultados del motor scramble a `LiveTeam` para `TeamLeaderboard`.
 * `team_total` y `vs_par` se eligen por modo (neto/gross).
 */
export function scrambleResultsToLiveTeams(
  results: (ScrambleTeamResult & ConClave)[],
  memberNames: TeamMemberNames,
  modo: 'gross' | 'neto',
): LiveTeam[] {
  return results.map((r) => ({
    id: r.teamId,
    name: r.teamNombre,
    players: (memberNames[r.teamId] ?? []).map(nameToLivePlayer),
    team_scores_per_hole: r.holes.map((h) => h.gross ?? 0),
    team_total: modo === 'neto' ? r.totalNeto : r.totalGross,
    vs_par: modo === 'neto' ? r.overUnderNeto : r.overUnderGross,
    thru: r.holesPlayed,
    clave_empate: r.claveEmpate,
    ...brutoYTarjeta(r, r.holes.map((h) => ({ numero: h.numero, par: h.par, gross: h.gross })), modo),
    // El handicap del equipo solo viaja con el neto (en la vista bruta ni existe como clave).
    ...(modo === 'neto' ? { hcp_equipo: r.teamHandicap, golpes_recibidos: golpesDeLaVuelta(r) } : {}),
  }))
}

/** Lo común a los formatos de equipo: modo, bruto y hoyo a hoyo bruto (todo público). */
function brutoYTarjeta(
  r: { totalGross: number; overUnderGross: number },
  hoyos: NonNullable<LiveTeam['hoyos']>,
  modo: 'gross' | 'neto',
): Pick<LiveTeam, 'modo' | 'gross_total' | 'gross_vs_par' | 'hoyos'> {
  return { modo, gross_total: r.totalGross, gross_vs_par: r.overUnderGross, hoyos }
}

/**
 * Mapea los resultados del motor best_ball a `LiveTeam` para `TeamLeaderboard`.
 * El score por hoyo del equipo es la mejor bola (neto o gross según modo); el
 * total y vs_par se eligen por modo, igual que scramble/foursome.
 */
export function bestBallResultsToLiveTeams(
  results: (BestBallTeamResult & ConClave)[],
  memberNames: TeamMemberNames,
  modo: 'gross' | 'neto',
): LiveTeam[] {
  return results.map((r) => ({
    id: r.teamId,
    name: r.teamNombre,
    players: (memberNames[r.teamId] ?? []).map(nameToLivePlayer),
    team_scores_per_hole: r.holes.map((h) => (modo === 'neto' ? h.teamNeto : h.teamGross) ?? 0),
    team_total: modo === 'neto' ? r.totalNeto : r.totalGross,
    vs_par: modo === 'neto' ? r.overUnderNeto : r.overUnderGross,
    thru: r.holesPlayed,
    clave_empate: r.claveEmpate,
    ...brutoYTarjeta(r, r.holes.map((h) => ({ numero: h.numero, par: h.par, gross: h.teamGross })), modo),
  }))
}

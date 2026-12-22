// src/lib/data/tournaments/equipos-del-board.ts
//
// La tabla de EQUIPOS de un torneo (scramble, foursome, mejor bola), armada en UN
// lugar para /torneo/[slug] y /en-vivo (y sus rutas cacheables). Antes cada
// pantalla repetía la cadena fetch → motor → mapeo, y la regla de WD/DQ de
// equipos (#813) habría quedado copiada dos veces.
//
// WD/DQ (decisiones de Juanjo, 17-nov):
//  - Foursome: el equipo con un miembro WD/DQ va al pie (Regla 22).
//  - Scramble: el equipo sigue; el miembro va marcado "· WD"/"· DQ".
//  - Mejor bola: el equipo sigue con el miembro marcado; los golpes del DQ no
//    cuentan, y si un hoyo anotado queda sin compañero válido, el equipo va al pie
//    como DQ (Reglas 3.3c / 23.2b).

import type { SupabaseClient } from '@supabase/supabase-js'
import { isSharedBallFormat } from '@/golf/formats'
import type { WithdrawnEntry } from '@/app/torneo/[slug]/types'
import type { LiveTeam } from '@/app/torneo/[slug]/en-vivo/types'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import type { CourseHole } from '@/golf/leaderboard/types'
import type { LeerIndicesDePerfil } from '@/lib/data/indices-de-perfil-lectura'
import type { TeamStandingForPodium } from '@/golf/leaderboard/compute-tournament-results'
import { computeBestBallStandings, computeFoursomeStandings, computeScrambleStandings } from '@/golf/leaderboard/team-standings'
import { bestBallResultsToLiveTeams, scrambleResultsToLiveTeams } from '@/app/torneo/[slug]/en-vivo/scrambleTeamsToLive'
import { fetchBestBallTeams, fetchScrambleTeams, type EstadoPorTarjeta } from './teamLeaderboard'
import { separarEquiposFuera } from './fuera-del-ranking'
import { hoyosDeLaRondaDelTorneo } from '@/golf/torneo/tarjeta-del-grupo'
import { netoEnVivoRestaElHcpCompleto } from '@/golf/leaderboard/neto-en-vivo'
import { torneoPorJugarOEnJuego } from '@/golf/tournament-live-status'

export interface EquiposDelBoard {
  /** Equipos que compiten, ya ordenados (podio y resultados del cierre). */
  ordenados: TeamStandingForPodium[]
  /** Lo mismo, como filas de la tabla. */
  live: LiveTeam[]
  /** Nombres por equipo (con la marca del WD/DQ), para el podio y los resultados. */
  memberNames: Record<string, string[]>
  /** El pie de la tabla de equipos (equipos WD/DQ). */
  fuera: WithdrawnEntry[]
}

/**
 * `null` si el torneo no es de equipos o todavía no hay equipos armados (la
 * pantalla cae a la tabla individual). Los errores de la base se LANZAN: cada
 * pantalla decide cómo degradar.
 */
export async function armarEquiposDelBoard(
  supabase: SupabaseClient,
  args: {
    tournamentId: string
    /** Formato REAL del torneo (decide la regla de equipos). */
    formatoReal: string | null
    /** Formato y modo con los que se calcula y ordena (los de la vista). */
    formato: FormatoJuego
    modo: ModoJuego
    courseHoles: CourseHole[]
    parTotal: number
    totalHoyos: number
    /**
     * `tournaments.hoyo_inicio`: un torneo de 9 por el 10 rankea los hoyos 10-18 (`hoyosDeLaRondaDelTorneo`, efectivo
     * según `formatoReal`). Se lee del torneo y no de cada tarjeta: la tarjeta copió este mismo valor efectivo al
     * iniciar, y par y hándicap del board son del torneo; hoyos distintos por equipo no serían comparables.
     */
    hoyoInicio: number | null | undefined
    /** `tournaments.status`: con el torneo en juego, una copa de 9 muestra el neto en vivo (`netoEnVivoRestaElHcpCompleto`). */
    status: string | null
    leerIndices: LeerIndicesDePerfil
    porTarjeta: EstadoPorTarjeta
  },
): Promise<EquiposDelBoard | null> {
  const { formato, modo, courseHoles, parTotal, totalHoyos } = args
  const modoLive = modo as 'gross' | 'neto'
  // Los hoyos que juega la ronda (`hoyosDeLaRondaDelTorneo`): par, SI, «thru» y countback salen de esos.
  const hoyos = hoyosDeLaRondaDelTorneo(args.hoyoInicio, totalHoyos, args.formatoReal)
  if (isSharedBallFormat(args.formatoReal)) {
    const netoEnVivo = netoEnVivoRestaElHcpCompleto({ hole_count: totalHoyos, formato: args.formatoReal, modo, status: args.status })
    const { teams, memberNames, salidaPorEquipo, followGroupByTeam, estadoPorEquipo, estadoScramblePorEquipo } = await fetchScrambleTeams(supabase, args.tournamentId, args.porTarjeta)
    if (teams.length === 0) return null
    // Foursome: un miembro fuera deja al equipo al pie (Regla 22). Scramble: solo sin ningún miembro compitiendo.
    const equipos = args.formatoReal === 'foursome'
      ? separarEquiposFuera(computeFoursomeStandings(teams, memberNames, courseHoles, parTotal, formato, modo, hoyos, netoEnVivo), estadoPorEquipo, modoLive)
      : separarEquiposFuera(computeScrambleStandings(teams, courseHoles, parTotal, formato, modo, hoyos, netoEnVivo), estadoScramblePorEquipo, modoLive)
    return { ordenados: equipos.enRanking, live: withFollowGroup(conSalida(scrambleResultsToLiveTeams(equipos.enRanking, memberNames, modoLive), salidaPorEquipo, args.status), followGroupByTeam), memberNames, fuera: equipos.fuera }
  }
  if (args.formatoReal === 'best_ball') {
    const { teams, memberNames, salidaPorEquipo, followGroupByTeam, estadoPorEquipo } = await fetchBestBallTeams(supabase, args.tournamentId, parTotal, args.leerIndices, args.porTarjeta)
    if (teams.length === 0) return null
    const equipos = separarEquiposFuera(computeBestBallStandings(teams, courseHoles, parTotal, formato, modo, hoyos), estadoPorEquipo, modoLive)
    return { ordenados: equipos.enRanking, live: withFollowGroup(conSalida(bestBallResultsToLiveTeams(equipos.enRanking, memberNames, modoLive), salidaPorEquipo, args.status), followGroupByTeam), memberNames, fuera: equipos.fuera }
  }
  return null
}

/** Cada fila con la hora de salida de su equipo (la tabla la muestra mientras el equipo no juega). */
function conSalida(live: LiveTeam[], salidaPorEquipo: Record<string, string | null>, status: string | null): LiveTeam[] {
  // Con el torneo cerrado, la pareja que nunca salió no muestra su hora como si aún fuera a salir.
  if (!torneoPorJugarOEnJuego(status)) return live
  return live.map((t) => ({ ...t, salida: salidaPorEquipo[t.id] ?? null }))
}

function withFollowGroup(live: LiveTeam[], followGroupByTeam: Record<string, string>): LiveTeam[] {
  return live.map((t) => (followGroupByTeam[t.id] ? { ...t, follow_group_id: followGroupByTeam[t.id] } : t))
}

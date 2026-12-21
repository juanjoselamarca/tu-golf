import {
  calcularScramble, ordenarEquiposScramble,
  calcularFoursome, ordenarEquiposFoursome,
  calcularBestBall, ordenarEquiposBestBall,
} from '@/golf/formats'
import type {
  ScrambleTeam, ScrambleTeamResult, FoursomeTeamResult,
  BestBallTeam, BestBallTeamResult,
} from '@/golf/formats'
import type { FormatoJuego, ModoJuego } from '@/golf/core/rules'
import type { EquipoConClaveDeEmpate } from './team-tiebreak'
import { conNetoEnVivo } from './neto-en-vivo'

type Hole = { numero: number; par: number; stroke_index: number }

/**
 * Filtra el recorrido a los hoyos que se juegan en el round (`hoyosJugados`, de `hoyosDeLaRondaDelTorneo`).
 *
 * FUENTE ÚNICA del "set de hoyos del round" para el board de equipos. En prod los
 * torneos de 9h corren sobre canchas con `course_holes` numero 1..18, y los
 * callers (torneo/[slug]/page.tsx, en-vivo) pasan las 18 filas. Sin este filtro
 * los engines derivan `roundHoles = sortedHoles.length = 18` y entonces:
 *  (a) el team handicap NO se divide para 9h (`courseHandicapParaHoyos(H, 18) = H`)
 *      → reparten ~2× golpes en canchas donde el front-9 no es el split USGA impar;
 *  (b) el SI se normaliza sobre 18 (no-op si ya es válido 1..18) → el front-9
 *      conserva valores esparcidos y el 9h pierde golpes (bug "net +12");
 *  (c) el countback del desempate (#249) ve `holeCount=18` → cae al card-off.
 * `hoyosJugados` omitido = sin filtro (compat: el path ronda-libre ya pasa sus hoyos).
 *
 * Filtra por el SET de hoyos, no por `numero <= N`: un torneo de 9 hoyos que sale por el 10 juega 10..18. Con el
 * filtro viejo el board de ese torneo quedaba vacío (sus scores van con las claves "10".."18") y el par, el SI y el
 * countback salían de la ida. Con 10..18 los motores rankean el SI en esos nueve y el countback (últimos 6/3/1 por
 * número de hoyo) lee 13-18, 16-18 y 18.
 */
function holesDelRound(holes: Hole[], hoyosJugados?: readonly number[]): Hole[] {
  if (hoyosJugados == null) return holes
  const jugados = new Set(hoyosJugados)
  return holes.filter((h) => jugados.has(h.numero))
}

/**
 * Compone el motor de scramble en standings ordenados de equipos.
 * Pura y defensiva: un equipo sin scores devuelve holesPlayed 0 sin crashear.
 */
export function computeScrambleStandings(
  teams: ScrambleTeam[],
  holes: Hole[],
  parTotal: number,
  formato: FormatoJuego,
  modo: ModoJuego,
  hoyosJugados?: readonly number[],
  /** Copa de 9 en juego (`netoEnVivoRestaElHcpCompleto`): el neto resta el hándicap completo desde el hoyo 1. */
  netoEnVivoConHcpCompleto = false,
): EquipoConClaveDeEmpate<ScrambleTeamResult>[] {
  const hs = holesDelRound(holes, hoyosJugados)
  const results = teams.map((t) => calcularScramble(t, hs, parTotal))
  return ordenarEquiposScramble(netoEnVivoConHcpCompleto ? results.map(conNetoEnVivo) : results, formato, modo)
}

/**
 * Compone el motor de foursome en standings ordenados de equipos.
 *
 * Reusa los `ScrambleTeam` genéricos que devuelve `fetchScrambleTeams`
 * (id/nombre/scores + handicap guardado) y los mapea a `FoursomeTeam`: nombreA/B
 * salen de `memberNames` (sólo afectan el detalle de quién sale en cada hoyo, no
 * el total del board). El handicap de equipo es el ALMACENADO por quien creó el
 * equipo, así que el neto del board cuadra con la tarjeta en cancha.
 *
 * Pura y defensiva: un equipo sin scores devuelve holesPlayed 0 sin crashear.
 */
export function computeFoursomeStandings(
  teams: ScrambleTeam[],
  memberNames: Record<string, string[]>,
  holes: Hole[],
  parTotal: number,
  formato: FormatoJuego,
  modo: ModoJuego,
  hoyosJugados?: readonly number[],
  /** Copa de 9 en juego (`netoEnVivoRestaElHcpCompleto`): el neto resta el hándicap completo desde el hoyo 1. */
  netoEnVivoConHcpCompleto = false,
): EquipoConClaveDeEmpate<FoursomeTeamResult>[] {
  const hs = holesDelRound(holes, hoyosJugados)
  const results = teams.map((t) => {
    const names = memberNames[t.id] ?? []
    return calcularFoursome(
      {
        id: t.id,
        nombre: t.nombre,
        nombreA: names[0] ?? '',
        nombreB: names[1] ?? '',
        scores: t.scores,
        // Override con el handicap almacenado (paridad con scramble): el board
        // usa el mismo valor congelado que aplicó la tarjeta en cancha, así no
        // divergen si el índice de un jugador cambia mid-torneo.
        teamHandicap: t.teamHandicap,
        teamHandicapJuego: t.teamHandicapJuego,
      },
      hs,
      parTotal,
    )
  })
  return ordenarEquiposFoursome(netoEnVivoConHcpCompleto ? results.map(conNetoEnVivo) : results, formato, modo)
}

/**
 * Compone el motor de best_ball en standings ordenados de equipos.
 *
 * A diferencia de scramble/foursome (un score COMPARTIDO por equipo), best_ball
 * recibe `BestBallTeam` con los scores INDIVIDUALES de cada jugador y su course
 * handicap (ver `fetchBestBallTeams`). El motor toma la mejor bola neta (o gross)
 * por hoyo y suma. El neto coincide con la tarjeta en cancha (`calcBestBallTotals`)
 * porque ambos usan `strokesRecibidosEnHoyo` con el mismo course handicap.
 *
 * `formato` enruta el desempate en `scorePrimarioBestBall`: como el scorer de
 * best_ball sólo hace gross/neto (no stableford), pasamos el formato del torneo
 * (`'best_ball'`, ≠ `'stableford'`) y el orden cae a overUnder por `modo`.
 *
 * Pura y defensiva: un equipo sin scores devuelve holesPlayed 0 sin crashear.
 */
export function computeBestBallStandings(
  teams: BestBallTeam[],
  holes: Hole[],
  parTotal: number,
  formato: FormatoJuego,
  modo: ModoJuego,
  hoyosJugados?: readonly number[],
): EquipoConClaveDeEmpate<BestBallTeamResult>[] {
  const hs = holesDelRound(holes, hoyosJugados)
  const results = teams.map((t) => calcularBestBall(t, hs, parTotal))
  return ordenarEquiposBestBall(results, formato, modo)
}

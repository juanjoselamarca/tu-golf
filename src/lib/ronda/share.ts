// El texto que acompaña al resultado de una ronda libre: el primer lugar es el de la tabla de la pantalla.

import type { TeamShareRow } from '@/lib/ronda/team-ranking'
import { buildMatchResult } from '@/lib/ronda/match'
import type { MatchResult } from '@/golf/formats/match-play'
import { parDelMatch } from '@/golf/ronda-libre/formato-tarjeta-de-grupo'
import { isTeamFormat } from '@/golf/formats'
import type { RondaLibre } from '@/types/ronda'
import { golpesDeLaTarjeta, posicionesDelLeaderboard, type LeaderboardEntry } from '@/lib/ronda/leaderboard'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { COPY_SIN_GANADOR_NETO, equiposEnElPrimerLugar, juegaContraElPar, nombrarEquipos, sinGanadorNeto } from '@/golf/ronda-libre/resultado-de-equipos'
import { formatOverUnder } from '@/constants/golf'
import { etiquetaDeModalidad } from '@/golf/ronda-libre/etiqueta-modalidad'
import { NOMBRE_FORMATO_PERSONALIZADO, esFormatoPersonalizado } from '@/golf/formats/personalizado'
import { NOMBRE_FORMATO_SKINS, esFormatoSkins } from '@/golf/formats/skins/clave'
import { followRoundText } from '@/golf/share/copy'

const LLAMADO = 'Mira la tarjeta'

/** El resultado del match en una línea: el mismo en la página de la ronda y en la pantalla final del scorer. */
export function textoDelMatch(ronda: RondaLibre, mr: MatchResult | null): string {
  const cancha = ronda.course_name
  // Sin marcador calculable no se inventa uno: la tarjeta está en el link.
  if (!mr || mr.holesPlayed === 0) return `Match Play en ${cancha} — ${LLAMADO}`
  const par = parDelMatch(ronda.ronda_libre_jugadores)
  if (!par || !mr.isFinished || !mr.winner) return `Match Play: ${mr.display} en ${cancha} — ${LLAMADO}`
  const ganador = par[mr.winner === 'a' ? 0 : 1].nombre
  return `${ganador} ganó ${mr.display} en ${cancha} — ${etiquetaDeModalidad(ronda.modo_juego, ronda.formato_juego)}`
}

export interface BuildShareTextArgs {
  ronda: RondaLibre | null
  /** La tabla de la pantalla (`buildLeaderboard`), ya ordenada según el modo y el formato. */
  leaderboard: readonly LeaderboardEntry[]
  /** El ranking de equipos de la pantalla (`rankTeams`); vacío si la ronda es individual. */
  equipos: readonly TeamShareRow[]
  parMap: Record<number, number>
  siMap: Record<number, number>
  courseHcpMap: Record<string, number>
  isFinished: boolean
}

/** El primer lugar de la tabla: quién (o quiénes, si empatan), con qué resultado y si compite contra alguien. */
interface PrimerLugar {
  nombres: string[]
  /** null: empatan en la tabla, pero sin cancha no hay un número que compartan. */
  resultado: string | null
  hayRival: boolean
}

function primerLugarDeEquipos(ronda: RondaLibre, equipos: readonly TeamShareRow[]): PrimerLugar | null {
  const neto = ronda.modo_juego === 'neto'
  // Con un equipo sin su hándicap en neto no se nombra a nadie: ese hándicap puede dar vuelta el resultado.
  if (neto && sinGanadorNeto(equipos)) return null
  const primeros = equiposEnElPrimerLugar(equipos)
  if (primeros.length === 0) return null
  const rotulo = !neto ? '' : primeros[0].sinHandicap ? ' gross' : ' neto'
  return {
    nombres: primeros.map(e => e.nombre),
    resultado: `${formatOverUnder(primeros[0].diff)}${rotulo}`,
    hayRival: !juegaContraElPar(equipos.length),
  }
}

function primerLugarIndividual(
  ronda: RondaLibre, leaderboard: readonly LeaderboardEntry[], hayCancha: boolean,
): PrimerLugar | null {
  const posiciones = posicionesDelLeaderboard(leaderboard, ronda.formato_juego)
  const primeros = leaderboard.filter((_, i) => esPrimerLugar(posiciones[i]))
  if (primeros.length === 0) return null
  const lider = primeros[0]
  const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)
  const total = golpesDeLaTarjeta(lider.scores, hoyos)
  const mismosGolpes = primeros.every(j => golpesDeLaTarjeta(j.scores, hoyos) === total)
  const resultado = ronda.formato_juego === 'stableford' ? `${lider.stablefordPts} pts`
    : ronda.modo_juego === 'neto' ? `${formatOverUnder(lider.vsPar)} neto`
      : !hayCancha ? (mismosGolpes ? `${total} golpes` : null)
        // Empatados en vs par con distinta cantidad de hoyos no tienen los mismos golpes: va solo lo que comparten.
        : mismosGolpes ? `${total} (${formatOverUnder(lider.vsPar)})` : formatOverUnder(lider.vsPar)
  return { nombres: primeros.map(j => j.nombre), resultado, hayRival: leaderboard.length > 1 }
}

/**
 * Texto para compartir por sistema/WhatsApp. El primer lugar es el de la TABLA que se ve en pantalla
 * (`leaderboard` / `equipos`): antes se recalculaba acá por golpes brutos y, en una ronda neta, el mensaje nombraba
 * líder a otro (#1277). Con empate van los empatados; el neto se rotula. En juego no lleva scores: el link muestra los de
 * ahora (Juanjo, 31-dic-2026).
 */
export function buildShareText({
  ronda, leaderboard, equipos, parMap, siMap, courseHcpMap, isFinished,
}: BuildShareTextArgs): string {
  if (!ronda) return 'Sigue la ronda en vivo en Golfers+'
  const mr = buildMatchResult(ronda, parMap, siMap, courseHcpMap)
  if (!isFinished) return followRoundText(ronda.course_name)
  const cancha = ronda.course_name
  const jugadores = ronda.ronda_libre_jugadores
  const llamado = LLAMADO
  if (jugadores.length === 0 && equipos.length === 0) return `Ronda en ${cancha} — Golfers+`
  // Timba libre y Skins: sin líder por golpes ni por neto (sin el hándicap de los otros, el neto sería falso).
  if (esFormatoPersonalizado(ronda.formato_juego)) return `${NOMBRE_FORMATO_PERSONALIZADO} en ${cancha} — ${llamado}`
  if (esFormatoSkins(ronda.formato_juego)) return `${NOMBRE_FORMATO_SKINS} en ${cancha} — ${llamado}`

  // Match Play
  if (mr) return textoDelMatch(ronda, mr)

  if (isTeamFormat(ronda.formato_juego) && ronda.modo_juego === 'neto' && sinGanadorNeto(equipos)) {
    return `${COPY_SIN_GANADOR_NETO} en ${cancha} — ${llamado}`
  }
  const primero = isTeamFormat(ronda.formato_juego)
    ? primerLugarDeEquipos(ronda, equipos)
    : primerLugarIndividual(ronda, leaderboard, Object.keys(parMap).length > 0)
  if (!primero) return `Ronda en ${cancha} — ${llamado}`

  const { nombres, resultado, hayRival } = primero
  if (nombres.length > 1) {
    const quienes = nombres.length <= 3 ? nombrarEquipos(nombres) : `${nombres.length} en el primer lugar`
    return `Empate${resultado ? ` en ${resultado}` : ''}: ${quienes}. ${cancha} — ${llamado}`
  }
  const verbo = hayRival ? 'ganó con' : 'hizo'
  return `${nombres[0]} ${verbo} ${resultado} en ${cancha} — ${llamado}`
}

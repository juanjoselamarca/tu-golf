// ─── Builder de datos para compartir el leaderboard ─────────────────────────
// Extraído del componente monolítico [codigo]/page.tsx (job "Resultados v2").
// La construcción de LeaderboardShareData se duplicaba inline en el cuadro
// ganador y en el botón "Compartir leaderboard". Centralizado, behavior-preserving.

import type { LeaderboardShareData } from '@/lib/share-card'
import { rankTeams, type TeamShareRow } from '@/lib/ronda/team-ranking'
import { buildMatchResult } from '@/lib/ronda/match'
import { isTeamFormat } from '@/golf/formats'
import type { RondaLibre } from '@/types/ronda'
import { posicionesDelLeaderboard, type LeaderboardEntry } from '@/lib/ronda/leaderboard'
import type { Equipo } from '@/app/ronda-libre/[codigo]/types'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { COPY_SIN_GANADOR_NETO, equiposEnElPrimerLugar, juegaContraElPar, nombrarEquipos, sinGanadorNeto } from '@/golf/ronda-libre/resultado-de-equipos'
import { formatOverUnder } from '@/constants/golf'
import { etiquetaDeModalidad } from '@/golf/ronda-libre/etiqueta-modalidad'
import { NOMBRE_FORMATO_PERSONALIZADO, esFormatoPersonalizado } from '@/golf/formats/personalizado'
import { NOMBRE_FORMATO_SKINS, esFormatoSkins } from '@/golf/formats/skins/clave'
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'

export interface BuildShareDataArgs {
  ronda: RondaLibre
  leaderboard: LeaderboardEntry[]
  equipos: Equipo[]
  parMap: Record<number, number>
  siMap: Record<number, number>
  courseHcpMap: Record<string, number>
  fechaDisplay: string
  codigo: string
  isFinished: boolean
}

/** Construye el payload para `compartirLeaderboard`, incluyendo match result y ranking de equipos. */
export function buildLeaderboardShareData({
  ronda, leaderboard, equipos, parMap, siMap, courseHcpMap, fechaDisplay, codigo, isFinished,
}: BuildShareDataArgs): LeaderboardShareData {
  const isStableford = ronda.formato_juego === 'stableford'
  // El lugar de cada jugador es el de la tabla: una sola cuenta para pantalla e imagen.
  const posiciones = posicionesDelLeaderboard(leaderboard, ronda.formato_juego)
  // En neto, el jugador sin índice va al final, sin puesto y con su gross rotulado: igual que en la tabla.
  // Timba libre y Skins: la imagen no ordena jugadores por golpes ni por neto (su resultado vive en `GET /juego`).
  const juegoPropio = esJuegoConPlata(ronda.formato_juego)
  // Formatos por equipo: ranking de equipos para la card.
  const teams = isTeamFormat(ronda.formato_juego) && equipos.length > 0 && Object.keys(parMap).length > 0
    ? rankTeams({
        equipos,
        jugadores: ronda.ronda_libre_jugadores,
        parMap, siMap, courseHcpMap,
        holes: ronda.holes,
        hoyoInicio: ronda.hoyo_inicio,
        formato: ronda.formato_juego,
        modo: ronda.modo_juego,
      })
    : undefined
  const shareData: LeaderboardShareData = {
    texto: buildShareText({ ronda, leaderboard, equipos: teams ?? [], parMap, siMap, courseHcpMap, isFinished }),
    players: juegoPropio ? [] : leaderboard.flatMap((j, i) => j.holesPlayed > 0 ? [{
      nombre: j.nombre,
      vsPar: isStableford && !j.sinIndice ? j.stablefordPts : j.vsPar,
      // Los golpes anotados (en neto, menos los que recibió en esos hoyos): nunca un par supuesto más el vs par.
      golpes: golpesDeLaRonda(j, ronda) + (j.vsPar - j.vsParGross),
      holesPlayed: j.holesPlayed,
      totalHoles: ronda.holes,
      posicion: posiciones[i],
      ...(j.sinIndice ? { sinIndice: true as const } : {}),
    }] : []),
    courseName: ronda.course_name,
    fecha: fechaDisplay,
    rondaCodigo: codigo,
    isFinished,
    totalHoles: ronda.holes,
    formato_juego: ronda.formato_juego,
    modo_juego: ronda.modo_juego,
  }

  // Match Play: display ("3&2", "1 UP", "All Square") para la card.
  const mr = buildMatchResult(ronda, parMap, siMap, courseHcpMap)
  if (mr) {
    const jug = ronda.ronda_libre_jugadores
    shareData.matchResult = mr.display
    // `mr.winner` es null mientras se juega: el nombre grande es quien va arriba en el match, no el de menos golpes.
    shareData.matchWinner = mr.state > 0 ? jug[0].nombre : mr.state < 0 ? jug[1].nombre : undefined
    shareData.matchTerminado = mr.isFinished
  }

  if (teams) shareData.teams = teams

  return shareData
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
  const total = golpesDeLaRonda(lider, ronda)
  const mismosGolpes = primeros.every(j => golpesDeLaRonda(j, ronda) === total)
  const resultado = ronda.formato_juego === 'stableford' ? `${lider.stablefordPts} pts`
    : ronda.modo_juego === 'neto' ? `${formatOverUnder(lider.vsPar)} neto`
      : !hayCancha ? (mismosGolpes ? `${total} golpes` : null)
        // Empatados en vs par con distinta cantidad de hoyos no tienen los mismos golpes: va solo lo que comparten.
        : mismosGolpes ? `${total} (${formatOverUnder(lider.vsPar)})` : formatOverUnder(lider.vsPar)
  return { nombres: primeros.map(j => j.nombre), resultado, hayRival: leaderboard.length > 1 }
}

function golpesDeLaRonda(j: LeaderboardEntry, ronda: RondaLibre): number {
  return hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes).reduce((t, h) => t + (j.scores?.[String(h)] ?? 0), 0)
}

/**
 * Texto para compartir por sistema/WhatsApp. El primer lugar es el de la TABLA que se ve en pantalla
 * (`leaderboard` / `equipos`): antes se recalculaba acá por golpes brutos y, en una ronda neta, el mensaje nombraba
 * líder a otro (#1277). Con empate van los empatados; el neto se rotula.
 */
export function buildShareText({
  ronda, leaderboard, equipos, parMap, siMap, courseHcpMap, isFinished,
}: BuildShareTextArgs): string {
  if (!ronda) return 'Sigue la ronda en vivo en Golfers+'
  const cancha = ronda.course_name
  const jugadores = ronda.ronda_libre_jugadores
  const llamado = isFinished ? 'Mira la tarjeta' : 'Síguela en vivo'
  if (jugadores.length === 0 && equipos.length === 0) return `Ronda en ${cancha} — Golfers+`
  // Timba libre y Skins: sin líder por golpes ni por neto (sin el hándicap de los otros, el neto sería falso).
  if (esFormatoPersonalizado(ronda.formato_juego)) return `${NOMBRE_FORMATO_PERSONALIZADO} en ${cancha} — ${llamado}`
  if (esFormatoSkins(ronda.formato_juego)) return `${NOMBRE_FORMATO_SKINS} en ${cancha} — ${isFinished ? llamado : 'Síguelo en vivo'}`

  // Match Play
  const mr = buildMatchResult(ronda, parMap, siMap, courseHcpMap)
  if (mr) {
    if (mr.isFinished && mr.winner) {
      const ganador = mr.winner === 'a' ? jugadores[0].nombre : jugadores[1].nombre
      return `${ganador} ganó ${mr.display} en ${cancha} — ${etiquetaDeModalidad(ronda.modo_juego, ronda.formato_juego)}`
    }
    // Empatado tras el último hoyo ya no está en vivo, aunque nadie haya cerrado la ronda.
    const terminado = isFinished || mr.isFinished
    return `Match Play${terminado ? '' : ' en vivo'}: ${mr.display} en ${cancha} — ${terminado ? 'Mira la tarjeta' : llamado}`
  }

  if (isFinished && isTeamFormat(ronda.formato_juego) && ronda.modo_juego === 'neto' && sinGanadorNeto(equipos)) {
    return `${COPY_SIN_GANADOR_NETO} en ${cancha} — ${llamado}`
  }
  const primero = isTeamFormat(ronda.formato_juego)
    ? primerLugarDeEquipos(ronda, equipos)
    : primerLugarIndividual(ronda, leaderboard, Object.keys(parMap).length > 0)
  if (!primero) return isFinished ? `Ronda en ${cancha} — ${llamado}` : `Ronda en vivo en ${cancha} — Golfers+`

  const { nombres, resultado, hayRival } = primero
  if (nombres.length > 1) {
    const quienes = nombres.length <= 3 ? nombrarEquipos(nombres) : `${nombres.length} en el primer lugar`
    return `Empate${resultado ? ` en ${resultado}` : ''}: ${quienes}. ${cancha} — ${llamado}`
  }
  const verbo = !isFinished ? (ronda.formato_juego === 'stableford' ? 'lleva' : 'va') : hayRival ? 'ganó con' : 'hizo'
  return `${nombres[0]} ${verbo} ${resultado} en ${cancha} — ${llamado}`
}

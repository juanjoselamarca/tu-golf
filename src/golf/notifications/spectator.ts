// src/golf/notifications/spectator.ts
//
// Notificación persistente del ESPECTADOR de una ronda libre — fuente única.
//
// La misma función arma título, cuerpo, tag y URL tanto en el cliente (Service
// Worker local, app abierta) como en el servidor (/api/push/round-update, app
// cerrada). Antes el título se armaba en dos lugares con `H${maxHole}` y con
// cero hoyos jugados mostraba "H0" (inbox f6cca8e3, 25-sep-2026): "H0" no es
// un hoyo, es "todavía nadie terminó un hoyo".
//
// Avance con la convención del PGA Tour (src/golf/leaderboard/thru.ts):
// Thru = hoyos TERMINADOS. Vs-par con formatVsPar (src/golf/share/vs-par.ts).
//
// Puro: sin DOM, sin React, sin Supabase.

import { formatVsPar } from '@/golf/share/vs-par'
import { esNumeroSuelto, partesDelNombre } from '@/lib/iniciales'
import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import { nombreDelJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import { teamLine, teamTitle, winnersLine, type TeamRow } from './team-notification'

// ── Tags (deben coincidir con public/sw.js) ──
export const TAG_PLAYER = 'golfers-player-round'
export const TAG_SPECTATOR_PREFIX = 'golfers-spectator-'

/** Tag por ronda: el SO reemplaza la notificación anterior con el mismo tag. */
export function spectatorTag(codigo: string): string {
  return `${TAG_SPECTATOR_PREFIX}${codigo}`
}

/** Scramble and foursome: one per team. The service worker finds every team of a round by the part before the "/". */
export function spectatorTeamTag(codigo: string, teamId: string): string {
  return `${spectatorTag(codigo)}/${teamId}`
}

/** Cuántos jugadores caben en la línea colapsada de la notificación. */
export const MAX_PLAYERS_IN_BODY = 4

export const SPECTATOR_COPY = {
  notStarted: 'Por comenzar',
  noScoresYet: 'Aún sin puntajes',
  finalResult: 'Resultado final',
} as const

export interface SpectatorPlayer {
  nombre: string
  /** vs-par de los hoyos jugados (0 sin jugar: NO significa "even"). */
  vsPar: number
  /** Hoyos TERMINADOS. */
  holesCompleted: number
  totalHoles: number
}

export interface SpectatorNotificationInput {
  courseName: string
  codigo: string
  players: SpectatorPlayer[]
  /** Hoyos de la ronda (9/18). Si falta, se toma el máximo declarado por los jugadores. */
  totalHoles?: number
  finished?: boolean
  /** Hoyos que cerró todo el grupo (`hoyosCerradosPorElGrupo`): el «Thru» del aviso. */
  hoyosCerrados: number
  /**
   * Formato de la ronda. Timba libre y Skins (`esJuegoConPlata`) tienen su propio resultado (puntos o skins): el
   * aviso no los ordena por golpes, que darían un ganador falso. Sin formato, stroke play.
   */
  formato?: string | null
}

export interface SpectatorNotification {
  title: string
  body: string
  tag: string
  url: string
  finished: boolean
}

function hasStarted(p: SpectatorPlayer): boolean {
  return p.holesCompleted > 0
}

/** ¿Alguien del grupo ya terminó un hoyo? */
export function hasAnyScore(players: SpectatorPlayer[]): boolean {
  return players.some(hasStarted)
}

/**
 * ¿Corresponde avisar al espectador? Fuente única del cliente (app abierta,
 * botón "Seguir") y del servidor (push con la app cerrada).
 *
 * Una ronda EN CURSO se avisa recién cuando el grupo cierra su primer hoyo: el
 * aviso es un resumen por hoyo, no uno por cada puntaje (LB Open, 10-dic-2026).
 * El resultado final sale SIEMPRE, aunque la ronda se cierre vacía: es lo que
 * cierra el ciclo del seguidor (retira su watcher) y es la verdad.
 */
export function shouldNotifySpectators(hoyosCerrados: number, finished: boolean): boolean {
  return finished || hoyosCerrados > 0
}

/**
 * Orden PGA: los que ya juegan primero (mejor vs-par arriba); los que no
 * empezaron al final, en el orden en que vinieron.
 */
export function sortSpectatorPlayers(players: SpectatorPlayer[]): SpectatorPlayer[] {
  const started = players.filter(hasStarted).sort((a, b) => a.vsPar - b.vsPar)
  const pending = players.filter(p => !hasStarted(p))
  return [...started, ...pending]
}

/**
 * El apellido paterno de `partesDelNombre` (fuente única, la misma del titular de la copa): nunca la cola del nombre
 * («Sr.», «Jr.», «B.») ni el materno. Antes tomaba la última palabra y el padre del LB Open salía «Sr. -1».
 */
export function lastName(nombre: string): string {
  const p = partesDelNombre(nombre)
  // Un número al final es cola (nunca apellido) y es lo que distingue a uno de otro: va con él. «Invitado 1» entero
  // (antes «Invitado»), «Juan Pérez 2» → «Pérez 2» (antes «2»).
  if (p.sufijo && esNumeroSuelto(p.sufijo)) return p.apellido ? `${p.apellido} ${p.sufijo}` : p.completo
  if (p.apellido) return p.apellido
  // Sin apellido (una palabra, o un equipo «Los Tigres»): la última palabra sin la cola, como siempre.
  const sinCola = p.sufijo ? p.completo.slice(0, p.completo.length - p.sufijo.length).trim() : p.completo
  const palabras = sinCola.split(/\s+/).filter(Boolean)
  return palabras[palabras.length - 1] || nombre
}

/**
 * Línea colapsada del cuerpo: "Lamarca -3 | González -1 | Silva —".
 * Sin nadie jugando → copy honesto, nunca "Lamarca E" (E sería mentir: no
 * está even, no empezó).
 *
 * Sin GWI: el servidor (app cerrada) no puede calcularlo barato (necesita
 * historial + patrones de cada jugador) y la notificación tiene que decir lo
 * mismo por los dos caminos. El GWI vive en el marcador.
 */
export function buildCollapsedBody(players: SpectatorPlayer[], opciones?: { formato?: string | null; finished?: boolean }): string {
  if (!hasAnyScore(players) && !opciones?.finished) return SPECTATOR_COPY.noScoresYet
  // Juego con plata: el ranking es de puntos o skins (la tabla del juego), no de golpes. Sin ranking en el aviso.
  const juego = nombreDelJuegoConPlata(opciones?.formato)
  if (juego) return opciones?.finished ? `${juego}: toca para ver el resultado.` : `${juego}: toca para ver la tabla.`
  if (!hasAnyScore(players)) return SPECTATOR_COPY.noScoresYet
  return sortSpectatorPlayers(players)
    .slice(0, MAX_PLAYERS_IN_BODY)
    .map(p => hasStarted(p)
      ? `${lastName(p.nombre)} ${formatVsPar(p.vsPar)}`
      : `${lastName(p.nombre)} —`)
    .join(' | ')
}

function resolveTotalHoles(input: SpectatorNotificationInput): number {
  if (input.totalHoles && input.totalHoles > 0) return input.totalHoles
  return input.players.reduce((m, p) => Math.max(m, p.totalHoles || 0), 0)
}

/**
 * Título de avance: "Club de Golf Los Leones · Thru 3", con los hoyos que cerró todo el grupo (no los del más
 * adelantado: el aviso sale cuando el grupo pasa el hoyo). Sin hoyos cerrados → "· Por comenzar". Ronda completa →
 * "· Thru F" (misma convención que el marcador).
 */
export function buildSpectatorTitle(courseName: string, hoyosCerrados: number, totalHoles: number): string {
  if (hoyosCerrados <= 0) return `${courseName} · ${SPECTATOR_COPY.notStarted}`
  return `${courseName} · ${THRU_LABEL} ${formatThru(hoyosCerrados, totalHoles)}`
}

export function buildSpectatorNotification(input: SpectatorNotificationInput): SpectatorNotification {
  const finished = input.finished === true
  const totalHoles = resolveTotalHoles(input)
  return {
    title: finished
      ? finalTitle(input.courseName)
      : buildSpectatorTitle(input.courseName, input.hoyosCerrados, totalHoles),
    body: buildCollapsedBody(input.players, { formato: input.formato, finished }),
    tag: spectatorTag(input.codigo),
    url: spectatorUrl(input.codigo, finished),
    finished,
  }
}

/** "Resultado final · Los Leones": the round's course, the tournament or whoever is followed. */
export function finalTitle(name: string): string {
  return `${SPECTATOR_COPY.finalResult} · ${name}`
}

function spectatorUrl(codigo: string, finished: boolean): string {
  return `/ronda-libre/${codigo}${finished ? '?finished=true' : ''}`
}

/** What the notifications of a shared-ball round read from it. */
export interface TeamRound {
  codigo: string
  courseName: string
  totalHoles: number
}

/**
 * A team closed a hole. Never `finished`, not even when the team ends its card: only the final of the round closes it,
 * and takes out the ones of every team.
 */
export function buildTeamSpectatorNotification(round: TeamRound, team: TeamRow): SpectatorNotification {
  return {
    title: teamTitle(team, round.totalHoles),
    body: teamLine(team),
    tag: spectatorTeamTag(round.codigo, team.id),
    url: spectatorUrl(round.codigo, false),
    finished: false,
  }
}

/** The round ended: a single notification with who won, instead of one per team. */
export function buildTeamsFinalNotification(round: TeamRound, teams: readonly TeamRow[]): SpectatorNotification {
  return {
    title: finalTitle(round.courseName),
    body: winnersLine(teams) ?? SPECTATOR_COPY.noScoresYet,
    tag: spectatorTag(round.codigo),
    url: spectatorUrl(round.codigo, true),
    finished: true,
  }
}

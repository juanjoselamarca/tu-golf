// ─── Dominio "compartir" · copy canónico ────────────────────────────────────
// Fuente ÚNICA del texto de share (con tildes correctas) y la marca. Cierra los
// bugs de la auditoría: "gano"/"quedo" sin tilde y la doble tagline. Decisión C
// del spec: tagline única "El golf amateur en español".
//
// Puro: sin DOM, sin React. Lo consumen los builders de `payload.ts`.

import { SITE_DOMAIN } from '@/lib/site-url'

/** Marca. */
export const BRAND = 'Golfers+'

/** Tagline única (decisión C; reemplaza "Primera plataforma de golf en español"). */
export const SHARE_TAGLINE = 'El golf amateur en español'

/** Firma de marca para el final del texto de share. */
const SIGNATURE = `${BRAND} — ${SITE_DOMAIN}`

/** "Jugué {gross} ({vsPar}) en {cancha}." — mi ronda, primera persona. */
export function myRoundText(p: { gross: number; vsParLabel: string; courseName: string }): string {
  return `Jugué ${p.gross} (${p.vsParLabel}) en ${p.courseName}. ${SIGNATURE}`
}

/** Resultado de ronda libre: ganador (con tilde) o empate. */
export function resultText(p: {
  winnerName: string | null
  isTie: boolean
  courseName: string
  scoreText: string
}): string {
  const head = p.isTie || !p.winnerName ? 'Empate épico' : `${p.winnerName} ganó`
  return `${head} en ${p.courseName}! Score: ${p.scoreText}. ${SIGNATURE}`
}

/** Posición en torneo (con tilde "quedó"). */
export function tournamentText(p: {
  playerName: string
  position: number
  tournamentName: string
  gross: number
}): string {
  const pos = Math.max(1, Math.trunc(p.position)) // nunca #0/negativo (CERO FALLOS)
  return `${p.playerName} quedó #${pos} en ${p.tournamentName}. Score: ${p.gross}. ${SIGNATURE}`
}

/** Título del link de una ronda en juego. */
export const LIVE_ROUND_TITLE = `${BRAND} — Ronda en vivo`

/** El link de una ronda en juego: sin scores, que quedarían viejos en el chat a los cinco minutos. */
export function followRoundText(courseName: string): string {
  return `Ronda en vivo en ${courseName}. Síguela hoyo a hoyo:`
}

/** Seguir una ronda/torneo en vivo. */
export function liveText(): string {
  return `Sigue mi ronda en vivo en ${BRAND}`
}

/**
 * El link de un torneo o evento en juego (ficha `/torneo/<slug>` o portada `/evento/<slug>`): FUENTE ÚNICA del texto.
 * Sirve a los dos que lo reciben por el mismo link (inbox 160688eb, Juanjo 10-dic: «ambos»): el que mira (en vivo) y
 * el que anota (el mismo link lo lleva a su tarjeta si está en un grupo). El link va después de los dos puntos.
 */
export function followTournamentText(tournamentName: string): string {
  return `${tournamentName} en vivo en ${BRAND}. Sigue el torneo o anota tu tarjeta aquí:`
}

/** Invitar a inscribirse en un torneo (el link de inscripción va después). */
export function inviteTournamentText(tournamentName: string): string {
  return `Te invito al torneo ${tournamentName} en ${BRAND}. Inscríbete acá:`
}

/** El torneo terminó: el link lleva a los resultados finales. */
export function tournamentResultText(tournamentName: string): string {
  return `Así terminó ${tournamentName} en ${BRAND}. Mira los resultados:`
}

/** Invitar a sumarse a anotar en una ronda libre ya creada. */
export function joinRoundText(): string {
  return `Únete a mi ronda en ${BRAND}`
}

/** Anotar el score de su equipo (un celular por equipo: al abrir el link elige su equipo). */
export function teamScorerText(): string {
  return `Anota el score de tu equipo en ${BRAND}`
}

/** El organizador le pasó la tarjeta de un grupo a un jugador: el mensaje que le manda con el link (sin voseo). */
export function anotadorDeTarjetaText(nombre: string, grupo: string): string {
  return `${nombre}, ahora anotas la tarjeta de ${grupo}. Ábrela aquí:`
}

/** Unirse a jugar (organizador comparte el link de inscripción). */
export function joinText(): string {
  return `Únete a jugar en ${BRAND}`
}

/** Copy fijo de invitación general a la app (port fiel de InvitarAmigos, con
 *  "tAIger+" y "Gratis" — palabras de marca/valor que no se pierden). */
export const INVITE_TITLE = `${BRAND} — Scoring en vivo y coaching con IA`
export const INVITE_TEXT = `Registra tus rondas de golf, mide tu índice y mejora con tAIger+. Gratis.`

// ─── Dominio "compartir" · builders de SharePayload ─────────────────────────
// Arman el `SharePayload` único que consume `useShare` (UI), combinando el copy
// canónico (`copy.ts`) con la url y la imagen opcional. Puros: reciben datos ya
// cargados (primitivos), sin Supabase ni shapes de superficie — las superficies
// adaptan sus datos a estos inputs, no al revés.
//
// Spec: `docs/superpowers/specs/2026-06-17-compartir-unificado-design.md`.

import type { SharePayload, ShareImageSpec } from './types'
import { SITE_URL } from '@/lib/site-url'
import {
  BRAND,
  myRoundText,
  resultText,
  tournamentText,
  liveText,
  followTournamentText,
  joinText,
  joinRoundText,
  teamScorerText,
  anotadorDeTarjetaText,
  INVITE_TITLE,
  INVITE_TEXT,
  inviteTournamentText,
  tournamentResultText,
} from './copy'
import { rutaDeLaFichaDelTorneo, rutaDelEvento } from '@/golf/torneo/entrada-del-evento'
import { motivoSinScores, torneoVisiblePublicamente } from '@/golf/tournament-status'

/** Mi ronda (primera persona): "Jugué 82 (+10) en Los Leones". */
export function buildRoundShare(input: {
  gross: number
  vsParLabel: string
  courseName: string
  url: string
  image?: ShareImageSpec
}): SharePayload {
  return {
    title: `Mi ronda — ${BRAND}`,
    text: myRoundText(input),
    url: input.url,
    image: input.image,
  }
}

/** Resultado de ronda libre (ganador/empate): "Pedro ganó en X! Score: ...". */
export function buildResultShare(input: {
  winnerName: string | null
  isTie: boolean
  courseName: string
  scoreText: string
  url: string
  image?: ShareImageSpec
}): SharePayload {
  return {
    title: `Resultado — ${BRAND}`,
    text: resultText(input),
    url: input.url,
    image: input.image,
  }
}

/** Posición en torneo: "Ana quedó #3 en Copa Verano. Score: ...". */
export function buildTournamentShare(input: {
  playerName: string
  position: number
  tournamentName: string
  gross: number
  url: string
  image?: ShareImageSpec
}): SharePayload {
  return {
    title: input.tournamentName,
    text: tournamentText(input),
    url: input.url,
    image: input.image,
  }
}

/** Seguir una ronda/torneo en vivo. */
export function buildLiveShare(input: { url: string }): SharePayload {
  return { title: BRAND, text: liveText(), url: input.url }
}

/** Seguir un torneo, con su nombre en el mensaje. */
export function buildFollowTournamentShare(input: { tournamentName: string; url: string }): SharePayload {
  return { title: input.tournamentName, text: followTournamentText(input.tournamentName), url: input.url }
}

/** Invitar a sumarse a anotar en una ronda libre ("Únete a mi ronda"). */
export function buildRoundInviteShare(input: { url: string }): SharePayload {
  return { title: BRAND, text: joinRoundText(), url: input.url }
}

/** Un celular por equipo: invitar a un jugador de cada equipo a anotar el suyo (el link abre el scorer de grupo). */
export function buildTeamScorerShare(input: { url: string }): SharePayload {
  return { title: BRAND, text: teamScorerText(), url: input.url }
}

/** El scorer de grupo de una ronda libre (la tarjeta del grupo): única fuente de su URL absoluta. */
export function urlDelScorerDeGrupo(codigo: string): string {
  return `${SITE_URL}/ronda-libre/${codigo}/score-grupo`
}

/** El organizador le pasó la tarjeta de un grupo a `nombre`: el link a esa tarjeta, con quién y qué anota. */
export function buildAnotadorDeTarjetaShare(input: { nombre: string; grupo: string; codigo: string }): SharePayload {
  return { title: BRAND, text: anotadorDeTarjetaText(input.nombre, input.grupo), url: urlDelScorerDeGrupo(input.codigo) }
}

/** Organizador comparte el link de inscripción ("Únete a jugar"). */
export function buildOrganizerShare(input: { url: string }): SharePayload {
  return { title: BRAND, text: joinText(), url: input.url }
}

/** Invitación general a la app (sin contexto de ronda). */
export function buildInviteShare(input?: { url?: string }): SharePayload {
  return { title: INVITE_TITLE, text: INVITE_TEXT, url: input?.url ?? SITE_URL }
}

/**
 * Invitar a un torneo: la portada del evento de dos formatos si ya se puede compartir (lleva a los dos torneos), si no el
 * link de inscripción. Lo mismo dicen el WhatsApp de la tarjeta de invitación, «Compartir link» y el ícono del panel.
 */
export function buildInvitacionAlTorneoShare(input: {
  tournamentName: string
  slug: string
  portada?: { slug: string; nombre: string } | null
}): SharePayload {
  const { tournamentName, slug, portada } = input
  if (portada) return { title: portada.nombre, text: followTournamentText(portada.nombre), url: `${SITE_URL}${rutaDelEvento(portada.slug)}` }
  return { title: tournamentName, text: inviteTournamentText(tournamentName), url: `${SITE_URL}/torneo/${slug}/unirse` }
}

/**
 * «Avisar a los N» de la hoja de cambios de «Editar torneo» (pantalla 13): el texto del cambio (`hojaDeCambios`) y la
 * ficha del torneo, donde los inscritos ven la fecha, la cancha y cómo se juega ya actualizados.
 */
export function buildAvisoDeCambioDelTorneoShare(input: { tournamentName: string; slug: string; aviso: string }): SharePayload {
  return { title: input.tournamentName, text: input.aviso, url: `${SITE_URL}${rutaDeLaFichaDelTorneo(input.slug)}` }
}

/**
 * Qué comparte el organizador de un torneo según su estado (FUENTE ÚNICA: el ícono del encabezado del panel, «Compartir
 * link» de la barra y la tarjeta de invitación):
 *   - borrador (o un estado que no se ve en público) → null: el link todavía no inscribe a nadie (LB-13);
 *   - evento de dos formatos con portada compartible → la portada (/evento/<slug>) hasta que el torneo termina: lleva a
 *     los dos torneos y el anotador cae directo en su tarjeta;
 *   - inscripciones abiertas → el link de inscripción; en juego → seguirlo; cerrado → el resultado.
 */
export function buildTorneoDelOrganizadorShare(input: {
  status: string
  tournamentName: string
  slug: string
  portada?: { slug: string; nombre: string } | null
}): SharePayload | null {
  const { status, tournamentName, slug, portada } = input
  if (!torneoVisiblePublicamente(status)) return null
  const cerrado = motivoSinScores(status) === 'cerrado'
  if (cerrado) return { title: tournamentName, text: tournamentResultText(tournamentName), url: `${SITE_URL}/torneo/${slug}` }
  if (portada || motivoSinScores(status) != null) return buildInvitacionAlTorneoShare({ tournamentName, slug, portada })
  return buildFollowTournamentShare({ tournamentName, url: `${SITE_URL}/torneo/${slug}` })
}

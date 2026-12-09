// Qué muestra la ficha de un torneo (`/torneo/[slug]`) según si está cerrado, su estado y si es copa. Pura: la
// prueba piezas-del-cierre.test.ts (un torneo que no es copa queda idéntico; ningún estado deja la ficha en blanco).

import type { EstadoDelTorneo } from '@/golf/tournament-live-status'
import type { Player } from '@/lib/golf-data'
import type { LiveTeam } from './en-vivo/types'

export interface PiezasDelCierre {
  /** Resultado de la copa cerrada (marcador, ganador y cada match) en el lugar del podio. */
  copa: boolean
  /**
   * La copa jugada o en juego, con el marcador y los matches al día (polling a `/live`, igual que el en vivo). También
   * pasada la fecha sin que el organizador la cierre: es lo único que cuenta una copa (sin ella la ficha quedaba vacía).
   */
  copaEnJuego: boolean
  /** Copa antes de jugarse: la ficha es la tarjeta del evento con los inscritos. */
  copaPorJugar: boolean
  /** Podio individual o de equipos, sus resultados (mejores scores) y la imagen para compartir. */
  podio: boolean
  /** La tabla del torneo (individual o de equipos). */
  tabla: boolean
}

/** Estados en que una copa sin cerrar ya se jugó o se está jugando: se cuenta con la copa al día. */
const COPA_JUGADA: ReadonlySet<EstadoDelTorneo> = new Set<EstadoDelTorneo>(['en_curso', 'finalizado', 'vencido'])

/**
 * Una copa match play (Ryder, `seJuegaComoCopa`) se cuenta SIEMPRE con la copa: qué equipo gana, por cuánto y cada
 * match. Nunca con una tabla individual por golpes (en juego mostraba una «Clasificación bruta» con un −5 que
 * contradecía la tarjeta; LB Open, diseño v26). Cerrada, la copa final; jugada o en juego sin cerrar (en curso,
 * finalizado por fecha o vencido), la copa al día; antes de jugarse, la tarjeta del evento con los inscritos.
 * Cualquier otro torneo sigue igual: podio y resultados solo cerrado, tabla siempre.
 */
export function piezasDelCierre(args: { cerrado: boolean; estado: EstadoDelTorneo; esCopa: boolean }): PiezasDelCierre {
  const { cerrado, estado, esCopa } = args
  return {
    copa: cerrado && esCopa,
    copaEnJuego: !cerrado && esCopa && COPA_JUGADA.has(estado),
    copaPorJugar: !cerrado && esCopa && !COPA_JUGADA.has(estado),
    podio: cerrado && !esCopa,
    tabla: !esCopa,
  }
}

/** ¿Alguien anotó al menos un hoyo? (individual: `holes`; equipos: `thru`). */
export function hayScoresEn(players: Player[], teams: LiveTeam[]): boolean {
  return players.some((p) => p.holes > 0) || teams.some((t) => t.thru > 0)
}

/**
 * ¿La ficha es la tarjeta del evento? Inscribible, siempre. Si no, igual que antes de PR4: sin
 * nadie en la tabla y sin cerrar (borrador o en curso sin jugadores). Un vencido o un finalizado
 * nunca: sin hoyos muestra el estado vacío honesto, no la invitación de un torneo que ya pasó.
 */
export function muestraTarjetaDelEvento(
  piezas: PiezasDelCierre, isOpen: boolean, isClosed: boolean, estado: EstadoDelTorneo, players: Player[], hayEquipos: boolean,
): boolean {
  // Una copa se cuenta con la copa (cerrada o al día) y, antes de jugarse, con la tarjeta (`piezasDelCierre`).
  if (piezas.copa || piezas.copaEnJuego) return false
  if (piezas.copaPorJugar) return true
  if (isOpen) return true
  if (isClosed || estado === 'vencido' || estado === 'finalizado') return false
  // `hayEquipos`: hay equipos armados aunque todos hayan quedado al pie (#813).
  return players.length === 0 && !hayEquipos
}

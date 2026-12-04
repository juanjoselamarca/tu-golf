// Qué muestra la ficha de un torneo (`/torneo/[slug]`) según si está cerrado, su estado y si es copa. Pura: la
// prueba piezas-del-cierre.test.ts (un torneo que no es copa queda idéntico; ningún estado deja la ficha en blanco).

import type { EstadoDelTorneo } from '@/golf/tournament-live-status'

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

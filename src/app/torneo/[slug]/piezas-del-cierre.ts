// Qué muestra la ficha de un torneo (`/torneo/[slug]`) según si está cerrado, si está en juego y si es copa. Pura: la
// prueba piezas-del-cierre.test.ts (un torneo que no es copa queda idéntico).

export interface PiezasDelCierre {
  /** Resultado de la copa cerrada (marcador, ganador y cada match) en el lugar del podio. */
  copa: boolean
  /** La copa en juego, con el marcador y los matches al día (polling a `/live`, igual que el en vivo). */
  copaEnJuego: boolean
  /** Podio individual o de equipos, sus resultados (mejores scores) y la imagen para compartir. */
  podio: boolean
  /** La tabla del torneo (individual o de equipos). */
  tabla: boolean
}

/**
 * Una copa match play (Ryder, `seJuegaComoCopa`) se cuenta SIEMPRE con la copa: qué equipo gana, por cuánto y cada
 * match. Nunca con una tabla individual por golpes (en juego mostraba una «Clasificación bruta» con un −5 que
 * contradecía la tarjeta; LB Open, diseño v26). Cerrada, la copa final; en juego, la copa en vivo; antes de jugarse,
 * la tarjeta del evento con los inscritos (la ficha la muestra sola, sin tabla).
 * Cualquier otro torneo sigue igual: podio y resultados solo cerrado, tabla siempre.
 */
export function piezasDelCierre(args: { cerrado: boolean; enJuego: boolean; esCopa: boolean }): PiezasDelCierre {
  const copa = args.cerrado && args.esCopa
  const copaEnJuego = !args.cerrado && args.enJuego && args.esCopa
  return { copa, copaEnJuego, podio: args.cerrado && !args.esCopa, tabla: !args.esCopa }
}

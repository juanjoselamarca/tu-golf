// Qué muestra la ficha de un torneo (`/torneo/[slug]`) según si está cerrado y si es copa. Pura: la prueba
// piezas-del-cierre.test.ts (un torneo que no es copa queda idéntico).

export interface PiezasDelCierre {
  /** Resultado de la copa (marcador, ganador y cada match) en el lugar del podio. */
  copa: boolean
  /** Podio individual o de equipos, sus resultados (mejores scores) y la imagen para compartir. */
  podio: boolean
  /** La tabla del torneo (individual o de equipos). */
  tabla: boolean
}

/**
 * Una copa match play cerrada (Ryder, `seJuegaComoCopa`) se cuenta con la copa: qué equipo ganó, por cuánto y cada
 * match. El podio individual por gross y la tabla individual no tienen sentido ahí (P2 de Fable sobre el #954).
 * Cualquier otro torneo sigue igual: podio y resultados solo cerrado, tabla siempre.
 */
export function piezasDelCierre(args: { cerrado: boolean; esCopa: boolean }): PiezasDelCierre {
  const copa = args.cerrado && args.esCopa
  return { copa, podio: args.cerrado && !copa, tabla: !copa }
}

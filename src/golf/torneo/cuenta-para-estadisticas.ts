// src/golf/torneo/cuenta-para-estadisticas.ts
//
// ¿Las tarjetas de este torneo cuentan para las estadísticas del jugador (historial personal e Índice Golfers+)? Fuente
// única de los dos caminos que llevan una tarjeta de torneo al historial: el de `rounds` (`escribirEnElHistorial`,
// `src/lib/data/tournaments/historial-torneo.ts`) y el de las tarjetas de grupo, que son rondas libres
// (`guardarTarjetaEnHistorial`, `src/lib/data/ronda-libre-finalizar.ts`). Golf puro: sin lecturas.

/** Lo que el predicado lee del torneo. */
export interface TorneoParaEstadisticas {
  afecta_estadisticas?: boolean | null
}

/**
 * Solo un `true` explícito cuenta: un torneo de práctica (`afecta_estadisticas = false`) o sin el dato (`null`) no
 * mueve el índice de nadie. Es el mismo criterio que siempre tuvo el camino de `rounds`. Guarda de tipo: con `true` el
 * torneo es no nulo (el camino de `rounds` lo sigue usando).
 */
export function torneoCuentaParaEstadisticas<T extends TorneoParaEstadisticas>(torneo: T | null | undefined): torneo is T {
  return torneo?.afecta_estadisticas === true
}

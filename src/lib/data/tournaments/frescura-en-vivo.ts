// ─── Frescura del en vivo de un torneo: nunca hacia atrás ───────────────────
// `/live` vive en el CDN (max-age 10 + stale-while-revalidate 30) y `/neto` en un armado compartido: un poll puede
// traer un armado MÁS VIEJO que el que ya está en pantalla (el render del servidor, o un poll anterior). Aplicarlo
// haría retroceder el board: el match que el scorer acaba de cerrar volvería a «en juego» y creería que no se guardó
// (Fable LB-I, punto 4). `armadoEn` lo pone el servidor al empezar a leer (`armarTorneoEnVivo`): un solo reloj.

/**
 * La respuesta que llega es más vieja que lo que ya se muestra: se descarta. Sin `armadoEn` en cualquiera de los dos
 * (respuesta de antes de este campo, en caché durante un deploy) se acepta: nada deja de actualizarse.
 */
export function esArmadoMasViejo(mostrado: number | null | undefined, llega: number | null | undefined): boolean {
  return typeof mostrado === 'number' && typeof llega === 'number' && llega < mostrado
}

/** El `armadoEn` de lo que queda en pantalla tras aplicar una respuesta: monótono (nunca baja). */
export function armadoMostrado(mostrado: number | null | undefined, aplicado: number | null | undefined): number | null {
  const a = typeof mostrado === 'number' ? mostrado : null
  const b = typeof aplicado === 'number' ? aplicado : null
  return a === null ? b : b === null ? a : Math.max(a, b)
}

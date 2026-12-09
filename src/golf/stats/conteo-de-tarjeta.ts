/**
 * Conteo eagles / birdies / pares / bogeys / doble+ de una tarjeta — FUENTE ÚNICA.
 *
 * Antes había tres copias que no coincidían: contarHoyoAHoyo (stats), countRes (la
 * tarjeta, Scorecard.tsx) y computeStats (/perfil/historial, que inventaba par 4 en
 * los hoyos sin par). Regla única:
 *   - solo cuenta un hoyo con golpes (> 0) y con par REAL (nunca se supone par 4);
 *   - un hoyo estimado (golpes puestos por la app, no por el jugador) no cuenta;
 *   - eagle incluye el albatros (−2 o mejor); doble incluye peor (+2 o más).
 */

export interface ConteoDeTarjeta {
  eagles: number
  birdies: number
  pars: number
  bogeys: number
  doubles: number
}

export function conteoVacio(): ConteoDeTarjeta {
  return { eagles: 0, birdies: 0, pars: 0, bogeys: 0, doubles: 0 }
}

export interface OpcionesDeConteo {
  /** Posiciones (índice en la tarjeta, 0-based) de hoyos estimados: no cuentan. */
  estimados?: Iterable<number>
  /** Conteo al que se suma (para acumular varias tarjetas sin crear objetos intermedios). */
  acumularEn?: ConteoDeTarjeta
}

/**
 * Cuenta los resultados de una tarjeta, posición por posición contra `pares` (mismo largo
 * y alineación que `tarjeta`). Sin par en una posición, ese hoyo no cuenta.
 */
export function contarResultadosDeTarjeta(
  tarjeta: readonly (number | null | undefined)[],
  pares: readonly (number | null | undefined)[] | null | undefined,
  opciones: OpcionesDeConteo = {},
): ConteoDeTarjeta {
  const c = opciones.acumularEn ?? conteoVacio()
  if (!pares) return c
  const estimados = new Set(opciones.estimados ?? [])
  for (let i = 0; i < tarjeta.length; i++) {
    const s = tarjeta[i]
    const par = pares[i]
    if (typeof s !== 'number' || !Number.isFinite(s) || s <= 0) continue
    if (typeof par !== 'number' || !Number.isFinite(par) || estimados.has(i)) continue
    const diff = s - par
    if (diff <= -2) c.eagles++
    else if (diff === -1) c.birdies++
    else if (diff === 0) c.pars++
    else if (diff === 1) c.bogeys++
    else c.doubles++
  }
  return c
}

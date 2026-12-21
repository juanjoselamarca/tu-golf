/**
 * src/lib/en-vivo/transiciones.ts
 *
 * Base compartida de las transiciones de los leaderboards en vivo (Ryder y Padre-Hijo, diseño cerrado por Juanjo el
 * 10-dic-2026; tiempos y keyframes de `.claude/lb-transiciones/gen-borrador.mjs`). Puro: sin React ni DOM.
 *
 * Reglas (ESPEC.md §0):
 * - Abrir la pantalla, volver a la app o recuperar la señal: todo aparece al día y quieto (`actualizacionAnimable`).
 * - Una corrección del comité no se celebra: las cifras saltan, las flechas sí se actualizan (lo decide cada
 *   leaderboard con su dominio: Ryder en `transiciones-de-la-copa.ts`).
 * - Varios cambios de una misma actualización se animan juntos (un solo `version` por actualización).
 * - Movimiento reducido: sin cifras que corren, sin latido ni copa; la tira aparece sin deslizarse.
 *
 * Las clases CSS (`ev-*`) y sus keyframes viven en globals.css; los colores son tokens (`--copa-*`, `--oro-*`).
 */

/** Destello de una fila o panel: ~2,75 s encendido y se apaga lento. */
export const DURACION_DESTELLO_MS = 5000
/** Una cifra que corre del valor viejo al nuevo (ease-out cúbico). */
export const DURACION_CIFRA_MS = 1100
/** El latido del número del equipo que sube (escala 1.12). */
export const DURACION_LATIDO_MS = 1400
/** La tira de la jugada: entra, se queda y sale. */
export const DURACION_TIRA_MS = 4500
/** La copa ganada: velo + copa + texto, visible ~5 s y se desvanece. */
export const DURACION_COPA_MS = 6000
/** Las filas que cambian de puesto se deslizan a su lugar. */
export const TRANSICION_DESLIZAR_FILA = 'transform 450ms cubic-bezier(.2,.8,.2,1)'

/**
 * Hueco máximo entre dos respuestas del polling para que la segunda todavía se anime, en múltiplos del intervalo.
 * Más que eso = se perdió la señal (o la pantalla estuvo apagada): lo que llega es «ponerse al día», no una jugada.
 * 2,5 × 15 s: una consulta fallida se tolera; dos seguidas ya no.
 */
export const FACTOR_DE_HUECO_SIN_SENAL = 2.5

/** ease-out cúbico: 1 − (1 − k)³, con k acotado a [0, 1]. */
export function easeOutCubico(k: number): number {
  const t = Math.min(1, Math.max(0, Number.isFinite(k) ? k : 1))
  return 1 - Math.pow(1 - t, 3)
}

/** Valor entero de una cifra que corre de `desde` a `hasta` en el avance `k` (0..1). Igual al `corre` del mockup. */
export function valorQueCorre(desde: number, hasta: number, k: number): number {
  return Math.round(desde + (hasta - desde) * easeOutCubico(k))
}

/** Sentido del último movimiento de un valor (para la flecha): 1 subió, −1 bajó, 0 no cambió o no se sabe. */
export type Sentido = 1 | 0 | -1
export function sentidoDelCambio(antes: number | null | undefined, despues: number | null | undefined): Sentido {
  if (antes == null || despues == null || !Number.isFinite(antes) || !Number.isFinite(despues)) return 0
  return despues > antes ? 1 : despues < antes ? -1 : 0
}

/** Flecha del GWI: ▲ verde si subió, ▼ roja si bajó, nada si no cambió. El texto es para el lector de pantalla. */
export function flechaDelGwi(sentido: Sentido): { simbolo: string; color: string; texto: string } | null {
  if (sentido > 0) return { simbolo: '▲', color: 'var(--gwi-sube)', texto: 'subió' }
  if (sentido < 0) return { simbolo: '▼', color: 'var(--gwi-baja)', texto: 'bajó' }
  return null
}

/**
 * ¿Esta actualización (un dato distinto al que se veía) se puede animar? No si es la primera que se ve, si llega
 * justo después de volver a la app o de recuperar la señal (`ponerseAlDia`), o si pasó demasiado desde la respuesta
 * anterior (se perdió la señal sin que el navegador avisara).
 */
export function actualizacionAnimable({ primera, ponerseAlDia, huecoMs, intervaloMs }: {
  primera: boolean; ponerseAlDia: boolean; huecoMs: number; intervaloMs: number
}): boolean {
  if (primera || ponerseAlDia) return false
  if (!Number.isFinite(huecoMs) || huecoMs < 0) return false
  return huecoMs <= intervaloMs * FACTOR_DE_HUECO_SIN_SENAL
}

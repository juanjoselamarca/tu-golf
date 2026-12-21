// src/golf/tournament-modo.ts
//
// FUENTE ÚNICA de "¿el organizador ya eligió Gross o Neto?".
//
// El modo es obligatorio y parte sin elegir (decisión de Juanjo): con Gross marcado de fábrica, un torneo neto salía
// gross por descuido. `config.modo` no puede quedar vacío (lo exigen el schema y los borradores ya guardados), así que
// «sin elegir» es una marca en `pending_confirmations`. Un borrador de antes no la trae: su modo vale tal cual.
//
// Sin I/O y sin React.

import type { TournamentConfig } from '@/lib/draft/types'

export const MODO_SIN_ELEGIR = 'modo_sin_elegir'

export function modoSinElegir(config: Pick<TournamentConfig, 'pending_confirmations'>): boolean {
  return config.pending_confirmations?.includes(MODO_SIN_ELEGIR) ?? false
}

/** La misma config con el modo ya elegido. */
export function conModoElegido<T extends Pick<TournamentConfig, 'pending_confirmations'>>(config: T): T {
  if (!modoSinElegir(config)) return config
  return { ...config, pending_confirmations: config.pending_confirmations.filter((c) => c !== MODO_SIN_ELEGIR) }
}

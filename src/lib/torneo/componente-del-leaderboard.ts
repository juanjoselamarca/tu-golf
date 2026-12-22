// src/lib/torneo/componente-del-leaderboard.ts
//
// FUENTE ÚNICA: qué componente pinta el leaderboard de un torneo. La usan el en vivo (`LiveView`), la ficha pública
// (`torneo/[slug]/page.tsx`, para decidir la tabla de equipos) y la hoja «Ver ejemplo» de crear torneo (diseño v4):
// lo que el organizador ve de ejemplo es siempre lo que verán los jugadores (pedido de Juanjo, 17-dic).
//
// Lógica pura, sin React. Cada clave se traduce a su componente en un `switch` en `LiveView` y otro en
// `HojaVerEjemplo` (cada uno con sus datos: el en vivo con los del torneo, la hoja con los de ejemplo); que las dos
// pinten el mismo componente para la misma clave lo fija `pasos/HojaVerEjemplo.igualdad.test.tsx`, y la clave que
// LiveView usa para cada torneo, `en-vivo/LiveView-componente.test.tsx`.

import { isMatchPlayFormat, isTeamFormat } from '@/golf/formats'
import type { TournamentConfig } from '@/lib/draft/types'
import { juegaConLlave, modoDeMatchPlayEfectivo, modoDeMatchPlayGuardado, MODO_LLAVE, type ModoDeMatchPlayGuardado } from '@/lib/draft/modos-de-match-play'

export type ComponenteDelLeaderboard =
  /** `IndividualLeaderboard`: stroke play, stableford y torneos viejos sin formato. */
  | 'individual'
  /** `PadreHijoEnVivo` (cae a `TeamLeaderboard` fuera del Padre-Hijo): best ball, scramble, foursome. */
  | 'equipos'
  /** `CopaRyder`: match play que se juega por tarjetas de grupo (con o sin dos equipos). */
  | 'copa'
  /** `MatchPlayHeadToHead`: match play legacy sin copa, uno contra uno. */
  | 'uno_contra_uno'
  /**
   * Match play con llave de eliminación directa (`juegaConLlave`): la vista lee `TorneoEnVivo.llave`
   * (`LlaveDeMatchPlay`; sin llave armada, su estado vacío).
   */
  | 'llave'

export interface VarianteDelLeaderboard {
  /** El match play se juega como copa (`data.copa` del en vivo: tarjetas de grupo o copa por iniciar). */
  copa?: boolean
  /** `tournaments.bracket_mode`. Con llave manda sobre la copa; sin el dato, lo de siempre. */
  bracketMode?: ModoDeMatchPlayGuardado | null
}

/**
 * ¿El torneo se juega con llave? Match play (`isMatchPlayFormat`) con el `bracket_mode` de llave guardado. FUENTE
 * ÚNICA para el servidor (el en vivo deja de armar la copa y arma la llave) y el cliente (qué componente se pinta).
 */
export function torneoConLlave(formato: string | null | undefined, bracketMode: unknown): boolean {
  return isMatchPlayFormat(formato) && juegaConLlave(modoDeMatchPlayGuardado(bracketMode))
}

export function componenteDelLeaderboard(
  format: string | null | undefined,
  variante: VarianteDelLeaderboard = {},
): ComponenteDelLeaderboard {
  const f = format || 'stroke_play'
  if (f === 'stroke_play' || f === 'stableford') return 'individual'
  if (isTeamFormat(f)) return 'equipos'
  if (isMatchPlayFormat(f)) {
    if (torneoConLlave(f, variante.bracketMode)) return 'llave'
    return variante.copa ? 'copa' : 'uno_contra_uno'
  }
  // Fallback defensivo: un formato desconocido se muestra como stroke play.
  return 'individual'
}

/**
 * La variante con que el torneo que sale de este borrador va a leer su leaderboard. Un torneo nuevo se juega con
 * tarjetas de grupo («Iniciar torneo» las arma), así que el match play llega al en vivo como copa (`seJuegaComoCopa`):
 * con dos equipos, con marcador; sin ellos, los matches sueltos. Con llave (el modo EFECTIVO: con las llaves apagadas
 * no hay), la llave.
 */
export function varianteDelBorrador(config: Pick<TournamentConfig, 'format' | 'match_play_config'>): VarianteDelLeaderboard {
  if (config.format !== 'match_play') return {}
  return juegaConLlave(modoDeMatchPlayEfectivo(config.match_play_config?.bracket_mode))
    ? { bracketMode: MODO_LLAVE }
    : { copa: true }
}

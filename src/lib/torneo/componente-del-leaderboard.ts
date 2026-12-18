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

import { isTeamFormat } from '@/golf/formats'
import type { TournamentConfig } from '@/lib/draft/types'
import type { ModoDeMatchPlay } from '@/lib/draft/modos-de-match-play'

export type ComponenteDelLeaderboard =
  /** `IndividualLeaderboard`: stroke play, stableford y torneos viejos sin formato. */
  | 'individual'
  /** `PadreHijoEnVivo` (cae a `TeamLeaderboard` fuera del Padre-Hijo): best ball, scramble, foursome. */
  | 'equipos'
  /** `CopaRyder`: match play que se juega por tarjetas de grupo (con o sin dos equipos). */
  | 'copa'
  /** `MatchPlayHeadToHead`: match play legacy sin copa, uno contra uno. */
  | 'uno_contra_uno'
  /** `MatchPlayBracket`: match play legacy sin copa, llaves o todos contra todos. */
  | 'llaves'

export type BracketMode = ModoDeMatchPlay

export interface VarianteDelLeaderboard {
  /** El match play se juega como copa (`data.copa` del en vivo: tarjetas de grupo o copa por iniciar). */
  copa?: boolean
  /** Llave del match play sin copa. Sin el dato, uno contra uno (lo de siempre). */
  bracketMode?: BracketMode | null
}

export function componenteDelLeaderboard(
  format: string | null | undefined,
  variante: VarianteDelLeaderboard = {},
): ComponenteDelLeaderboard {
  const f = format || 'stroke_play'
  if (f === 'stroke_play' || f === 'stableford') return 'individual'
  if (isTeamFormat(f)) return 'equipos'
  if (f === 'match_play') {
    if (variante.copa) return 'copa'
    return (variante.bracketMode || 'one_vs_one') === 'one_vs_one' ? 'uno_contra_uno' : 'llaves'
  }
  // Fallback defensivo: un formato desconocido se muestra como stroke play.
  return 'individual'
}

/**
 * La variante con que el torneo que sale de este borrador va a leer su leaderboard. Un torneo nuevo se juega con
 * tarjetas de grupo («Iniciar torneo» las arma), así que todo match play llega al en vivo como copa (`seJuegaComoCopa`):
 * con dos equipos, con marcador; sin ellos, los matches sueltos. `bracket_mode` no se guarda en el torneo.
 */
export function varianteDelBorrador(config: Pick<TournamentConfig, 'format'>): VarianteDelLeaderboard {
  return config.format === 'match_play' ? { copa: true } : {}
}

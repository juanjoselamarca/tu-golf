import type { Player } from '@/lib/golf-data'
import { compiteSoloEnGross } from '@/golf/leaderboard/board-rules'
import { T } from './tablero-torneo'

/** «gross» junto al score de quien juega sin hándicap en una tabla neta: su número no se compara con los demás. */
export function EtiquetaGross({ p }: { p: Player }) {
  if (!compiteSoloEnGross(p)) return null
  return <span style={{ fontFamily: '"DM Sans", system-ui, sans-serif', fontSize: '13px', lineHeight: 1.2, color: T.muted }}>gross</span>
}

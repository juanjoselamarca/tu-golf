// El HCP que se pinta de un jugador (`HcpMostrado`, de `crearHcpAMostrar`), con su
// texto accesible: la columna del leaderboard y la tarjeta de match play lo pintan
// desde acá para que el guion se lea igual en las dos. Quien la usa en una vista gross
// no la pinta para un `SIN_INDICE`: ahí el hándicap no juega.
import { GuionSinIndice } from '@/components/GuionSinIndice'
import { SIN_INDICE, type HcpMostrado } from '@/lib/data/ronda-libre-live-api'
import { formatearHandicap } from '@/golf/handicap-index-range'

/**
 * `enLinea`: el guion hereda tamaño y color del texto que los rodea, en vez de su estilo de celda
 * (13px, --text-3). Para cuando el HCP va dentro de una línea con su propio estilo (el header del scorer).
 */
export function HcpCelda({ hcp, enLinea = false }: { hcp: HcpMostrado; enLinea?: boolean }) {
  if (hcp == null) {
    return <span title="Índice no visible" style={enLinea ? undefined : { color: 'var(--text-3)', fontWeight: 400 }}><span aria-hidden="true">—</span><span className="sr-only">Índice no visible</span></span>
  }
  if (hcp === SIN_INDICE) {
    return <GuionSinIndice enLinea={enLinea} />
  }
  return <>{formatearHandicap(hcp)}</>
}

'use client'

import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { FORMAT_META, type FormatoJuego } from '@/golf/core/rules'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'
import type { EquipoDelPaso2 } from '../../hooks/useEquiposDelPaso2'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { tituloDeHojaStyle } from './estilos-de-hoja'

const filaStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, borderTop: '1px solid var(--border)',
  fontSize: FONT_SIZE.body, color: 'var(--text)', fontVariantNumeric: 'tabular-nums',
}

/** De dónde sale el HCP de un equipo: qué parte del HCP de cada uno entra. */
export function HojaDelHcpDelEquipo({ formato, equipo, nav }: { formato: FormatoJuego; equipo: EquipoDelPaso2 | null; nav: Navegacion }) {
  const hcp = equipo?.hcp ?? null
  const titulo = `HCP de ${equipo?.nombre ?? 'equipo'}`
  return (
    <BottomSheet
      abierto={nav.hoja === 'hcp-del-equipo' && hcp != null}
      onCerrar={nav.cerrar}
      etiqueta={titulo}
      pie={<button type="button" onClick={nav.cerrar} style={botonDeOroStyle(true, false)}>Listo</button>}
    >
      {equipo && hcp && (
        <>
          <h2 style={{ ...tituloDeHojaStyle, overflowWrap: 'anywhere' }}>{titulo}</h2>
          <ul aria-label={titulo} style={{ margin: 0, padding: 0 }}>
            {equipo.jugadores.map((j, i) => (
              <li key={j.id} style={{ ...filaStyle, listStyle: 'none' }}>
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{j.nombre || 'Tú'}</span>
                <span style={{ flex: 'none', color: 'var(--text-2)' }}>{hcp.porcentajes[i]} % de {j.hcp != null ? formatearHandicap(j.hcp) : '—'}</span>
              </li>
            ))}
            <li style={{ ...filaStyle, listStyle: 'none', fontWeight: 600 }}>
              <span>HCP del equipo</span>
              <b style={{ fontSize: FONT_SIZE.stat }}>{formatearHandicap(hcp.hcp)}</b>
            </li>
          </ul>
          <p style={{ margin: '8px 0 12px', fontSize: FONT_SIZE.small, lineHeight: 1.4, color: 'var(--text-2)' }}>
            {FORMAT_META[formato].label}. Se redondea una sola vez, al final.
          </p>
        </>
      )}
    </BottomSheet>
  )
}

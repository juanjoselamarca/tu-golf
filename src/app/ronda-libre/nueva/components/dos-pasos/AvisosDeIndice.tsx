'use client'

import { AlertTriangle } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'
import type { AvisoDeIndice } from '../../hooks/avisos-de-indice'
import { botonDeTextoStyle } from '../pantalla/Seccion'

/** Quién juega solo en gross por ir sin índice, con el camino para ponerlo. */
export function AvisosDeIndice({ avisos, onPonerIndice }: { avisos: readonly AvisoDeIndice[]; onPonerIndice: (id: string) => void }) {
  return avisos.map(({ id, texto }) => (
    <div
      key={texto}
      role="note"
      style={{
        display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, padding: '4px 12px', borderRadius: 12,
        border: '1px solid var(--border-md)', background: 'var(--bg-surface)', fontSize: FONT_SIZE.small, color: 'var(--text)',
      }}
    >
      <AlertTriangle size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none', color: 'var(--status-warn-fg)' }} />
      <span style={{ flex: '1 1 140px', minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.35 }}>{texto}</span>
      {id != null && <button type="button" onClick={() => onPonerIndice(id)} style={{ ...botonDeTextoStyle, fontSize: FONT_SIZE.small }}>Poner índice</button>}
    </div>
  ))
}

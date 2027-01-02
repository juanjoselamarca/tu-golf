'use client'

import { Check, Plus } from '@/components/icons'
import { formatearHandicap, formatearIndice } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'
import type { Elegido } from '../../hooks/useAgregarJugadores'
import { LogoDeCuenta } from './LogoDeCuenta'

const filaStyle = (apagada: boolean): React.CSSProperties => ({
  appearance: 'none', width: '100%', minHeight: 60, padding: '8px 0', border: 0, borderBottom: '1px solid var(--border)', background: 'transparent',
  color: apagada ? 'var(--text-3)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 12, fontFamily: 'inherit', fontSize: FONT_SIZE.body,
  textAlign: 'left', cursor: apagada ? 'default' : 'pointer',
})
const nombreStyle: React.CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 }

interface Props {
  jugador: Elegido
  elegido: boolean
  /** Ya no cabe nadie más. */
  apagada: boolean
  neto: boolean
  nombreDelTee: string | null
  onAlternar: () => void
}

/** Alguien que se puede agregar: se marca con su casilla y entra con los demás al confirmar. */
export function FilaParaElegir({ jugador, elegido, apagada, neto, nombreDelTee, onAlternar }: Props) {
  const indice = jugador.hcpManual != null ? `HCP a mano ${formatearHandicap(jugador.hcpManual)}` : jugador.indice == null ? 'Sin índice' : `Índice ${formatearIndice(jugador.indice)}`
  const detalle = [neto ? indice : null, nombreDelTee].filter(Boolean).join(', ')
  return (
    <button type="button" aria-pressed={elegido} aria-disabled={apagada || undefined} onClick={apagada ? undefined : onAlternar} style={filaStyle(apagada)}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={nombreStyle}>{jugador.nombre}</span>
          {jugador.perfilId && <LogoDeCuenta />}
        </span>
        {detalle && <span style={{ display: 'block', marginTop: 2, fontSize: FONT_SIZE.small, color: apagada ? 'inherit' : 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>{detalle}</span>}
      </span>
      <span
        style={{
          flex: 'none', width: 26, height: 26, borderRadius: 8, display: 'grid', placeItems: 'center', color: 'var(--bg)',
          border: elegido ? '2px solid var(--text)' : `2px solid ${apagada ? 'var(--border-md)' : 'var(--text-3)'}`,
          background: elegido ? 'var(--text)' : 'transparent',
        }}
      >
        {elegido && <Check size={18} strokeWidth={2.5} aria-hidden="true" />}
      </span>
    </button>
  )
}

/** El nombre escrito, como invitado sin cuenta. */
export function FilaDeInvitado({ nombre, apagada, onInvitar }: { nombre: string; apagada: boolean; onInvitar: () => void }) {
  return (
    <button type="button" aria-label={`Agregar a ${nombre} sin cuenta`} aria-disabled={apagada || undefined} onClick={apagada ? undefined : onInvitar} style={filaStyle(apagada)}>
      <span style={{ ...nombreStyle, flex: 1 }}>{nombre}</span>
      <span style={{ flex: 'none', width: 26, display: 'grid', placeItems: 'center' }}><Plus size={24} strokeWidth={1.75} aria-hidden="true" /></span>
    </button>
  )
}

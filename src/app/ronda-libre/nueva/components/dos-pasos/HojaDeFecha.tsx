'use client'

import { Check } from '@/components/icons'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { fechaCorta } from '@/lib/fecha-chile'
import { FONT_SIZE } from '@/lib/font-size'
import { fechasElegibles, nombreDelDia } from '../../hooks/fecha-de-la-ronda'
import { tituloDeHojaStyle } from './estilos-de-hoja'

interface Props {
  abierta: boolean
  onCerrar: () => void
  fecha: string
  onFecha: (f: string) => void
  hoy: Date
}

/** Los días que se pueden elegir, uno por fila. Tocar uno lo elige y cierra. */
export function HojaDeFecha({ abierta, onCerrar, fecha, onFecha, hoy }: Props) {
  return (
    <BottomSheet abierto={abierta} onCerrar={onCerrar} etiqueta="Fecha">
      <h2 style={tituloDeHojaStyle}>Fecha</h2>
      <div role="group" aria-label="Fecha">
        {fechasElegibles(hoy).map(f => {
          const nombre = nombreDelDia(f, hoy)
          const dia = fechaCorta(f)
          const elegida = f === fecha
          return (
            <button
              key={f}
              type="button"
              aria-pressed={elegida}
              onClick={() => { onFecha(f); onCerrar() }}
              style={{
                appearance: 'none', width: '100%', minHeight: 44, padding: 0, border: 0, borderBottom: '1px solid var(--border)',
                background: 'transparent', color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8,
                fontFamily: 'inherit', fontSize: FONT_SIZE.body, fontWeight: elegida ? 700 : 500, textAlign: 'left', cursor: 'pointer',
              }}
            >
              <span style={{ flex: 1 }}>{nombre}</span>{' '}
              {dia && dia !== nombre && <span style={{ fontWeight: 400, color: 'var(--text-2)' }}>{dia}</span>}
              <span style={{ flex: 'none', width: 24, height: 24, display: 'grid', placeItems: 'center', color: 'var(--brand-on-bg)' }}>
                {elegida && <Check size={20} strokeWidth={2} aria-hidden="true" />}
              </span>
            </button>
          )
        })}
      </div>
    </BottomSheet>
  )
}

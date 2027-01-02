'use client'

import { opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { FONT_SIZE } from '@/lib/font-size'
import { tituloDeHojaStyle } from './estilos-de-hoja'

interface Props {
  abierta: boolean
  onCerrar: () => void
  /** Los nueves de la ronda en su orden («1 al 9», «Sur, 1 al 9»). */
  tramos: readonly { titulo: string; desde: number; hasta: number }[]
  hoyo: number
  onHoyo: (hoyo: number) => void
}

/** El hoyo en que empieza el grupo (salida simultánea), por nueves. Tocar uno lo elige y cierra. */
export function HojaDeSalida({ abierta, onCerrar, tramos, hoyo, onHoyo }: Props) {
  return (
    <BottomSheet abierto={abierta} onCerrar={onCerrar} etiqueta="Hoyo de salida">
      <h2 style={tituloDeHojaStyle}>Hoyo de salida</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {tramos.map(({ titulo, desde, hasta }) => (
          <div key={desde} role="group" aria-label={titulo}>
            <div aria-hidden="true" style={{ marginBottom: 8, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{titulo}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
              {Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i).map(h => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={h === hoyo}
                  aria-label={`Hoyo ${h}`}
                  onClick={() => { onHoyo(h); onCerrar() }}
                  style={{ ...opcionSueltaStyle(h === hoyo), minHeight: 48, minWidth: 0, padding: 0, fontVariantNumeric: 'tabular-nums' }}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </BottomSheet>
  )
}

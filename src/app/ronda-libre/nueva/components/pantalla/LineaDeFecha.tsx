'use client'

import { useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { botonDeOroStyle, opcionSueltaStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { fechasElegibles, nombreDelDia, textoDeLaFecha } from '../../hooks/fecha-de-la-ronda'
import { LineaConCambiar } from './Seccion'
import { FONT_SIZE } from '@/lib/font-size'

/** «Se juega hoy · Cambiar»: casi siempre es hoy; cambiarla abre los días que se pueden cargar. */
export function LineaDeFecha({ fecha, onFecha }: { fecha: string; onFecha: (f: string) => void }) {
  const [abierta, setAbierta] = useState(false)
  const hoy = new Date()
  return (
    <>
      <LineaConCambiar onCambiar={() => setAbierta(true)} etiqueta="Cambiar la fecha">
        {textoDeLaFecha(fecha, hoy)}
      </LineaConCambiar>
      <BottomSheet
        abierto={abierta}
        onCerrar={() => setAbierta(false)}
        etiqueta="¿Qué día se juega?"
        pie={<button type="button" onClick={() => setAbierta(false)} style={botonDeOroStyle(true, false)}>Listo</button>}
      >
        <h2 style={{ margin: '0 0 6px', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>¿Qué día se juega?</h2>
        <p style={{ margin: '0 0 16px', fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>
          Una ronda se carga hasta una semana después de jugada.
        </p>
        <div role="group" aria-label="Fecha de la ronda" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          {fechasElegibles(hoy).map(f => (
            <button
              key={f}
              type="button"
              aria-pressed={f === fecha}
              onClick={() => { onFecha(f); setAbierta(false) }}
              style={{ ...opcionSueltaStyle(f === fecha), minWidth: 0, padding: '0 6px', fontSize: FONT_SIZE.body }}
            >
              {nombreDelDia(f, hoy)}
            </button>
          ))}
        </div>
      </BottomSheet>
    </>
  )
}

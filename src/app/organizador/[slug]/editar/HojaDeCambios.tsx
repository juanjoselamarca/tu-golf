'use client'

// La hoja de cambio con inscritos (diseño v4, pantalla 13): qué se recalcula, qué no cambia y «Avisar a los N» por
// WhatsApp. Solo pinta: el contenido entero sale de `hojaDeCambios` (`src/golf/torneo/cambios-para-los-inscritos.ts`).

import { useState } from 'react'
import { Check } from 'lucide-react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { Toggle } from '@/components/ui/Toggle'
import type { HojaDeCambios as Hoja } from '@/golf/torneo/cambios-para-los-inscritos'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'

const tituloStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, lineHeight: 1.25, color: 'var(--text)' }
const contextoStyle: React.CSSProperties = { margin: '6px 0 8px', fontSize: FONT_SIZE.body, color: 'var(--text-2)' }
const listaStyle: React.CSSProperties = { listStyle: 'none', margin: 0, padding: 0 }
const lineaStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 14, minHeight: 56, fontSize: FONT_SIZE.body, fontWeight: 500, color: 'var(--text)',
  borderBottom: '1px solid var(--border)',
}
const lineaQueNoCambiaStyle: React.CSSProperties = { ...lineaStyle, color: 'var(--text-2)' }
const avisarStyle: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between', padding: '14px 0 8px' }
const avisarTituloStyle: React.CSSProperties = { margin: 0, fontSize: FONT_SIZE.body, fontWeight: 500, color: 'var(--text)' }
const avisarDetalleStyle: React.CSSProperties = { margin: '2px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }
const botonesStyle: React.CSSProperties = { display: 'flex', gap: 12 }
const cancelarStyle: React.CSSProperties = {
  flex: 1, minHeight: 52, borderRadius: 12, border: '1px solid var(--border-md)', background: 'transparent',
  color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
}

export function HojaDeCambios({ hoja, guardando, onCancelar, onConfirmar }: {
  hoja: Hoja | null
  guardando: boolean
  onCancelar: () => void
  onConfirmar: (avisar: boolean) => void
}) {
  // Encendido: lo normal con inscritos es avisarles (el switch dorado del mockup).
  const [avisar, setAvisar] = useState(true)
  return (
    // Los botones van en el pie pegado de la hoja: con muchas líneas en un teléfono bajo (320×568) la lista se desplaza
    // por debajo y «Cancelar» / confirmar quedan siempre a la vista.
    <BottomSheet abierto={hoja != null} onCerrar={onCancelar} etiqueta={hoja?.titulo ?? 'Cambios'} pie={hoja && (
      <div style={botonesStyle}>
        <button type="button" onClick={onCancelar} style={cancelarStyle}>Cancelar</button>
        <button type="button" onClick={() => onConfirmar(avisar)} disabled={guardando}
          style={{ ...botonDeOroStyle(true, guardando), flex: 1.6 }}>
          {guardando ? 'Guardando…' : hoja.boton}
        </button>
      </div>
    )}>
      {hoja && (
        <div data-testid="hoja-de-cambios">
          <h2 style={tituloStyle}>{hoja.titulo}</h2>
          <p style={contextoStyle}>{hoja.contexto}</p>
          <ul style={listaStyle}>
            {hoja.lineas.map((l) => (
              // Lo que el cambio mueve va en texto pleno; lo que se mantiene (la tranquilidad) en secundario.
              <li key={l.texto} style={l.tipo === 'cambia' ? lineaStyle : lineaQueNoCambiaStyle}>
                <Check aria-hidden="true" size={18} strokeWidth={2} style={{ flexShrink: 0, color: 'var(--text-2)' }} />
                <span>{l.texto}</span>
              </li>
            ))}
          </ul>
          <div style={avisarStyle}>
            <div style={{ minWidth: 0 }}>
              <p id="hoja-avisar" style={avisarTituloStyle}>{hoja.avisar}</p>
              <p style={avisarDetalleStyle}>Por WhatsApp, con el cambio</p>
            </div>
            <Toggle checked={avisar} onChange={setAvisar} ariaLabel={`${hoja.avisar} por WhatsApp`} />
          </div>
        </div>
      )}
    </BottomSheet>
  )
}

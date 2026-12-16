'use client'

// src/app/organizador/nuevo/components/OtrasFormasDeEmpezar.tsx
//
// Arriba del editor recién abierto: lo que antes era una pantalla previa («¿Por dónde empezamos?»), en una fila.
// - «Otras formas»: plantilla, repetir un torneo o seguir un borrador (abre `StartModal`).
// - «Evento de dos torneos»: pide el nombre acá mismo. Dentro de un evento no va (`onEmpezarEvento` ausente).

import { useState } from 'react'
import type { TournamentSummary } from '../types'
import { OpcionEventoDeDosFormatos } from './EventoNuevo'

export function OtrasFormasDeEmpezar({ onVerOtras, onEmpezarEvento, entrandoAlEvento, libresParaEvento }: {
  onVerOtras: () => void
  onEmpezarEvento?: (nombre: string, slugDelPrimero?: string) => void
  entrandoAlEvento: boolean
  libresParaEvento: readonly TournamentSummary[]
}) {
  const [evento, setEvento] = useState(false)
  if (evento && onEmpezarEvento) {
    return (
      <OpcionEventoDeDosFormatos
        abiertaDeEntrada
        onCancelar={() => setEvento(false)}
        onEmpezar={onEmpezarEvento}
        disabled={entrandoAlEvento}
        entrando={entrandoAlEvento}
        torneosPropios={libresParaEvento}
      />
    )
  }
  return (
    <div style={filaStyle}>
      {onEmpezarEvento && (
        <button type="button" style={opcionStyle} onClick={() => setEvento(true)} data-testid="nuevo-evento-dos-formatos">
          Evento de dos torneos
        </button>
      )}
      <button type="button" style={opcionStyle} onClick={onVerOtras} data-testid="nuevo-otras-formas">
        {onEmpezarEvento ? 'Repetir o usar plantilla' : 'Usar un borrador o partir en blanco'}
      </button>
    </div>
  )
}

// ── Styles ────────────────────────────────────────────────────────────

const filaStyle: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8 }

const opcionStyle: React.CSSProperties = {
  appearance: 'none',
  flex: '1 1 150px',
  minHeight: 44,
  padding: '8px 10px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
}

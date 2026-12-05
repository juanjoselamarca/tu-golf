'use client'

// src/app/organizador/nuevo/components/EventoNuevo.tsx
//
// «Evento de dos formatos» en Nuevo torneo (Juanjo 5-dic):
// - `OpcionEventoDeDosFormatos`: en el arranque, pide el nombre del evento y empieza el primer torneo.
// - `AvisoDelEvento`: arriba del arranque y del editor, en qué paso va («Torneo 1 de 2») y cómo salir del evento.
// Las reglas (URL, pasos) viven en `../evento-nuevo.ts`.

import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { NOMBRE_EVENTO_MAX } from '@/golf/torneo/dos-formatos'
import { inputStyle, labelStyle } from '../styles'
import { nombreDelEventoDeLaUrl, pasoDelEvento, type EventoNuevo } from '../evento-nuevo'

export function OpcionEventoDeDosFormatos({ onEmpezar, disabled }: { onEmpezar: (nombre: string) => void; disabled?: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const [nombre, setNombre] = useState('')
  const idNombre = useId()
  const valido = nombreDelEventoDeLaUrl(nombre)

  if (!abierta) {
    return (
      <button
        type="button"
        className="tmpl-card"
        style={opcionStyle}
        onClick={() => setAbierta(true)}
        disabled={disabled}
        data-testid="nuevo-evento-dos-formatos"
      >
        <span style={opcionTituloStyle}>Evento de dos formatos</span>
        <span style={opcionTextoStyle}>Dos torneos el mismo día con una sola portada. Ej.: Ryder y Padre-Hijo.</span>
      </button>
    )
  }

  return (
    <form
      style={formStyle}
      onSubmit={(e) => {
        e.preventDefault()
        if (valido) onEmpezar(valido)
      }}
    >
      <label htmlFor={idNombre} style={labelStyle}>Nombre del evento</label>
      <input
        id={idNombre}
        style={inputStyle}
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        maxLength={NOMBRE_EVENTO_MAX}
        placeholder="Ej.: LB Open 2026"
        autoFocus
        autoComplete="off"
        data-testid="nuevo-evento-nombre"
      />
      <p style={ayudaStyle}>Después creas los dos torneos, uno tras otro. Quedan unidos solos.</p>
      <div style={accionesStyle}>
        <Button type="button" variant="ghost" onClick={() => setAbierta(false)}>Cancelar</Button>
        <Button type="submit" variant="commit" disabled={!valido || disabled} data-testid="nuevo-evento-empezar">
          Crear el primer torneo
        </Button>
      </div>
    </form>
  )
}

export function AvisoDelEvento({ evento, onSalir }: { evento: EventoNuevo; onSalir?: () => void }) {
  return (
    <div style={avisoStyle} data-testid="nuevo-evento-aviso">
      <span style={avisoPasoStyle}>{pasoDelEvento(evento)}</span>
      <strong style={avisoNombreStyle}>{evento.nombre}</strong>
      <span style={avisoTextoStyle}>
        {evento.paso === 'primero'
          ? 'Crea el primer torneo. Después sigues con el segundo.'
          : `Se juega junto a «${evento.primero.name}». Al crearlo, quedan unidos en la portada del evento.`}
      </span>
      {onSalir && (
        <button type="button" style={salirStyle} onClick={onSalir}>
          {evento.paso === 'primero' ? 'Crear un torneo suelto' : 'No crear el segundo ahora'}
        </button>
      )}
    </div>
  )
}

// ── Styles ────────────────────────────────────────────────────────────

const opcionStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 4,
  width: '100%',
  minHeight: 44,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
  color: 'var(--text-primary)',
  textAlign: 'left',
  cursor: 'pointer',
}

const opcionTituloStyle: React.CSSProperties = { fontWeight: 600, fontSize: 15 }

const opcionTextoStyle: React.CSSProperties = { fontSize: 13, color: 'var(--text-secondary)' }

const formStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
}

const ayudaStyle: React.CSSProperties = { margin: 0, fontSize: 13, color: 'var(--text-secondary)' }

const accionesStyle: React.CSSProperties = { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }

const avisoStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid var(--brand-on-bg)',
  background: 'var(--bg-surface)',
  overflowWrap: 'anywhere',
}

const avisoPasoStyle: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--brand-on-bg)',
  textTransform: 'uppercase',
  letterSpacing: '0.1em',
  fontFamily: '"DM Mono", monospace',
}

const avisoNombreStyle: React.CSSProperties = { fontSize: 17, color: 'var(--text-primary)' }

const avisoTextoStyle: React.CSSProperties = { fontSize: 13, color: 'var(--text-secondary)' }

const salirStyle: React.CSSProperties = {
  appearance: 'none',
  alignSelf: 'flex-start',
  minHeight: 44,
  padding: '0 2px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontSize: 14,
  fontWeight: 600,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  cursor: 'pointer',
}

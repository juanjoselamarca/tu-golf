'use client'

import type { CSSProperties, ReactNode } from 'react'
import { tituloDeGrupoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'

/** El botón de texto de oro de «Crear torneo» («Cambiar», «Menos juegos»): 44 px de alto para el dedo. */
export const botonDeTextoStyle: CSSProperties = {
  appearance: 'none',
  flex: 'none',
  minHeight: 44,
  minWidth: 44,
  padding: '0 4px',
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: FONT_SIZE.body,
  fontWeight: 700,
  cursor: 'pointer',
}

interface Props {
  /** Id del título: lo usa la fila de opciones (`aria-labelledby`). */
  id: string
  titulo: string
  /** A la derecha del título: «Menos juegos», la columna «HCP». */
  accion?: ReactNode
  children: ReactNode
}

/** Un bloque de «Nueva ronda»: título de grupo de «Crear torneo» y su contenido. */
export function Seccion({ id, titulo, accion, children }: Props) {
  return (
    <section aria-labelledby={id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 24 }}>
        <h2 id={id} style={tituloDeGrupoStyle}>{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  )
}

/** «Empiezan en el hoyo 1 · Cambiar», «Se juega hoy · Cambiar»: un dato que casi nunca se toca, en una línea. */
export function LineaConCambiar({ children, onCambiar, etiqueta }: { children: ReactNode; onCambiar: () => void; etiqueta: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
      <span style={{ fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>{children}</span>
      <button type="button" onClick={onCambiar} aria-label={etiqueta} style={botonDeTextoStyle}>Cambiar</button>
    </div>
  )
}

import type { CSSProperties } from 'react'

/** Superficie de las tarjetas de datos del chat (ronda, proyección, plan): borde, sin sombra ni degradado (DESIGN.md §13). */
export const TARJETA_CHAT: CSSProperties = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border)',
  borderRadius: 16,
  padding: 16,
  margin: '8px 0',
  maxWidth: 360,
}

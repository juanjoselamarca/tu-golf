import type { CSSProperties } from 'react'
import { FONT_SIZE } from '@/lib/font-size'

/** Estilo base de inputs del panel de jugadores. Compartido por los
 *  componentes de formulario (inscribir, grupos, asignación). */
export const inputStyle: CSSProperties = {
  background: 'var(--input-bg)',
  border: '1px solid var(--input-border)',
  color: 'var(--text)',
  borderRadius: '8px',
  padding: '10px 12px',
  // 16px evita el zoom automático de iOS al enfocar; 44px = target táctil mínimo.
  fontSize: FONT_SIZE.body,
  minHeight: '44px',
  outline: 'none',
  transition: 'border-color 200ms',
  boxSizing: 'border-box',
  // El reloj del input time y otros controles nativos siguen el tema (oscuro: ícono claro).
  colorScheme: 'var(--color-scheme)',
}

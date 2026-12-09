// Piezas chicas compartidas por los bloques del Resumen de Mi Golf (escala DESIGN.md §4:
// 40/24/18/16/14/13; espaciado 4/8/12/16/24/32; radios 12 botón · 16 tarjeta).
import type { CSSProperties, ReactNode } from 'react'
import { ChevronRight } from '@/components/icons'

export const H2: CSSProperties = { fontSize: 18, fontWeight: 600, color: 'var(--text)', margin: 0 }
export const SECUNDARIO: CSSProperties = { fontSize: 14, color: 'var(--text-2)' }
export const SECCION: CSSProperties = { marginTop: 32 }

/** Tarjeta: borde 1 px, sin sombra (§13). */
export const TARJETA: CSSProperties = {
  background: 'var(--bg-surface)', border: '1px solid var(--surface-border-strong)', borderRadius: 16, overflow: 'hidden',
}

/** Botón primario de 44 px+ (oro con texto oscuro en los dos temas). */
export const BOTON_PRIMARIO: CSSProperties = {
  display: 'grid', placeItems: 'center', minHeight: 44, padding: '0 16px', borderRadius: 12,
  background: 'var(--brand)', color: '#1a1d24', fontSize: 16, fontWeight: 600, textDecoration: 'none', border: 'none',
}

/** Enlace de texto en oro (como texto, siempre `--brand-on-bg`) con área de toque de 44 px. */
export const ENLACE: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 44, color: 'var(--brand-on-bg)',
  fontSize: 14, fontWeight: 600, textDecoration: 'none', background: 'none', border: 'none', padding: 0, cursor: 'pointer',
}

/** Iniciales del club en un círculo (`monogramaDelClub`); el nombre oficial va al lado. */
export function Monograma({ texto }: { texto: string }) {
  return (
    <span aria-hidden style={{
      width: 40, height: 40, flex: 'none', display: 'grid', placeItems: 'center', borderRadius: '50%',
      border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)',
      color: 'var(--text-2)', fontSize: 14, fontWeight: 600,
    }}>{texto}</span>
  )
}

export function Chevron() {
  return <ChevronRight aria-hidden size={20} strokeWidth={1.75} style={{ color: 'var(--text-3)', flex: 'none' }} />
}

/** Un bloque que no se pudo cargar: se dice, sin tumbar el resto del Resumen. */
export function BloqueError({ children }: { children: ReactNode }) {
  return <p role="status" style={{ ...SECUNDARIO, margin: '12px 0 0' }}>{children}</p>
}

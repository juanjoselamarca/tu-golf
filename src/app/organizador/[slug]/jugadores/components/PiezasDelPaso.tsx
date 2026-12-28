import Link from 'next/link'
import type { ReactNode } from 'react'
import { FONT_SIZE } from '@/lib/font-size'

/** Enlace a otra pantalla del organizador desde una pestaña (Hoja de salida, Ver scoring): fila de 48 px. */
export function EnlaceDelPanel({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, padding: '0 16px',
        margin: '12px 0', borderRadius: 12, background: 'var(--bg-surface)', border: '1px solid var(--border)',
        color: 'var(--text)', fontWeight: 600, fontSize: FONT_SIZE.body, textDecoration: 'none',
      }}
    >
      {children}
      <span aria-hidden="true" style={{ color: 'var(--text-2)' }}>›</span>
    </Link>
  )
}

/** Lo que dice una pestaña que todavía no tiene qué mostrar (una línea, sin caja). */
export function PasoSinContenido({ children }: { children: ReactNode }) {
  return <p style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.body, lineHeight: 1.5, margin: '16px 0', textAlign: 'center' }}>{children}</p>
}

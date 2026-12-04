import Link from 'next/link'
import type { ReactNode } from 'react'
import { Flag } from '@/components/icons'
import { badgeDelStatusEscrito } from '@/golf/tournament-status'

interface Props {
  nombre: string
  cancha: string | null
  status: string
  /** Las pestañas del panel, debajo de los chips. */
  children?: ReactNode
}

/**
 * Encabezado del panel del organizador (diseño v26): volver a «Mis torneos», el nombre del torneo, la cancha y el
 * estado como chips, y debajo las pestañas.
 */
export function EncabezadoDelPanel({ nombre, cancha, status, children }: Props) {
  const badge = badgeDelStatusEscrito(status, 'organizer')
  return (
    <header style={{ maxWidth: 900, margin: '0 auto', padding: '12px 16px 0' }}>
      <Link
        href="/organizador"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, color: 'var(--text-2)', fontSize: 15, textDecoration: 'none' }}
      >
        <span aria-hidden="true" style={{ fontSize: 18 }}>←</span> Mis torneos
      </Link>
      <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: 30, lineHeight: 1.15, color: 'var(--text)', margin: '4px 0 12px' }}>
        {nombre}
      </h1>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {cancha && (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--gold-soft)', color: 'var(--text)', border: '1px solid var(--border-md)', padding: '5px 12px', borderRadius: 10, fontSize: 13 }}>
            <Flag size={14} aria-hidden="true" style={{ color: 'var(--brand-on-bg)' }} />{cancha}
          </span>
        )}
        <span style={{ background: badge.bg, color: badge.fg, padding: '5px 12px', borderRadius: 999, fontSize: 13, fontWeight: 600 }}>
          {badge.label}
        </span>
      </div>
      {children}
    </header>
  )
}

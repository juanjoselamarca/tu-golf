/**
 * Header de la página /perfil/historial: volver, título con «Agregar ronda», cuatro números y el estado de tAIger+.
 *
 * «Agregar ronda» vive acá y no flotando: el único botón flotante de la app es JUGAR (DESIGN.md §13).
 */
'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Plus } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'
import { taigerMessage } from '../lib/helpers'
import type { Pill } from '../lib/types'

interface Props {
  pills:        Pill[]
  totalRounds:  number
  formAbierto:  boolean
  onToggleForm: () => void
}

export function HistorialHeader({ pills, totalRounds, formAbierto, onToggleForm }: Props) {
  return (
    <div style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', padding: '16px' }}>
      <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
        <Link
          href="/perfil"
          style={{
            color: 'var(--text-2)', fontSize: FONT_SIZE.caption, textDecoration: 'none',
            display: 'inline-flex', alignItems: 'center', gap: '4px', minHeight: '44px',
          }}
        >
          &#8592; Mi Perfil
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 12px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <h1 style={{
            fontFamily: 'var(--font-playfair), "Playfair Display", serif',
            fontSize: FONT_SIZE.h1, fontWeight: 600, color: 'var(--text)', margin: 0, lineHeight: 1.2,
          }}>
            Mi Historial
          </h1>
          <Button
            variant="nav"
            size="sm"
            style={{ minHeight: '44px' }}
            onClick={onToggleForm}
            leftIcon={formAbierto ? undefined : <Plus size={20} strokeWidth={1.75} aria-hidden />}
          >
            {formAbierto ? 'Cancelar' : 'Agregar ronda'}
          </Button>
        </div>

        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', margin: 0 }}>
          {pills.map(pill => (
            <div key={pill.label} style={{ display: 'flex', flexDirection: 'column-reverse' }}>
              <dt style={{ fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--text-2)' }}>{pill.label}</dt>
              <dd className="num" style={{ fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', margin: 0 }}>{pill.value}</dd>
            </div>
          ))}
        </dl>

        <p style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', margin: '12px 0 0' }}>
          {taigerMessage(totalRounds)}
        </p>
      </div>
    </div>
  )
}

'use client'

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ChevronLeft } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'

const atrasStyle: CSSProperties = {
  flex: 'none', width: 44, height: 44, marginLeft: -12, padding: 0, border: 0, background: 'transparent', color: 'var(--text-2)',
  display: 'grid', placeItems: 'center', cursor: 'pointer',
}

/**
 * El título de la vista con su «atrás». El paso 1 es la página (Playfair, un solo h1 por pantalla) y de él se sale con un
 * enlace; las demás vuelven por el historial (`onVolver`), como el «atrás» del teléfono.
 */
export function CabeceraDeVista({ titulo, onVolver }: { titulo: string; onVolver?: () => void }) {
  const icono = <ChevronLeft size={24} strokeWidth={1.75} aria-hidden="true" />
  return (
    <div style={{ display: 'flex', alignItems: 'center', minHeight: 52 }}>
      {onVolver
        ? <button type="button" aria-label="Volver" onClick={onVolver} style={atrasStyle}>{icono}</button>
        : <Link href="/dashboard" aria-label="Volver al inicio" style={atrasStyle}>{icono}</Link>}
      <h1
        tabIndex={-1}
        style={{
          margin: 0, outline: 'none', color: 'var(--text)', fontWeight: 700, lineHeight: 1.15,
          ...(onVolver ? { fontSize: FONT_SIZE.stat } : { fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1 }),
        }}
      >
        {titulo}
      </h1>
    </div>
  )
}

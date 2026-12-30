'use client'

import type { ReactNode } from 'react'
import { X } from '@/components/icons'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { FONT_SIZE } from '@/lib/font-size'

export const MARCA_PROXIMAMENTE = 'Próximamente'

/** Marca "Próximamente": contorno gris, sin color de estado (no es un error ni un aviso). Ningún plan lo desbloquea. */
export function MarcaProximamente() {
  return (
    <span style={{
      fontSize: FONT_SIZE.caption, fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase',
      color: 'var(--text-2)', border: '1px solid var(--text-3)', borderRadius: '10px', padding: '3px 8px',
      whiteSpace: 'nowrap',
    }}>
      {MARCA_PROXIMAMENTE}
    </span>
  )
}

interface Props {
  abierto: boolean
  onCerrar: () => void
  titulo: string
  subtitulo: string
  /** Solo a quien todavía no puede elegirlo se le marca "Próximamente". */
  proximamente: boolean
  children: ReactNode
}

/** Hoja informativa de un juego (la abre `SeccionJuego` al tocar Timba o Skins): cabecera común y el contenido del juego. */
export function BannerDeJuego({ abierto, onCerrar, titulo, subtitulo, proximamente, children }: Props) {
  return (
    <BottomSheet abierto={abierto} onCerrar={onCerrar} etiqueta={titulo}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.stat, fontWeight: 700 }}>{titulo}</span>
              {proximamente && <MarcaProximamente />}
            </div>
            <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>{subtitulo}</span>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onCerrar}
            style={{
              width: '44px', height: '44px', margin: '-8px -10px 0 0', flexShrink: 0, border: 0, background: 'transparent',
              color: 'var(--text-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
            }}
          >
            <X size={20} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </BottomSheet>
  )
}

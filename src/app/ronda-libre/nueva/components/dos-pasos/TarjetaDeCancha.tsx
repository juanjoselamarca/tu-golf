'use client'

import type { CSSProperties } from 'react'
import { ChevronRight, Search } from '@/components/icons'
import { EscudoDelClub } from '@/components/mi-golf/resumen/piezas'
import type { FichaDeLaRonda } from '@/golf/courses/club-oficial'
import { FONT_SIZE } from '@/lib/font-size'
import { identidadDelClub } from '../pantalla/identidad-del-club'

const cajaStyle: CSSProperties = {
  appearance: 'none', width: '100%', minHeight: 64, padding: '8px 12px', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 12,
  border: '1px solid var(--campo, var(--border-md))', background: 'var(--input-bg, var(--bg-surface))', color: 'var(--text-2)',
  fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer',
}
const textoStyle: CSSProperties = { flex: 1, minWidth: 0, fontSize: FONT_SIZE.h2, lineHeight: 1.25, overflowWrap: 'anywhere' }

/** La cancha, entera tocable: con ella puesta, su escudo y su nombre oficial; sin ella, el buscador; cargando, su lugar. */
export function TarjetaDeCancha({ cancha, ficha = null, cargando, onAbrir }: {
  cancha: string
  ficha?: FichaDeLaRonda | null
  cargando: boolean
  onAbrir: () => void
}) {
  if (cargando) return <div role="status" aria-busy="true" aria-label="Cargando la cancha" style={{ ...cajaStyle, cursor: 'default' }} />
  const flecha = <ChevronRight size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none' }} />
  if (!cancha) {
    return (
      <button type="button" onClick={onAbrir} style={cajaStyle}>
        <Search size={20} strokeWidth={1.75} aria-hidden="true" style={{ flex: 'none' }} />
        <span style={textoStyle}>Buscar cancha</span>
        {flecha}
      </button>
    )
  }
  const { titulo, escudo } = identidadDelClub(cancha, ficha)
  return (
    <button type="button" onClick={onAbrir} aria-label={`Cambiar la cancha (${titulo})`} style={cajaStyle}>
      <EscudoDelClub club={escudo} />
      <span style={{ ...textoStyle, fontWeight: 600, color: 'var(--text)' }}>{titulo}</span>
      {flecha}
    </button>
  )
}

'use client'

// src/app/organizador/nuevo/sections/StablefordSection.tsx
//
// Sección "Stableford" — visible solo si format === 'stableford'.
// Edita la tabla de puntos en config.stableford_config.points_table.

import { useEffect, useState } from 'react'
import type { TournamentConfig, StablefordConfig } from '@/lib/draft/types'
import { PUNTOS_STABLEFORD_MAX, PUNTOS_STABLEFORD_MIN, TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'
import { FONT_SIZE } from '@/lib/font-size'

export interface StablefordSectionProps {
  config: TournamentConfig
  applyChange: (partial: Partial<TournamentConfig>) => void
}

const DEFAULT_TABLE: StablefordConfig['points_table'] = TABLA_STABLEFORD_OFICIAL

type Row = { key: keyof StablefordConfig['points_table']; label: string }

const ROWS: Row[] = [
  { key: 'albatross_or_better', label: 'Albatros o mejor' },
  { key: 'eagle', label: 'Eagle' },
  { key: 'birdie', label: 'Birdie' },
  { key: 'par', label: 'Par' },
  { key: 'bogey', label: 'Bogey' },
  { key: 'double_or_worse', label: 'Doble bogey o peor' },
]

export function StablefordSection({ config, applyChange }: StablefordSectionProps) {
  if (config.format !== 'stableford') return null

  const sb: StablefordConfig = config.stableford_config ?? {
    points_table: DEFAULT_TABLE,
  }

  const update = (key: keyof StablefordConfig['points_table'], value: number) => {
    applyChange({
      stableford_config: {
        ...sb,
        points_table: { ...sb.points_table, [key]: value },
      },
    })
  }

  return (
    <section style={cardStyle}>
      <h2 style={titleStyle}>Tabla de puntos Stableford</h2>
      <p style={helperStyle}>Oficiales: 5 · 4 · 3 · 2 · 1 · 0 (Regla 21.1).</p>

      <div style={tableStyle}>
        {ROWS.map((row) => (
          <div key={row.key} style={rowStyle}>
            <label htmlFor={`sb-${row.key}`} style={labelStyle}>
              {row.label}
            </label>
            <CampoDePuntos id={`sb-${row.key}`} valor={sb.points_table[row.key]} onValor={(n) => update(row.key, n)} />
          </div>
        ))}
      </div>
    </section>
  )
}

/** Lo que se puede estar escribiendo: un entero de hasta dos cifras con signo, o el «-» a medio escribir. */
const ESCRIBIENDO = /^-?\d{0,2}$/

/** El entero de lo escrito, acotado al rango de `esTablaStablefordValida`; null si todavía no es un número. */
function enteroDe(texto: string): number | null {
  if (!/^-?\d+$/.test(texto)) return null
  return Math.min(PUNTOS_STABLEFORD_MAX, Math.max(PUNTOS_STABLEFORD_MIN, Number(texto)))
}

/**
 * Un puntaje de la tabla. Es TEXTO, no `type="number"`: admite negativos (Stableford modificado) y el «-» suelto
 * mientras se escribe (un campo numérico lo da por inválido y salta a 0), y su teclado tiene «-» también en iOS, cuyo
 * teclado numérico no lo trae. Cada entero escrito se aplica al tiro; al salir del campo se normaliza (un «-» suelto
 * o un campo vacío vuelven al valor vigente).
 */
function CampoDePuntos({ id, valor, onValor }: { id: string; valor: number; onValor: (n: number) => void }) {
  const [texto, setTexto] = useState(String(valor))
  const [editando, setEditando] = useState(false)
  // Lo que cambia por fuera (otra tabla, deshacer) se refleja mientras no se está escribiendo.
  useEffect(() => { if (!editando) setTexto(String(valor)) }, [valor, editando])
  return (
    <input
      id={id}
      type="text"
      inputMode="text"
      pattern="-?[0-9]*"
      autoComplete="off"
      enterKeyHint="done"
      style={numInputStyle}
      value={texto}
      onFocus={() => setEditando(true)}
      onChange={(e) => {
        const t = e.target.value.trim()
        if (!ESCRIBIENDO.test(t)) return
        setTexto(t)
        const n = enteroDe(t)
        if (n != null && n !== valor) onValor(n)
      }}
      onBlur={() => {
        setEditando(false)
        const n = enteroDe(texto)
        if (n == null) { setTexto(String(valor)); return }
        if (n !== valor) onValor(n)
        setTexto(String(n))
      }}
    />
  )
}

const cardStyle: React.CSSProperties = {
  borderRadius: 14,
  border: '1px solid var(--border)',
  background: 'var(--card-bg)',
  padding: 20,
  fontFamily: '"DM Sans", sans-serif',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
}

const titleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.h2,
  fontWeight: 600,
  color: 'var(--text-primary)',
}

const helperStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.caption,
  color: 'var(--text-secondary)',
}

const tableStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
}

const rowStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 100px',
  alignItems: 'center',
  gap: 12,
}

const labelStyle: React.CSSProperties = {
  fontSize: FONT_SIZE.small,
  color: 'var(--text-primary)',
}

const numInputStyle: React.CSSProperties = {
  minHeight: 44,
  boxSizing: 'border-box',
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid var(--border)',
  background: 'var(--input-bg)',
  color: 'var(--text-primary)',
  fontFamily: '"DM Sans", sans-serif',
  fontSize: FONT_SIZE.body,
  textAlign: 'right',
  outline: 'none',
}

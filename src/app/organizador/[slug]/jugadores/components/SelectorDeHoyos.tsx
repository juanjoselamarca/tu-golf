'use client'

import type { OpcionDeHoyos } from '@/golf/torneo/opciones-de-hoyos'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  opciones: OpcionDeHoyos[]
  actual: OpcionDeHoyos
  bloqueado: boolean
  /** Por qué quedó fijo (null mientras se leen los grupos). */
  motivo: string | null
  guardando: boolean
  error: string | null
  onElegir: (o: OpcionDeHoyos) => void
}

/** «Hoyos» de Preparar: segmentado de 48 px. Fijo, con el mismo motivo que «Editar torneo». */
export function SelectorDeHoyos({ opciones, actual, bloqueado, motivo, guardando, error, onElegir }: Props) {
  return (
    <section style={{ marginTop: 20, marginBottom: 24 }}>
      <h2 id="hoyos-del-torneo" style={{ fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text-2)', margin: '0 0 8px' }}>¿Qué hoyos se juegan?</h2>
      <div role="radiogroup" aria-labelledby="hoyos-del-torneo" aria-busy={guardando} style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 14, background: 'var(--surface-soft)', border: '1px solid var(--border)' }}>
        {opciones.map((o) => {
          const activa = o.valor === actual.valor
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={activa}
              disabled={bloqueado || guardando}
              onClick={() => onElegir(o)}
              style={{
                flex: 1, minHeight: 48, borderRadius: 10, fontSize: FONT_SIZE.body, fontWeight: activa ? 700 : 500,
                border: activa ? '1px solid var(--border)' : '1px solid transparent',
                background: activa ? 'var(--bg-surface)' : 'transparent',
                color: activa ? 'var(--text)' : 'var(--text-2)',
                boxShadow: activa ? '0 1px 2px rgba(0,0,0,.08)' : 'none',
                cursor: bloqueado || guardando ? 'default' : 'pointer',
              }}
            >
              {o.label}
            </button>
          )
        })}
      </div>
      {!bloqueado && (
        // No son pestañas: es una elección del torneo (Juanjo 9-dic no entendía «18 hoyos / 1-9 / 10-18»).
        <p style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', margin: '6px 0 0' }}>
          {opciones.length > 2 ? 'Los 18, el Front 9 (hoyos 1-9) o el Back 9 (hoyos 10-18).' : 'Los 18 o solo el Front 9 (hoyos 1-9).'}
        </p>
      )}
      {bloqueado && motivo && <p style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', margin: '6px 0 0' }}>{motivo}</p>}
      {error && <p role="alert" style={{ fontSize: FONT_SIZE.caption, color: 'var(--error-fg)', margin: '6px 0 0' }}>{error}</p>}
    </section>
  )
}

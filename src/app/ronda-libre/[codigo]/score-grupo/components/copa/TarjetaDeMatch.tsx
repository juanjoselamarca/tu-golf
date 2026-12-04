'use client'

import { Children, Fragment, type ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { EstadoDelMatchEnElScorer } from './estado-del-match'

/**
 * Una tarjeta por match en el anotador de la copa (pantalla 9): «MATCH 3» a la izquierda, cómo va el match a la
 * derecha (color del equipo que va arriba; gris si van iguales) y debajo las filas de sus dos jugadores
 * (`FilaDeJugadorDelMatch`) separadas por una línea. El estado sale de `estadoDelMatchEnElScorer`; la tarjeta no
 * calcula nada.
 */
export function TarjetaDeMatch({ numero, estado, theme, children, detalle, pie }: {
  /** null: el único match de la tarjeta (ronda libre match play): «Match», sin número. */
  numero: number | null
  /** Par / SI del match cuando no son los mismos para toda la salida (match mixto, LB-22): «PAR 4 · SI 7». */
  detalle?: string
  /** Al pie de la tarjeta (el botón «Finalizar match N»). */
  pie?: ReactNode
  estado: EstadoDelMatchEnElScorer
  theme: ScorerTheme
  children: ReactNode
}) {
  const filas = Children.toArray(children)
  const titulo = numero == null ? 'Match' : `Match ${numero}`
  return (
    <section
      aria-label={`${titulo}: ${estado.texto}`}
      style={{ background: theme.card, border: `1px solid ${theme.border}`, borderRadius: '16px', padding: '12px 12px 4px', marginBottom: '12px' }}
    >
      <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' }}>
        <span style={{ fontSize: '13px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: theme.textMuted, flex: '0 0 auto' }}>
          {titulo}{detalle ? ` · ${detalle}` : ''}
        </span>
        <span
          aria-live="polite"
          data-lado={estado.lado ?? 'ninguno'}
          style={{
            fontSize: '13px', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', textAlign: 'right',
            color: estado.lado ? EQUIPO_DE_COPA[estado.lado].texto : 'var(--text-2)',
          }}
        >
          {estado.texto}
        </span>
      </header>
      {filas.map((fila, i) => (
        <Fragment key={i}>
          {i > 0 && <div role="separator" style={{ height: '1px', background: theme.border }} />}
          {fila}
        </Fragment>
      ))}
      {pie}
    </section>
  )
}

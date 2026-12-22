'use client'

import { Children, Fragment, type ReactNode } from 'react'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import type { EstadoDelMatchEnElScorer } from './estado-del-match'

/**
 * Una tarjeta por match en el anotador de la copa (pantalla 9): «MATCH 3» a la izquierda, cómo va el match a la
 * derecha (color del equipo que va arriba; gris si van iguales) y debajo las filas de sus dos jugadores
 * (`FilaDeJugadorDelMatch`) separadas por una línea. El estado sale de `estadoDelMatchEnElScorer`; la tarjeta no
 * calcula nada.
 */
export function TarjetaDeMatch({ titulo, estado, theme, children, detalle, pie, actualizando = false, vs = false }: {
  /** «Match 3», «Capitanes» (`tituloDelMatch`); el único match de una ronda libre match play: «Match». */
  titulo: string
  /** Par / SI del match cuando no son los mismos para toda la salida (match mixto, LB-22): «PAR 4 · SI 7». */
  detalle?: string
  /** Al pie de la tarjeta (el botón «Finalizar match N»). */
  pie?: ReactNode
  estado: EstadoDelMatchEnElScorer
  theme: ScorerTheme
  children: ReactNode
  /** La tarjeta se está repintando desde el servidor (volvió a este teléfono): la cabecera dice «Actualizando…». */
  actualizando?: boolean
  /** Los dos jugadores de un match: la línea entre ellos lleva un «VS» discreto a la altura de los avatares (inbox 09-dic). */
  vs?: boolean
}) {
  const filas = Children.toArray(children)
  if (actualizando) estado = { texto: 'Actualizando…', lado: null }
  return (
    <section
      aria-label={`${titulo}: ${estado.texto}`}
      style={{ background: theme.card, border: `1px solid ${theme.border}`, borderRadius: '16px', padding: `calc(${DENSIDAD_SCORER.filaPy} + 4px) 12px 2px`, marginBottom: DENSIDAD_SCORER.separacion }}
    >
      <header style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px' }}>
        <span style={{ fontSize: '13px', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: theme.textMuted, flex: '0 0 auto' }}>
          {titulo}{detalle ? ` · ${detalle}` : ''}
        </span>
        <span
          role={actualizando ? 'status' : undefined}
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
          {i > 0 && (vs ? <SeparadorVs theme={theme} /> : <div role="separator" style={{ height: '1px', background: theme.border }} />)}
          {fila}
        </Fragment>
      ))}
      {pie}
    </section>
  )
}

/**
 * La línea entre los dos jugadores de un match con un «VS» chico, centrado bajo los avatares (40 px): un detalle que
 * dice «esto es un duelo» sin ocupar alto (la línea sigue midiendo 1 px; el «VS» flota encima).
 */
function SeparadorVs({ theme }: { theme: ScorerTheme }) {
  return (
    <div role="separator" aria-label="contra" data-testid="separador-vs" style={{ position: 'relative', height: '1px', background: theme.border }}>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute', left: '20px', top: 0, transform: 'translate(-50%, -50%)',
          padding: '1px 6px', borderRadius: '999px', border: `1px solid ${theme.border}`, background: theme.card,
          fontSize: '11px', fontWeight: 700,
          letterSpacing: '0.08em', lineHeight: '16px', color: theme.textMuted,
        }}
      >
        VS
      </span>
    </div>
  )
}

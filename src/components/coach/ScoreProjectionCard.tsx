'use client'
import { FONT_SIZE } from '@/lib/font-size'
import { TARJETA_CHAT } from './tarjeta-chat'

/**
 * ScoreProjectionCard — render del objetivo/proyección de score que produjo la
 * calculadora determinista (tool compute_score_projection). El número que se ve
 * acá NUNCA lo calculó el LLM: salió de `projectScore`, por lo que es imposible
 * que esté mal. Si la cancha no tiene par completo verificado, `absolute` es null
 * y se muestra solo el "+N sobre par".
 *
 * Misma superficie que las otras tarjetas del chat (`TARJETA_CHAT`). El número es la garantía dura del coach.
 */

export interface ScoreProjection {
  over: number
  absolute: number | null
  relativeLabel: string
  distribution: {
    eagle: number
    birdie: number
    par: number
    bogey: number
    double: number
    triple: number
  }
}

interface Props {
  projection: ScoreProjection
}

const PART_LABELS: ReadonlyArray<readonly [keyof ScoreProjection['distribution'], string]> = [
  ['eagle', 'Eagles'],
  ['birdie', 'Birdies'],
  ['par', 'Pares'],
  ['bogey', 'Bogeys'],
  ['double', 'Dobles'],
  ['triple', 'Triples'],
]

export function ScoreProjectionCard({ projection }: Props) {
  const { over, absolute, relativeLabel, distribution } = projection
  const parts = PART_LABELS.filter(([k]) => distribution[k] > 0)
  const relText = over === 0 ? 'En par' : `${relativeLabel} sobre par`
  // Con par verificado mostramos el absoluto grande + el relativo como subtítulo;
  // sin par confiable, el relativo ("+N sobre par") ES el número grande.
  const big = absolute != null ? String(absolute) : relText

  return (
    <div
      style={TARJETA_CHAT}
    >
      <div
        style={{
          fontSize: FONT_SIZE.caption,
          fontWeight: 700,
          color: 'var(--brand-on-bg)',
          marginBottom: 10,
        }}
      >
        Objetivo calculado
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: parts.length ? 14 : 0 }}>
        <span
          className="num"
          style={{
            fontSize: FONT_SIZE.statHero,
            fontWeight: 600,
            color: 'var(--text)',
            letterSpacing: '-0.01em',
            lineHeight: 1,
          }}
        >
          {big}
        </span>
        {absolute != null && (
          <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>
            {relText}
          </span>
        )}
      </div>

      {parts.length > 0 && (
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          {parts.map(([k, label]) => (
            <li
              key={k}
              style={{
                fontSize: FONT_SIZE.caption,
                color: 'var(--text-2)',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '4px 8px',
              }}
            >
              <strong style={{ color: 'var(--text)', fontWeight: 600 }}>{distribution[k]}</strong> {label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

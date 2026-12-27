'use client'

/**
 * RoundMiniChart — bar chart inline de scores hoyo por hoyo vs par.
 *
 * Cada barra: alto proporcional al score, color por resultado (`getScoreIndicator`, la misma
 * fuente de la tarjeta). Línea punteada en el par de cada hoyo. Número del hoyo abajo.
 *
 * SVG puro, sin libs externas. Render inline en el chat cuando el coach
 * analiza una ronda específica.
 */
import { fechaDeCalendario } from '@/lib/format'
import { FONT_SIZE } from '@/lib/font-size'
import { getScoreIndicator } from '@/components/ScoreSymbol'
import { TARJETA_CHAT } from './tarjeta-chat'

export interface RoundSummary {
  course_name: string | null
  played_at: string | null
  total_gross: number | null
  scores: Array<number | null>
  pars: Array<number | null>
}

interface Props {
  summary: RoundSummary
}

export function RoundMiniChart({ summary }: Props) {
  const scores = summary.scores
  const pars = summary.pars
  const validHoles = scores.length

  if (validHoles === 0) return null

  // Normalizamos altura de barra: la base es el par del hoyo (línea de
  // referencia). Bonus si está bajo el par, penalty si lo está sobre.
  const maxScore = Math.max(...scores.map(s => s ?? 0), ...pars.map(p => (p ?? 0) + 2))
  const minScore = Math.min(...scores.map(s => s ?? Infinity).filter(s => s !== Infinity), 1)

  const width = 320
  const padX = 4
  const padTop = 18
  const barsBottom = 88
  const innerH = barsBottom - padTop
  const barW = (width - padX * 2) / validHoles
  // 18 two-digit numbers at 13 px don't fit under bars ~14 px wide (360 px screen): label the odd
  // front-nine holes and the even back-nine ones, so 1, 9, 10 and 18 always show.
  const showHoleNumber = (hole: number) => validHoles <= 9 || (hole <= 9 ? hole % 2 === 1 : hole % 2 === 0)
  const yScale = (v: number) => padTop + innerH - ((v - Math.max(0, minScore - 1)) / (maxScore - Math.max(0, minScore - 1))) * innerH

  const front9 = scores.slice(0, 9)
  const back9 = scores.slice(9, 18)
  const front9Sum = front9.reduce<number>((a, b) => a + (b ?? 0), 0)
  const back9Sum = back9.reduce<number>((a, b) => a + (b ?? 0), 0)
  const showSplit = validHoles >= 18

  return (
    <div style={TARJETA_CHAT}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginBottom: 10,
        fontSize: FONT_SIZE.caption,
      }}>
        <div>
          <span style={{ color: 'var(--text)', fontWeight: 600 }}>
            {summary.course_name ?? 'Ronda'}
          </span>
          {summary.played_at && (
            <span style={{ color: 'var(--text-2)', marginLeft: 6 }}>
              · {fechaDeCalendario(summary.played_at).toLocaleDateString('es-CL', { day: '2-digit', month: 'short' })}
            </span>
          )}
        </div>
        {summary.total_gross != null && (
          <span style={{ color: 'var(--brand-on-bg)', fontWeight: 700 }}>
            {summary.total_gross} golpes
          </span>
        )}
      </div>

      {/* Stretches to the real width instead of clipping the last holes; the hole numbers are HTML so they stay at 13 px. */}
      <svg
        viewBox={`0 0 ${width} ${barsBottom}`}
        width="100%"
        height={barsBottom}
        preserveAspectRatio="none"
        style={{ display: 'block' }}
      >
        {scores.map((s, i) => {
          if (s == null) return null
          const par = pars[i]
          const x = padX + i * barW
          const y = yScale(s)
          const h = padTop + innerH - y
          return (
            <g key={i}>
              <rect
                x={x + 1}
                y={y}
                width={barW - 2}
                height={h}
                {...(par != null
                  ? { fill: colorDeBarra(s, par) }
                  // Sin par conocido no hay resultado que pintar: barra hueca, para que no se lea como par.
                  : { fill: 'none', stroke: 'var(--text-3)', vectorEffect: 'non-scaling-stroke' as const })}
                rx={2}
              />
              {par != null && (
                <line
                  x1={x}
                  y1={yScale(par)}
                  x2={x + barW}
                  y2={yScale(par)}
                  stroke="var(--text)"
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray="2 2"
                />
              )}
            </g>
          )
        })}
      </svg>
      <div className="num" style={{
        display: 'flex',
        padding: `0 ${(padX / width) * 100}%`,
        marginTop: 4,
        fontSize: FONT_SIZE.caption,
        lineHeight: 1,
        color: 'var(--text-2)',
      }}>
        {scores.map((s, i) => (
          <span key={i} style={{ flex: 1, textAlign: 'center' }}>{s != null && showHoleNumber(i + 1) ? i + 1 : ''}</span>
        ))}
      </div>

      {showSplit && (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: FONT_SIZE.caption,
          color: 'var(--text-2)',
          marginTop: 6,
          paddingTop: 6,
          borderTop: '1px dashed var(--border)',
        }}>
          <span>Front 9: <strong style={{ color: 'var(--text)' }}>{front9Sum}</strong></span>
          <span>Δ <strong style={{ color: back9Sum > front9Sum ? 'var(--double)' : 'var(--status-live-fg)' }}>
            {back9Sum > front9Sum ? '+' : ''}{back9Sum - front9Sum}
          </strong></span>
          <span>Back 9: <strong style={{ color: 'var(--text)' }}>{back9Sum}</strong></span>
        </div>
      )}

      <div style={{
        display: 'flex',
        gap: 10,
        fontSize: FONT_SIZE.caption,
        color: 'var(--text-2)',
        marginTop: 8,
        flexWrap: 'wrap',
      }}>
        {LEYENDA.map(([label, gross]) => (
          <Legend key={label} color={colorDeBarra(gross, PAR_DE_LEYENDA)} label={label} />
        ))}
      </div>
    </div>
  )
}

const PAR_DE_LEYENDA = 4
/** [etiqueta, golpes en un par 4]: la leyenda pasa por la misma función que las barras. */
const LEYENDA: ReadonlyArray<readonly [string, number]> = [
  ['eagle', 2], ['birdie', 3], ['par', 4], ['bogey', 5], ['doble+', 6],
]

/** El par no lleva color en `getScoreIndicator`; una barra sí necesita relleno: el neutro `--par`. */
function colorDeBarra(gross: number, par: number): string {
  return getScoreIndicator(gross, par).color || 'var(--par)'
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span style={{ width: 8, height: 8, background: color, borderRadius: 2 }} />
      {label}
    </span>
  )
}

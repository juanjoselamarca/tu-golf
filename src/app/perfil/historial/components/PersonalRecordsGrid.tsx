/**
 * Grid de Personal Records (18h + 9h).
 * Tap-to-scroll a la card de la ronda PR en la lista (inbox e21e2a32).
 */
'use client'

import { Trophy } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'
import { cardStyle } from '../lib/constants'
import { formatDateShort, formatOv } from '../lib/helpers'
import type { BestRound } from '../lib/types'

interface Props {
  bestRound18: BestRound | null
  bestRound9:  BestRound | null
}

const PR_HIGHLIGHT_MS = 2500

function scrollToRoundCard(roundId: string) {
  const el = document.getElementById(`round-card-${roundId}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el.classList.add('historial-pr-highlight')
  setTimeout(() => el.classList.remove('historial-pr-highlight'), PR_HIGHLIGHT_MS)
}

export function PersonalRecordsGrid({ bestRound18, bestRound9 }: Props) {
  if (!bestRound18 && !bestRound9) return null

  const recs = ([
    { label: 'Personal Record 18 hoyos', data: bestRound18 },
    { label: 'Personal Record 9 hoyos',  data: bestRound9 },
  ] as const).filter(r => r.data !== null)

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(2, 1fr)',
      gap: '10px',
      marginBottom: '16px',
    }}>
      <style>{`
        .historial-pr-highlight { background: rgba(196,153,42,0.18); box-shadow: inset 0 0 0 2px var(--brand-on-bg); }
      `}</style>
      {recs.map(rec => {
        const d = rec.data!
        const canScroll = !!d.roundId
        const handleClick = () => { if (d.roundId) scrollToRoundCard(d.roundId) }
        return (
          <div
            key={rec.label}
            onClick={canScroll ? handleClick : undefined}
            onKeyDown={canScroll ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick() }
            } : undefined}
            role={canScroll ? 'button' : undefined}
            tabIndex={canScroll ? 0 : undefined}
            aria-label={canScroll ? `Ir a ${rec.label} en la lista` : undefined}
            style={{
              ...cardStyle,
              padding: '16px',
              cursor: canScroll ? 'pointer' : 'default',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--brand-on-bg)' }}>
                <Trophy size={20} strokeWidth={1.75} />
              </span>
              <span style={{
                fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--text-2)', lineHeight: 1.3,
              }}>
                {rec.label}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
              <span className="num" style={{ fontSize: FONT_SIZE.stat, fontWeight: 600, color: 'var(--text)', lineHeight: 1 }}>
                {d.score}
              </span>
              <span className="num" style={{ fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--text-2)' }}>
                {formatOv(d.vsPar)}
              </span>
            </div>
            <div style={{
              fontSize: FONT_SIZE.caption, color: 'var(--text)',
              marginTop: '8px',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {d.course}
            </div>
            <div className="num" style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginTop: '4px' }}>
              {formatDateShort(d.date)}
            </div>
          </div>
        )
      })}
    </div>
  )
}

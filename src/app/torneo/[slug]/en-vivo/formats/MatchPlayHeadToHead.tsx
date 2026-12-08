'use client'

// src/app/torneo/[slug]/en-vivo/formats/MatchPlayHeadToHead.tsx
// Lista vertical de matches 1v1 activos / pendientes / cerrados.

import type { LiveMatch } from '../types'

export interface MatchPlayHeadToHeadProps {
  matches: LiveMatch[]
}

function statusInfo(m: LiveMatch): { label: string; tone: 'live' | 'done' | 'pending' } {
  if (m.status === 'completed') {
    return { label: m.result ?? 'Cerrado', tone: 'done' }
  }
  if (m.status === 'in_progress') {
    if (m.result) return { label: m.result, tone: 'live' }
    if (typeof m.current_hole === 'number') return { label: `H${m.current_hole}`, tone: 'live' }
    return { label: 'En curso', tone: 'live' }
  }
  return { label: 'Pendiente', tone: 'pending' }
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '12px',
  fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
  color: 'var(--text-primary)',
}

const cardStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px',
  padding: '14px 16px',
  borderRadius: '12px',
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
}

const placeholderStyle: React.CSSProperties = {
  padding: '32px 16px',
  textAlign: 'center',
  color: 'var(--text-secondary)',
  fontFamily: "var(--font-dm-sans, 'DM Sans', sans-serif)",
  fontSize: '14px',
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
  borderRadius: '12px',
}

function StatusPill({ tone, label }: { tone: 'live' | 'done' | 'pending'; label: string }) {
  let bg = 'rgba(107, 114, 128, 0.14)'
  let fg = 'var(--text-secondary)'
  if (tone === 'live') {
    // Oro como texto: --brand-on-bg. Con el tinte a 0.10 compositado sobre la tarjeta da ~4.6:1 en claro
    // (a 0.16 quedaba en 4.4, bajo AA) y ~5:1 en oscuro. --brand-gold como texto en claro no pasa.
    bg = 'rgba(196, 153, 42, 0.10)'
    fg = 'var(--brand-on-bg)'
  } else if (tone === 'done') {
    bg = 'rgba(34, 197, 94, 0.14)'
    fg = 'var(--status-live-fg)'
  }
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '4px 10px',
        borderRadius: '999px',
        fontSize: '13px',
        fontWeight: 600,
        background: bg,
        color: fg,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  )
}

export default function MatchPlayHeadToHead({ matches }: MatchPlayHeadToHeadProps) {
  if (!matches || matches.length === 0) {
    return <div style={placeholderStyle}>Aún no hay matches programados.</div>
  }

  return (
    <div style={containerStyle}>
      {matches.map((m) => {
        const info = statusInfo(m)
        return (
          <div key={m.id} style={cardStyle}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: '16px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {m.player_a.name} <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>vs</span>{' '}
                {m.player_b.name}
              </div>
              {typeof m.current_hole === 'number' && m.status === 'in_progress' && (
                <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                  Hoyo {m.current_hole}
                </div>
              )}
            </div>
            <StatusPill tone={info.tone} label={info.label} />
          </div>
        )
      })}
    </div>
  )
}

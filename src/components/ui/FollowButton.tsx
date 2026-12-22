'use client'

/**
 * The «Seguir» / «Siguiendo» button of a round, a tournament or a team; its state and taps come from `useFollowToggle`.
 *
 * - compact: icon only, for feed cards (/en-vivo); what failed goes in a notice at the bottom.
 * - full: text button on a light surface.
 * - onDark: text button on the navy header or on the event photo, with its own veil so it reads over any photo.
 *
 * Where it does not exist (no Web Push, not an iPhone) it renders nothing: its row collapses with `empty:hidden`.
 */

import type { MouseEvent } from 'react'
import { Bell, CheckCircle } from '@/components/icons'
import type { FollowToggle } from '@/hooks/useFollowToggle'
import { FONDO_SOBRE_LA_FOTO } from '@/components/torneo/BandaDelEvento'
import { BottomNotice } from './BottomNotice'

export type FollowButtonVariant = 'compact' | 'full' | 'onDark'

interface FollowButtonProps {
  toggle: FollowToggle
  variant?: FollowButtonVariant
  /** What «Seguir» says, e.g. «Seguir a la pareja». */
  label?: string
  /** compact: what a screen reader hears, not following and following. */
  ariaLabel?: { follow: string; unfollow: string }
}

const RED = { background: 'rgba(220,38,38,0.06)', color: 'var(--error, #ef4444)', border: '1px solid rgba(220,38,38,0.2)' }
const ON_DARK_RED = { background: FONDO_SOBRE_LA_FOTO, color: '#fca5a5', border: '1px solid rgba(248,113,113,0.5)' }
const ON_DARK_GREEN = { background: FONDO_SOBRE_LA_FOTO, color: '#4ade80', border: '1px solid rgba(74,222,128,0.5)' }
const GOLD = { background: 'var(--brand)', color: 'var(--brand-dark)', border: 'none' }

export function FollowButton({ toggle, variant = 'full', label = 'Seguir', ariaLabel }: FollowButtonProps) {
  const { support, following, loading, failure, confirmUnfollow, notice } = toggle
  if (support === 'hidden') return null
  // Until it hydrates, what this device supports is not known: a text button keeps its row, so the board does not jump.
  if (support === 'pending') return variant === 'compact' ? null : <span aria-hidden="true" style={{ display: 'block', height: '44px' }} />

  const onClick = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); void toggle.toggle() }
  // One notice at a time: the old-iPhone one, or what failed in compact mode.
  const overlay = notice
    ? <BottomNotice text={notice} onClose={toggle.closeNotice} />
    : variant === 'compact' && failure
      ? <BottomNotice text={failure} tone="error" onClose={toggle.closeFailure} />
      : null

  if (variant === 'compact') {
    const red = failure || (following && confirmUnfollow)
    return (
      <>
        <button
          onClick={onClick}
          disabled={loading}
          aria-label={following ? ariaLabel?.unfollow : ariaLabel?.follow}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: '36px', height: '36px', borderRadius: '10px',
            background: red ? 'rgba(220,38,38,0.08)' : following ? 'rgba(22,163,74,0.1)' : 'rgba(196,153,42,0.12)',
            border: red ? '1px solid rgba(220,38,38,0.25)' : following ? '1px solid rgba(22,163,74,0.25)' : '1px solid rgba(196,153,42,0.25)',
            cursor: loading ? 'wait' : 'pointer',
            transition: 'all 0.2s',
            flexShrink: 0,
            padding: 0,
          }}
        >
          {following ? <CheckCircle size={16} /> : <Bell size={16} />}
        </button>
        {overlay}
      </>
    )
  }

  const onDark = variant === 'onDark'
  const red = failure || (following && confirmUnfollow)
  const colors = red
    ? (onDark ? ON_DARK_RED : RED)
    : following
      ? (onDark ? ON_DARK_GREEN : { background: 'rgba(22,163,74,0.08)', color: 'var(--status-live-fg)', border: '1px solid rgba(22,163,74,0.2)' })
      : GOLD
  const text = failure ?? (following
    ? (loading ? 'Un momento...' : confirmUnfollow ? 'Dejar de seguir?' : 'Siguiendo')
    : (loading ? 'Activando...' : label))

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        className={onDark ? 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2' : undefined}
        style={{
          display: 'flex', alignItems: 'center', gap: '8px',
          padding: '10px 16px', borderRadius: onDark ? '12px' : '10px',
          ...colors,
          fontSize: '13px', fontWeight: 700,
          cursor: loading ? 'wait' : 'pointer',
          transition: 'all 0.2s',
          minHeight: '44px',
          fontFamily: 'var(--font-dm-sans)',
          ...(onDark ? { flex: 'none', whiteSpace: 'nowrap' } : null),
        }}
      >
        {following ? <CheckCircle size={16} /> : <Bell size={16} />}
        {text}
      </button>
      {overlay}
    </>
  )
}

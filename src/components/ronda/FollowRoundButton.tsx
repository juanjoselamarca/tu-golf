/**
 * «Seguir» a round, with and without an account: the follower is THIS device's push subscription (/api/push/follow).
 * The toggle and the iPhone outside the app: `useFollowToggle`; the view: `FollowButton`.
 */

'use client'

import {
  followRound,
  unfollowRound,
  isFollowingRound,
  subscribeFollowedRounds,
  dropFollowedRoundLocally,
  showSpectatorNotification,
  type SpectatorPlayer,
  type FollowOutcome,
} from '@/lib/round-notifications'
import { FOLLOW_FAIL_COPY, useFollowToggle } from '@/hooks/useFollowToggle'
import { FollowButton } from '@/components/ui/FollowButton'

interface FollowRoundButtonProps {
  codigo: string
  courseName: string
  players: SpectatorPlayer[]
  /** Hoyos de la ronda (9/18). */
  totalHoles: number
  /** Hoyos que cerró todo el grupo (`hoyosCerradosDeLaRonda`): el «Thru» del aviso. */
  hoyosCerrados: number
  /** Formato de la ronda: Timba y Skins no se ordenan por golpes en el aviso. */
  formato: string | null
  /** Compact mode for feed cards */
  compact?: boolean
  /** Callback when follow state changes */
  onFollowChange?: (following: boolean) => void
}

const FAIL_COPY: Record<Exclude<FollowOutcome, 'ok'> | 'unfollow_failed', string> = {
  ...FOLLOW_FAIL_COPY,
  round_over: 'Ronda terminada',
}

const IOS_INSTALL = {
  title: 'Instala Golfers+ para seguir la ronda',
  reason: 'Para recibir los avisos de esta ronda, instala Golfers+.',
}

export function FollowRoundButton({
  codigo, courseName, players, totalHoles, hoyosCerrados, formato, compact = false, onFollowChange,
}: FollowRoundButtonProps) {
  const toggle = useFollowToggle<Exclude<FollowOutcome, 'ok'>>({
    id: codigo,
    isFollowing: () => isFollowingRound(codigo),
    subscribeFollowing: subscribeFollowedRounds,
    follow: () => followRound(codigo, courseName),
    unfollow: () => unfollowRound(codigo),
    failCopy: FAIL_COPY,
    install: IOS_INSTALL,
    isUnfollowedMessage: (data) => {
      const message = data as { type?: unknown; rondaCodigo?: unknown } | null
      return message?.type === 'UNFOLLOW_ROUND' && message.rondaCodigo === codigo
    },
    onFollowed: () => {
      if (players.length > 0) void showSpectatorNotification({ courseName, codigo, players, totalHoles, hoyosCerrados, formato })
    },
    onFollowChange: (following) => {
      // A stop from its notification reaches only the server: without this the list keeps it and its next change says «Siguiendo».
      if (!following) dropFollowedRoundLocally(codigo)
      onFollowChange?.(following)
    },
  })
  return (
    <FollowButton
      toggle={toggle}
      variant={compact ? 'compact' : 'full'}
      ariaLabel={{ follow: 'Seguir ronda', unfollow: 'Dejar de seguir ronda' }}
    />
  )
}

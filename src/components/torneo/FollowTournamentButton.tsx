'use client'

/** «Seguir» a tournament, one of its players or one of its teams (`follow`) on this device, with and without an account. */

import { FOLLOW_FAIL_COPY, useFollowToggle } from '@/hooks/useFollowToggle'
import { FollowButton, type FollowButtonVariant } from '@/components/ui/FollowButton'
import {
  followTournament,
  unfollowTournament,
  isFollowingTournament,
  isSameFollow,
  subscribeFollowedTournaments,
  unfollowedFromNotification,
  type TournamentFollowOutcome,
} from '@/lib/tournament-notifications'
import { followTag, type TournamentFollowRef } from '@/golf/notifications/tournament-follow'

type Failure = Exclude<TournamentFollowOutcome, 'ok'>

const FAIL_COPY: Record<Failure | 'unfollow_failed', string> = {
  ...FOLLOW_FAIL_COPY,
  not_live: 'No está en juego',
  rate_limited: 'Intenta en un minuto',
  full: 'Límite alcanzado',
}

const IOS_INSTALL = {
  title: 'Instala Golfers+ para seguir el torneo',
  reason: 'Para recibir los avisos de este torneo, instala Golfers+.',
}

export function FollowTournamentButton({ follow, variant, label }: {
  follow: TournamentFollowRef
  variant?: FollowButtonVariant
  label?: string
}) {
  const toggle = useFollowToggle<Failure>({
    id: `${follow.slug}:${followTag(follow)}`,
    isFollowing: () => isFollowingTournament(follow),
    subscribeFollowing: subscribeFollowedTournaments,
    follow: () => followTournament(follow),
    unfollow: () => unfollowTournament(follow),
    failCopy: FAIL_COPY,
    install: IOS_INSTALL,
    isUnfollowedMessage: (data) => {
      const stopped = unfollowedFromNotification(data)
      return stopped !== null && isSameFollow(stopped, follow)
    },
  })
  return <FollowButton toggle={toggle} variant={variant} label={label} />
}

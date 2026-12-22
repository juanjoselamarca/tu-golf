'use client'

/**
 * The «Seguir» / «Siguiendo» toggle of a round, a tournament, a player or a team: what this device supports, what it
 * follows, and the taps. The view is `FollowButton`; what is followed and how comes from the caller.
 *
 * An iPhone outside the installed app gets no Web Push (iOS pushes only to the app on the home screen, 16.4+): «Seguir»
 * opens THE app's install banner with the reason, one notice and one install path. Below iOS 16.4 there is no push at
 * all, and it says so.
 */

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react'
import { requestPwaInstall, type PwaInstallRequest } from '@/components/PWAInstallBanner'
import { getPushSupportStatus } from '@/lib/push-notifications'

export type FollowSupport = 'pending' | 'ok' | 'ios_install' | 'ios_too_old' | 'hidden'

export const IOS_TOO_OLD_COPY = 'Tu iPhone necesita iOS 16.4 o superior para recibir avisos en vivo.'

/** What a failed tap says, the same for anything followed; each caller adds its own failures. */
export const FOLLOW_FAIL_COPY = {
  unsupported: 'No disponible',
  permission_denied: 'Sin permiso',
  error: 'No se pudo activar',
  unfollow_failed: 'No se pudo dejar de seguir',
} as const

function resolveSupport(): FollowSupport {
  const status = getPushSupportStatus()
  if (status.supported) return 'ok'
  if (status.reason === 'ios_not_pwa') return 'ios_install'
  if (status.reason === 'ios_too_old') return 'ios_too_old'
  return 'hidden'
}

// Push support and «do I follow this?» live in the browser (UA, localStorage): null on the server and while hydrating,
// the real value on the first client render, with no setState in an effect and no hydration mismatch.
const subscribeNoop = () => () => {}
const useIsClient = () => useSyncExternalStore(subscribeNoop, () => true, () => false)

const FAILURE_MS = 3500
const CONFIRM_MS = 3000

export interface FollowToggleOptions<Failure extends string> {
  /** What is followed: when it changes, the state goes back to what this device has stored. */
  id: string
  isFollowing: () => boolean
  /** When what `isFollowing` reads can change without a tap here: `onChange` runs then. Returns the cleanup. */
  subscribeFollowing?: (onChange: () => void) => () => void
  follow: () => Promise<'ok' | Failure>
  unfollow: () => Promise<boolean>
  failCopy: Record<Failure | 'unfollow_failed', string>
  /** What the install sheet says, on an iPhone outside the app. */
  install: PwaInstallRequest
  /** The service worker's message that it was unfollowed from its notification. */
  isUnfollowedMessage: (data: unknown) => boolean
  onFollowed?: () => void
  onFollowChange?: (following: boolean) => void
}

export interface FollowToggle {
  support: FollowSupport
  following: boolean
  loading: boolean
  /** What failed, for a few seconds. */
  failure: string | null
  /** First tap on «Siguiendo»: the second one, within 3 s, stops following. */
  confirmUnfollow: boolean
  /** The iPhone-too-old notice, until it is closed. */
  notice: string | null
  closeNotice: () => void
  closeFailure: () => void
  follow: () => Promise<void>
  unfollow: () => Promise<void>
  toggle: () => Promise<void>
}

export function useFollowToggle<Failure extends string>(options: FollowToggleOptions<Failure>): FollowToggle {
  const { id, isFollowing, subscribeFollowing, follow, unfollow, failCopy, install, isUnfollowedMessage, onFollowed, onFollowChange } = options
  const isClient = useIsClient()
  const support: FollowSupport = isClient ? resolveSupport() : 'pending'
  // null = no tap yet: what the device has stored.
  const [followingOverride, setFollowingOverride] = useState<boolean | null>(null)
  const [overrideId, setOverrideId] = useState(id)
  if (overrideId !== id) {
    setOverrideId(id)
    setFollowingOverride(null)
  }
  const [confirmUnfollow, setConfirmUnfollow] = useState(false)
  // A change of the device list (sign-out, another button of this board) outranks an earlier tap here.
  const subscribe = useCallback((onChange: () => void) =>
    (subscribeFollowing ?? subscribeNoop)(() => { setFollowingOverride(null); setConfirmUnfollow(false); onChange() }), [subscribeFollowing])
  const stored = useSyncExternalStore(subscribe, isFollowing, () => false)
  // Unfollowing drops it from the list before the server answers: until then it is still «Siguiendo».
  const [unfollowing, setUnfollowing] = useState(false)
  const following = unfollowing || (followingOverride ?? stored)
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const failureTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
    if (failureTimer.current) clearTimeout(failureTimer.current)
  }, [])

  const onServiceWorkerMessage = useEffectEvent((e: MessageEvent) => {
    if (!isUnfollowedMessage(e.data)) return
    setFollowingOverride(false)
    onFollowChange?.(false)
  })
  useEffect(() => {
    const handler = (e: MessageEvent) => onServiceWorkerMessage(e)
    navigator.serviceWorker?.addEventListener('message', handler)
    return () => navigator.serviceWorker?.removeEventListener('message', handler)
  }, [])

  const showFailure = useCallback((text: string) => {
    setFailure(text)
    if (failureTimer.current) clearTimeout(failureTimer.current)
    failureTimer.current = setTimeout(() => setFailure(null), FAILURE_MS)
  }, [])

  const handleFollow = async () => {
    if (support === 'ios_install') { requestPwaInstall(install); return }
    if (support === 'ios_too_old') { setNotice(IOS_TOO_OLD_COPY); return }
    setLoading(true)
    try {
      const outcome = await follow()
      if (outcome !== 'ok') { showFailure(failCopy[outcome]); return }
      setFollowingOverride(true)
      onFollowChange?.(true)
      onFollowed?.()
    } finally {
      setLoading(false)
    }
  }

  const handleUnfollow = async () => {
    if (!confirmUnfollow) {
      setConfirmUnfollow(true)
      if (confirmTimer.current) clearTimeout(confirmTimer.current)
      confirmTimer.current = setTimeout(() => setConfirmUnfollow(false), CONFIRM_MS)
      return
    }
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
    setConfirmUnfollow(false)
    setLoading(true)
    setUnfollowing(true)
    try {
      // Not confirmed by the server: it keeps pushing, so it stays «Siguiendo».
      if (!(await unfollow())) { showFailure(failCopy.unfollow_failed); return }
      setFollowingOverride(false)
      onFollowChange?.(false)
    } finally {
      setLoading(false)
      setUnfollowing(false)
    }
  }

  return {
    support,
    following,
    loading,
    failure,
    confirmUnfollow,
    notice,
    closeNotice: () => setNotice(null),
    closeFailure: () => setFailure(null),
    follow: handleFollow,
    unfollow: handleUnfollow,
    toggle: () => (following ? handleUnfollow() : handleFollow()),
  }
}

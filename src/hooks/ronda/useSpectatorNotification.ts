/**
 * useSpectatorNotification — persistent OS notification for followed rounds.
 *
 * Shows a PGA-style table of all players in the notification tray.
 * Updates once per hole closed by the whole group, and with the final result: like the server push, never on every
 * saved score (iOS ignores `silent` and every update rings).
 * Handles the "unfollow" action from the notification itself.
 *
 * Used in: /ronda-libre/[codigo] (spectator view) and /en-vivo feed.
 */

'use client'

import { useEffect, useCallback, useRef } from 'react'
import {
  showSpectatorNotification,
  isFollowingRound,
  clearSpectatorNotification,
  dropFollowedRoundLocally,
  roundStoppedFromNotification,
  type SpectatorPlayer,
} from '@/lib/round-notifications'
import { isPushSupported } from '@/lib/push-notifications'

interface UseSpectatorNotificationOptions {
  /** Round code */
  codigo: string
  /** Course name */
  courseName: string
  /** Players with current scores */
  players: SpectatorPlayer[]
  /** Holes in the round (9/18) */
  totalHoles: number
  /** Holes closed by the whole group (`hoyosCerradosDeLaRonda`) */
  hoyosCerrados: number
  /** Whether the round is finished */
  isFinished: boolean
  /** Formato de la ronda: Timba y Skins no se ordenan por golpes en el aviso. */
  formato: string | null
}

export function useSpectatorNotification(opts: UseSpectatorNotificationOptions): void {
  const { codigo, courseName, players, totalHoles, hoyosCerrados, isFinished, formato } = opts
  const shown = useRef<{ codigo: string; hoyosCerrados: number; finished: boolean } | null>(null)

  useEffect(() => {
    if (!isPushSupported() || Notification.permission !== 'granted') return
    if (!isFollowingRound(codigo)) return
    if (players.length === 0) return
    const prev = shown.current?.codigo === codigo ? shown.current : null
    if (prev && (prev.finished || (!isFinished && hoyosCerrados <= prev.hoyosCerrados))) return
    shown.current = { codigo, hoyosCerrados, finished: isFinished }

    void showSpectatorNotification({ courseName, codigo, players, totalHoles, hoyosCerrados, finished: isFinished, formato })
  }, [codigo, courseName, players, totalHoles, hoyosCerrados, isFinished, formato])

  // Listen for "unfollow" messages from the Service Worker
  const handleSWMessage = useCallback((event: MessageEvent) => {
    // Not stopped on the server: it keeps pushing, so it stays followed here.
    if (!roundStoppedFromNotification(event.data, codigo)) return
    dropFollowedRoundLocally(codigo)
    // This page may have shown it again while the server answered.
    void clearSpectatorNotification(codigo)
  }, [codigo])

  useEffect(() => {
    navigator.serviceWorker?.addEventListener('message', handleSWMessage)
    return () => {
      navigator.serviceWorker?.removeEventListener('message', handleSWMessage)
    }
  }, [handleSWMessage])
}

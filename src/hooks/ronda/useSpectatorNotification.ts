/**
 * useSpectatorNotification — persistent OS notification for followed rounds.
 *
 * Shows a PGA-style table of all players in the notification tray.
 * Updates once per hole closed by the whole group, and with the final result: like the server push, never on every
 * saved score (iOS ignores `silent` and every update rings).
 * A stop from the notification itself («Dejar de seguir»): dropRoundsStoppedFromNotifications.
 *
 * Used in: /ronda-libre/[codigo] (spectator view) and /en-vivo feed.
 */

'use client'

import { useEffect, useRef, useState } from 'react'
import {
  showSpectatorNotification,
  isFollowingRound,
  dropRoundsStoppedFromNotifications,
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
  // A round stopped with the app closed is still on the list until what the service worker kept is read: showing it
  // first would ring once and be cleared right after.
  const [stopsRead, setStopsRead] = useState(false)

  useEffect(() => dropRoundsStoppedFromNotifications(() => setStopsRead(true)), [])

  useEffect(() => {
    if (!stopsRead) return
    if (!isPushSupported() || Notification.permission !== 'granted') return
    if (!isFollowingRound(codigo)) return
    if (players.length === 0) return
    const prev = shown.current?.codigo === codigo ? shown.current : null
    if (prev && (prev.finished || (!isFinished && hoyosCerrados <= prev.hoyosCerrados))) return
    shown.current = { codigo, hoyosCerrados, finished: isFinished }

    void showSpectatorNotification({ courseName, codigo, players, totalHoles, hoyosCerrados, finished: isFinished, formato })
  }, [stopsRead, codigo, courseName, players, totalHoles, hoyosCerrados, isFinished, formato])
}

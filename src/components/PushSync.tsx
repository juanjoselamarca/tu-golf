'use client'

import { useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { syncPushOnOpen } from '@/lib/push-notifications'

/** Tras la carga inicial: la revisión no compite con lo que el usuario vino a ver. */
const START_DELAY_MS = 3000

/**
 * Revisa el registro de avisos de este dispositivo cada vez que se abre la app con sesión (también al volver a ella
 * desde otra app) y lo renueva si se perdió: syncPushOnOpen. Se monta en todas las páginas (layout raíz), como
 * FedegolfSync; sin sesión no hace nada. Nunca pide permiso ni muestra nada.
 */
export default function PushSync() {
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let running = false
    const check = () => {
      if (running || document.visibilityState !== 'visible') return
      running = true
      void syncPushOnOpen(userId).finally(() => { running = false })
    }
    const timer = setTimeout(check, START_DELAY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [userId])

  return null
}

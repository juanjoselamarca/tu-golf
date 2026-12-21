'use client'

import { useEffect } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { renewPushOnOpen } from '@/lib/follow-again'

/** Tras la carga inicial: la revisión no compite con lo que el usuario vino a ver. */
export const PUSH_SYNC_START_DELAY_MS = 3000

/**
 * Revisa el registro de avisos de este dispositivo cada vez que se abre la app con sesión (también al volver a ella
 * desde otra app) y, si murió, lo renueva y vuelve a seguir lo que seguía: renewPushOnOpen. Se monta en todas las
 * páginas (layout raíz), como FedegolfSync; sin sesión no hace nada. Nunca pide permiso ni muestra nada.
 */
export default function PushSync() {
  const { user } = useAuth()
  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    let stopped = false
    let running = false
    const check = () => {
      if (stopped || running || document.visibilityState !== 'visible') return
      running = true
      void renewPushOnOpen(userId, () => stopped).finally(() => { running = false })
    }
    const timer = setTimeout(check, PUSH_SYNC_START_DELAY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [userId])

  return null
}

'use client'

// ─── Hook de identidad del espectador ──────────────────────────────────────
// Extraído del componente monolítico [codigo]/page.tsx (job "Resultados v2").
// Solo dice quién mira: anónimo o su userId. La invitación a crear cuenta del pie (InvitacionACrear, 30-dic) no vive
// acá: la decide AuthContext.

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'

export interface UseViewerResult {
  isAnonymous: boolean
  currentUserId: string | null
}

export function useViewer(): UseViewerResult {
  const [isAnonymous, setIsAnonymous] = useState(true)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsAnonymous(!user)
      setCurrentUserId(user?.id ?? null)
    })
  }, [])

  return { isAnonymous, currentUserId }
}

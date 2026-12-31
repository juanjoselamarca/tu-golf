'use client'

// ─── Hook de identidad del espectador ──────────────────────────────────────
// Extraído del componente monolítico [codigo]/page.tsx (job "Resultados v2").
// Maneja: sesión auth (anónimo / userId) y el modal de auth que abre el usuario
// al tocar algo que pide cuenta (requireAuth). La invitación a crear cuenta del pie (InvitacionACrear, 30-dic) no
// vive acá: la decide AuthContext.

import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'

export interface UseViewerResult {
  isAnonymous: boolean
  currentUserId: string | null
  showAuthModal: boolean
  authModalAction: string
  /** Abre el modal de auth si el usuario es anónimo. Devuelve true si lo abrió. */
  requireAuth: (action: string) => boolean
  closeAuthModal: () => void
}

export function useViewer(): UseViewerResult {
  const [isAnonymous, setIsAnonymous] = useState(true)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [showAuthModal, setShowAuthModal] = useState(false)
  const [authModalAction, setAuthModalAction] = useState('')

  // Sesión auth.
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsAnonymous(!user)
      setCurrentUserId(user?.id ?? null)
    })
  }, [])

  const requireAuth = useCallback((action: string) => {
    if (isAnonymous) {
      setAuthModalAction(action)
      setShowAuthModal(true)
      return true
    }
    return false
  }, [isAnonymous])

  const closeAuthModal = useCallback(() => setShowAuthModal(false), [])

  return {
    isAnonymous, currentUserId,
    showAuthModal, authModalAction, requireAuth, closeAuthModal,
  }
}

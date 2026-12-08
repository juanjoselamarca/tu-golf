import { useCallback, useEffect, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { useToast } from '@/hooks/useToast'
import type { TournamentMember } from '@/lib/data/tournaments/members'

/** `oculto` = quien mira no ve los organizadores (403): la fila no se pinta. */
export type EstadoDeMiembros = 'cargando' | 'listo' | 'error' | 'oculto'

export const TEXTO_ERROR_DE_RED = 'Sin conexión. Intenta de nuevo.'

/**
 * Organizadores del torneo creado (dueño + co-organizadores) y sus altas y bajas por
 * `/api/torneos/[slug]/members`. El servidor decide quién puede; acá solo se refleja `canManage`.
 */
export function useTournamentMembers(slug: string) {
  const { showError, showSuccess } = useToast()
  const [estado, setEstado] = useState<EstadoDeMiembros>('cargando')
  const [members, setMembers] = useState<TournamentMember[]>([])
  const [canManage, setCanManage] = useState(false)
  /** userId que se está agregando o quitando (deshabilita su botón). */
  const [ocupado, setOcupado] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    try {
      const res = await fetch(`/api/torneos/${slug}/members`, { cache: 'no-store' })
      if (res.status === 403 || res.status === 401) { setEstado('oculto'); return }
      if (!res.ok) { setEstado('error'); return }
      const data = (await res.json()) as { members: TournamentMember[]; canManage: boolean }
      setMembers(data.members)
      setCanManage(data.canManage)
      setEstado('listo')
    } catch (err) {
      captureError(err, { context: 'useTournamentMembers.cargar', meta: { slug } })
      setEstado('error')
    }
  }, [slug])

  useEffect(() => { void cargar() }, [cargar])

  async function cambiar(userId: string, init: RequestInit, url: string, exito: string): Promise<boolean> {
    setOcupado(userId)
    try {
      const res = await fetch(url, init)
      const data = (await res.json().catch(() => ({}))) as { message?: string }
      if (!res.ok) {
        showError('No se pudo guardar', data.message ?? 'Intenta de nuevo.')
        return false
      }
      showSuccess(exito)
      await cargar()
      return true
    } catch (err) {
      captureError(err, { context: 'useTournamentMembers.cambiar', meta: { slug } })
      showError('No se pudo guardar', TEXTO_ERROR_DE_RED)
      return false
    } finally {
      setOcupado(null)
    }
  }

  const agregar = (perfil: { id: string; name: string | null }) =>
    cambiar(perfil.id, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: perfil.id }),
    }, `/api/torneos/${slug}/members`, `${perfil.name ?? 'Listo'}: ahora organiza el torneo`)

  const quitar = (miembro: TournamentMember) =>
    cambiar(miembro.userId, { method: 'DELETE' }, `/api/torneos/${slug}/members/${miembro.userId}`,
      `${miembro.name ?? 'Listo'}: ya no organiza el torneo`)

  return { estado, members, canManage, ocupado, agregar, quitar, reintentar: cargar }
}

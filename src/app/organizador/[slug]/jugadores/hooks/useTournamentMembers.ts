'use client'

// Tournament admins in the organizer panel: reads, invites and removes against `/api/torneos/[slug]/members`.
// The view is `components/TournamentMembersCard.tsx`.

import { useCallback, useEffect, useState } from 'react'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { MEMBERS_REQUEST_TIMEOUT_MS } from '@/lib/red/plazos'
import { captureError } from '@/lib/error-tracking'
import { MAX_TOURNAMENT_ADMINS } from '@/golf/torneo/permissions'
import { OWNER_PLAN_UNVERIFIED_MESSAGE, OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE } from '@/golf/billing/modo-por-plan'
import type { TournamentMembersPanel } from '@/lib/data/tournaments/members'

export const ADMIN_CAP_MESSAGE = `Ya hay ${MAX_TOURNAMENT_ADMINS} administradores contando al dueño, el máximo.`

export function memberErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'sin_permiso': return 'No tienes permiso para cambiar los administradores de este torneo.'
    case 'rol_superior': return 'No puedes cambiar a alguien con más permisos que tú.'
    case 'es_el_dueno': return 'El dueño del torneo no se puede quitar.'
    case 'usuario_no_existe': return 'Esa persona no tiene cuenta en Golfers+.'
    case 'tope_admins': return ADMIN_CAP_MESSAGE
    case 'vinculo_cambio': return 'El torneo cambió mientras guardabas. Inténtalo de nuevo.'
    case 'pro_required': return OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE
    case 'plan_unavailable': return OWNER_PLAN_UNVERIFIED_MESSAGE
    case 'rate_limited': return 'Demasiados cambios seguidos. Espera unos minutos.'
    case 'unauthorized': return 'Tu sesión expiró. Vuelve a entrar para seguir.'
    default: return 'No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.'
  }
}

export interface TournamentMembersState {
  loading: boolean
  /** The first read failed: the card offers to retry instead of an empty list. */
  loadFailed: boolean
  saving: boolean
  error: string | null
  panel: TournamentMembersPanel | null
}

/** `panel` is null when a write was saved but the server could not re-read the list. */
type MembersResult = { ok: true; panel: TournamentMembersPanel | null } | { ok: false; code?: string }

const isPanel = (json: unknown): json is TournamentMembersPanel =>
  typeof json === 'object' && json !== null && 'owner' in json

export function useTournamentMembers(slug: string) {
  const [state, setState] = useState<TournamentMembersState>({
    loading: true, loadFailed: false, saving: false, error: null, panel: null,
  })
  const url = `/api/torneos/${encodeURIComponent(slug)}/members`

  const request = useCallback(async (path: string, init: RequestInit): Promise<MembersResult> => {
    try {
      const { res, json } = await fetchJsonConPlazo(path, init, MEMBERS_REQUEST_TIMEOUT_MS, { leerCuerpoSiNoOk: true })
      if (!res.ok) return { ok: false, code: (json as { error?: string } | null)?.error }
      return { ok: true, panel: isPanel(json) ? json : null }
    } catch (err) {
      void captureError(err, { context: 'organizador.members', meta: { slug, method: init.method ?? 'GET' } })
      return { ok: false }
    }
  }, [slug])

  const read = useCallback(async (): Promise<TournamentMembersPanel | null> => {
    const r = await request(url, { method: 'GET', cache: 'no-store' })
    return r.ok ? r.panel : null
  }, [request, url])

  useEffect(() => {
    let alive = true
    void read().then((panel) => {
      if (!alive) return
      setState((s) => (panel ? { ...s, loading: false, loadFailed: false, panel } : { ...s, loading: false, loadFailed: true }))
    })
    return () => { alive = false }
  }, [read])

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, loadFailed: false }))
    const panel = await read()
    setState((s) => (panel ? { ...s, loading: false, panel } : { ...s, loading: false, loadFailed: true }))
  }, [read])

  /**
   * `landed` says whether a list shows the change. `saving` stays on until any re-read is back, so a later write
   * cannot be overwritten by an older list.
   */
  const write = useCallback(async (path: string, init: RequestInit, landed: (panel: TournamentMembersPanel) => boolean): Promise<boolean> => {
    setState((s) => ({ ...s, saving: true, error: null }))
    const r = await request(path, init)
    if (r.ok && r.panel) {
      const panel = r.panel
      setState((s) => ({ ...s, saving: false, panel }))
      return true
    }
    // Re-read when the write was saved without a list, when no answer came (the change may have landed; both writes
    // are idempotent, so retrying is safe) or when the permission is gone (another admin removed the viewer).
    const code = r.ok ? undefined : r.code
    const mustReread = r.ok || code === undefined || code === 'sin_permiso'
    const fresh = mustReread ? await read() : null
    const done = r.ok || (code === undefined && fresh !== null && landed(fresh))
    setState((s) => {
      if (fresh) return { ...s, saving: false, panel: fresh, error: done ? null : memberErrorMessage(code) }
      // Saved but no list to show: offer to retry instead of a list that hides the change.
      if (r.ok) return { ...s, saving: false, loadFailed: true }
      // Without the permission the viewer may not even read the list: stop offering changes. Without the owner's
      // plan (lost while the panel was open): stop offering the search.
      const panel = !s.panel ? s.panel
        : code === 'sin_permiso' ? { ...s.panel, canManage: false }
        : code === 'pro_required' ? { ...s.panel, canInvite: false }
        : s.panel
      return { ...s, saving: false, panel, error: memberErrorMessage(code) }
    })
    return done
  }, [request, read])

  const invite = useCallback(
    (userId: string) => write(
      url,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) },
      (panel) => panel.members.some((member) => member.userId === userId),
    ),
    [write, url],
  )
  const remove = useCallback(
    (userId: string) => write(
      `${url}/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
      (panel) => !panel.members.some((member) => member.userId === userId),
    ),
    [write, url],
  )
  const clearError = useCallback(() => setState((s) => (s.error ? { ...s, error: null } : s)), [])

  const capReached = state.panel !== null && 1 + state.panel.members.length >= MAX_TOURNAMENT_ADMINS

  return { ...state, capReached, reload, invite, remove, clearError }
}

'use client'

// Tournament admins in the organizer panel: reads, invites and removes against `/api/torneos/[slug]/members`.
// The view is `components/TournamentMembersCard.tsx`.

import { useCallback, useEffect, useState } from 'react'
import { fetchJsonConPlazo } from '@/lib/red/fetch-json-con-plazo'
import { MEMBERS_REQUEST_TIMEOUT_MS } from '@/lib/red/plazos'
import { captureError } from '@/lib/error-tracking'
import { MAX_TOURNAMENT_ADMINS } from '@/golf/torneo/permissions'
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

type MembersResult = { ok: true; panel: TournamentMembersPanel } | { ok: false; code?: string }

export function useTournamentMembers(slug: string) {
  const [state, setState] = useState<TournamentMembersState>({
    loading: true, loadFailed: false, saving: false, error: null, panel: null,
  })
  const url = `/api/torneos/${encodeURIComponent(slug)}/members`

  const request = useCallback(async (path: string, init: RequestInit): Promise<MembersResult> => {
    try {
      const { res, json } = await fetchJsonConPlazo(path, init, MEMBERS_REQUEST_TIMEOUT_MS, { leerCuerpoSiNoOk: true })
      if (!res.ok) return { ok: false, code: (json as { error?: string } | null)?.error }
      return { ok: true, panel: json as TournamentMembersPanel }
    } catch (err) {
      void captureError(err, { context: 'organizador.members', meta: { slug, method: init.method ?? 'GET' } })
      return { ok: false }
    }
  }, [slug])

  const read = useCallback(() => request(url, { method: 'GET', cache: 'no-store' }), [request, url])

  useEffect(() => {
    let alive = true
    void read().then((r) => {
      if (!alive) return
      setState((s) => (r.ok ? { ...s, loading: false, loadFailed: false, panel: r.panel } : { ...s, loading: false, loadFailed: true }))
    })
    return () => { alive = false }
  }, [read])

  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, loadFailed: false }))
    const r = await read()
    setState((s) => (r.ok ? { ...s, loading: false, panel: r.panel } : { ...s, loading: false, loadFailed: true }))
  }, [read])

  const write = useCallback(async (path: string, init: RequestInit): Promise<boolean> => {
    setState((s) => ({ ...s, saving: true, error: null }))
    const r = await request(path, init)
    setState((s) => (r.ok ? { ...s, saving: false, panel: r.panel } : { ...s, saving: false, error: memberErrorMessage(r.code) }))
    // Without an answer the change may have landed: re-read so the list shows what the server has. Both writes are
    // idempotent, so retrying after this is safe.
    if (!r.ok && r.code === undefined) {
      const fresh = await read()
      if (fresh.ok) setState((s) => ({ ...s, panel: fresh.panel }))
    }
    return r.ok
  }, [request, read])

  const invite = useCallback(
    (userId: string) => write(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) }),
    [write, url],
  )
  const remove = useCallback((userId: string) => write(`${url}/${encodeURIComponent(userId)}`, { method: 'DELETE' }), [write, url])
  const clearError = useCallback(() => setState((s) => (s.error ? { ...s, error: null } : s)), [])

  const capReached = state.panel !== null && 1 + state.panel.members.length >= MAX_TOURNAMENT_ADMINS

  return { ...state, capReached, reload, invite, remove, clearError }
}

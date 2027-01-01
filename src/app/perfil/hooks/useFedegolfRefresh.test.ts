import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useFedegolfRefresh } from './useFedegolfRefresh'
import type { Profile } from '@/lib/data/perfil'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

const perfil: Profile = {
  id: 'u1', name: 'Ana', indice: 12.3, avatar_url: null,
  indice_golfers: 10.1, indice_golfers_updated_at: '2026-01-01',
  nivel: 3, nivel_updated_at: null, nivel_expires_at: null,
  subscription_tier: 'free',
}

async function actualizar(body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }))
  const onRequiereReconexion = vi.fn()
  const { result } = renderHook(() => useFedegolfRefresh(perfil, vi.fn(), vi.fn(), onRequiereReconexion))
  await act(async () => { await result.current.refresh() })
  return { onRequiereReconexion, msg: result.current.msg }
}

describe('useFedegolfRefresh', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('clave rechazada → el perfil pasa a «Reconectar», sin culpar a FedeGolf', async () => {
    const r = await actualizar({ ok: true, indice: 12.3, degradado: true, requiere_reconexion: true })
    expect(r.onRequiereReconexion).toHaveBeenCalledTimes(1)
    expect(r.msg).toBeNull()
  })

  it('FedeGolf caído → lo dice y no pide reconectar', async () => {
    const r = await actualizar({ ok: true, indice: 12.3, degradado: true, requiere_reconexion: false })
    expect(r.onRequiereReconexion).not.toHaveBeenCalled()
    expect(r.msg?.text).toContain('FedeGolf no está respondiendo')
  })
})

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'

const fetchMock = vi.fn()
;(globalThis as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useTournamentMembers, memberErrorMessage, ADMIN_CAP_MESSAGE } from './useTournamentMembers'

const respond = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

const member = (userId: string) => ({ userId, role: 'admin', name: userId })
const panel = (memberIds: string[]) => ({
  owner: { userId: 'owner', name: 'Juanjo' },
  members: memberIds.map(member),
  inEvent: false,
  canManage: true,
  canInvite: true,
  viewerId: 'owner',
})

beforeEach(() => { fetchMock.mockReset() })

describe('useTournamentMembers', () => {
  it('loads the panel from the members route', async () => {
    fetchMock.mockImplementationOnce(() => respond(200, panel(['a'])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.panel?.members).toHaveLength(1)
    expect(result.current.loadFailed).toBe(false)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/torneos/ryder/members')
  })

  it('flags a failed first read instead of showing an empty list', async () => {
    fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.loadFailed).toBe(true)
    expect(result.current.panel).toBeNull()
  })

  it('reload recovers after a failed read', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(500, { error: 'db_error' }))
      .mockImplementationOnce(() => respond(200, panel([])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loadFailed).toBe(true))
    await act(async () => { await result.current.reload() })
    expect(result.current.loadFailed).toBe(false)
    expect(result.current.panel).not.toBeNull()
  })

  it('reaches the cap with the owner plus three admins', async () => {
    fetchMock.mockImplementationOnce(() => respond(200, panel(['a', 'b', 'c'])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.capReached).toBe(true)
  })

  it('invites with a POST and keeps the returned panel', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel([])))
      .mockImplementationOnce(() => respond(200, panel(['new'])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = false
    await act(async () => { ok = await result.current.invite('new') })
    expect(ok).toBe(true)
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toBe('/api/torneos/ryder/members')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ userId: 'new' })
    expect(result.current.panel?.members.map((x) => x.userId)).toEqual(['new'])
  })

  it('removes with a DELETE on the member path', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel(['a'])))
      .mockImplementationOnce(() => respond(200, panel([])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { await result.current.remove('a') })
    expect(fetchMock.mock.calls[1][0]).toBe('/api/torneos/ryder/members/a')
    expect(fetchMock.mock.calls[1][1].method).toBe('DELETE')
    expect(result.current.panel?.members).toEqual([])
  })

  it('shows the reason of a rejected write and keeps the list', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel(['a', 'b'])))
      .mockImplementationOnce(() => respond(409, { error: 'tope_admins' }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = true
    await act(async () => { ok = await result.current.invite('c') })
    expect(ok).toBe(false)
    expect(result.current.error).toBe(ADMIN_CAP_MESSAGE)
    expect(result.current.panel?.members).toHaveLength(2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('shows the plan rejection without re-reading: nothing was written', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel(['a'])))
      .mockImplementationOnce(() => respond(403, { error: 'pro_required', feature: 'tournament-collab', requiredTier: 'pro', message: 'x' }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = true
    await act(async () => { ok = await result.current.invite('c') })
    expect(ok).toBe(false)
    expect(result.current.error).toBe(memberErrorMessage('pro_required'))
    expect(result.current.panel?.canManage).toBe(true)
    expect(result.current.panel?.canInvite).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps offering the search when the owner\'s plan could not be read', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel(['a'])))
      .mockImplementationOnce(() => respond(503, { error: 'plan_unavailable', message: 'x' }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { await result.current.invite('c') })
    expect(result.current.error).toBe(memberErrorMessage('plan_unavailable'))
    expect(result.current.panel?.canInvite).toBe(true)
  })

  it('treats a write without answer as done when the re-read shows it landed', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel([])))
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
      .mockImplementationOnce(() => respond(200, panel(['new'])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = false
    await act(async () => { ok = await result.current.invite('new') })
    expect(ok).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.panel?.members.map((x) => x.userId)).toEqual(['new'])
  })

  it('shows the generic error when a write without answer did not land', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel(['a'])))
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
      .mockImplementationOnce(() => respond(200, panel(['a'])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = true
    await act(async () => { ok = await result.current.remove('a') })
    expect(ok).toBe(false)
    expect(result.current.error).toBe(memberErrorMessage(undefined))
  })

  it('re-reads after a saved write that came back without the list', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel([])))
      .mockImplementationOnce(() => respond(200, { saved: true }))
      .mockImplementationOnce(() => respond(200, panel(['new'])))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = false
    await act(async () => { ok = await result.current.invite('new') })
    expect(ok).toBe(true)
    expect(result.current.error).toBeNull()
    expect(result.current.panel?.members.map((x) => x.userId)).toEqual(['new'])
  })

  it('keeps saving on until the re-read is back, so no other write can start meanwhile', async () => {
    let answer: (value: Response) => void = () => {}
    fetchMock
      .mockImplementationOnce(() => respond(200, panel([])))
      .mockImplementationOnce(() => respond(200, { saved: true }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { answer = resolve }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let pending: Promise<boolean> = Promise.resolve(false)
    act(() => { pending = result.current.invite('new') })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expect(result.current.saving).toBe(true)
    await act(async () => {
      answer(new Response(JSON.stringify(panel(['new'])), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      await pending
    })
    expect(result.current.saving).toBe(false)
  })

  it('re-reads when the permission is gone, so the card stops offering changes', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel([])))
      .mockImplementationOnce(() => respond(403, { error: 'sin_permiso' }))
      .mockImplementationOnce(() => respond(200, { ...panel([]), canManage: false }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { await result.current.invite('x') })
    expect(result.current.error).toBe(memberErrorMessage('sin_permiso'))
    expect(result.current.panel?.canManage).toBe(false)
    act(() => result.current.clearError())
    expect(result.current.error).toBeNull()
  })

  it('stops offering changes when the permission is gone and the list cannot be read either', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel(['a'])))
      .mockImplementationOnce(() => respond(403, { error: 'sin_permiso' }))
      .mockImplementationOnce(() => respond(403, { error: 'sin_permiso' }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { await result.current.remove('a') })
    expect(result.current.error).toBe(memberErrorMessage('sin_permiso'))
    expect(result.current.panel?.canManage).toBe(false)
  })

  it('offers to retry when the write was saved but no list could be read', async () => {
    fetchMock
      .mockImplementationOnce(() => respond(200, panel([])))
      .mockImplementationOnce(() => respond(200, { saved: true }))
      .mockImplementationOnce(() => respond(500, { error: 'db_error' }))
    const { result } = renderHook(() => useTournamentMembers('ryder'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    let ok = false
    await act(async () => { ok = await result.current.invite('new') })
    expect(ok).toBe(true)
    expect(result.current.loadFailed).toBe(true)
    expect(result.current.saving).toBe(false)
  })
})

describe('memberErrorMessage', () => {
  it('has a specific message for every RPC reason and a generic fallback', () => {
    const reasons = ['sin_permiso', 'rol_superior', 'es_el_dueno', 'usuario_no_existe', 'tope_admins', 'vinculo_cambio', 'rate_limited', 'unauthorized', 'pro_required', 'plan_unavailable']
    const generic = memberErrorMessage(undefined)
    for (const reason of reasons) expect(memberErrorMessage(reason)).not.toBe(generic)
    expect(memberErrorMessage('error')).toBe(generic)
  })
})

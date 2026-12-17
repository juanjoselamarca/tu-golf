import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'

const renewPushOnOpen = vi.hoisted(() => vi.fn())
const auth = vi.hoisted(() => ({ user: null as { id: string } | null }))
vi.mock('@/lib/follow-again', () => ({ renewPushOnOpen }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }))

import PushSync, { PUSH_SYNC_START_DELAY_MS } from '../PushSync'

const visible = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
  renewPushOnOpen.mockReset().mockResolvedValue('confirmado')
  auth.user = { id: 'u1' }
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
})
afterEach(() => { vi.useRealTimers() })

describe('PushSync', () => {
  it('sin sesión no revisa nada', async () => {
    auth.user = null
    render(<PushSync />)
    await act(async () => { vi.advanceTimersByTime(PUSH_SYNC_START_DELAY_MS) })
    expect(renewPushOnOpen).not.toHaveBeenCalled()
  })

  it('revisa tras la carga inicial y al volver a la app, nunca dos a la vez', async () => {
    let finish = () => {}
    renewPushOnOpen.mockImplementation(() => new Promise<void>((r) => { finish = r }))
    render(<PushSync />)
    expect(renewPushOnOpen).not.toHaveBeenCalled()
    await act(async () => { vi.advanceTimersByTime(PUSH_SYNC_START_DELAY_MS) })
    expect(renewPushOnOpen).toHaveBeenCalledWith('u1', expect.any(Function))
    visible('visible')
    expect(renewPushOnOpen).toHaveBeenCalledTimes(1)
    await act(async () => { finish() })
    visible('hidden')
    expect(renewPushOnOpen).toHaveBeenCalledTimes(1)
    visible('visible')
    expect(renewPushOnOpen).toHaveBeenCalledTimes(2)
  })

  it('al cerrar sesión detiene la revisión en curso y no vuelve a revisar', async () => {
    const { unmount } = render(<PushSync />)
    await act(async () => { vi.advanceTimersByTime(PUSH_SYNC_START_DELAY_MS) })
    const stopped = renewPushOnOpen.mock.calls[0][1] as () => boolean
    expect(stopped()).toBe(false)
    unmount()
    expect(stopped()).toBe(true)
    visible('visible')
    expect(renewPushOnOpen).toHaveBeenCalledTimes(1)
  })
})

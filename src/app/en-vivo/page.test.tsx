import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

const stops = vi.hoisted(() => ({ cleanup: vi.fn(), drop: vi.fn() }))
vi.mock('@/lib/round-notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/round-notifications')>()),
  dropRoundsStoppedFromNotifications: stops.drop.mockImplementation(() => stops.cleanup),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackPageView: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }))

import EnVivoPage from './page'

describe('/en-vivo', () => {
  it('drops from the list what was stopped from a notification, while it is open', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    const { unmount } = render(<EnVivoPage />)
    expect(stops.drop).toHaveBeenCalledTimes(1)
    unmount()
    expect(stops.cleanup).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})

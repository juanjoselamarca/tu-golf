import { describe, it, expect, vi, beforeEach } from 'vitest'

const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

import { fetchIsRondaManager } from './ronda-manager'

const clientAnswering = (answer: { data?: unknown; error?: { code: string } | null; status: number }) => {
  const rpc = vi.fn(async () => ({ data: null, error: null, ...answer }))
  return { rpc, client: { rpc } as unknown as Parameters<typeof fetchIsRondaManager>[0] }
}

describe('fetchIsRondaManager', () => {
  beforeEach(() => captureError.mockReset())

  it('asks is_ronda_manager for the round and returns its answer', async () => {
    const yes = clientAnswering({ data: true, status: 200 })
    expect(await fetchIsRondaManager(yes.client, 'r1')).toBe(true)
    expect(yes.rpc).toHaveBeenCalledWith('is_ronda_manager', { p_ronda_id: 'r1' })
    expect(await fetchIsRondaManager(clientAnswering({ data: false, status: 200 }).client, 'r1')).toBe(false)
    expect(captureError).not.toHaveBeenCalled()
  })

  it('a base without the migration degrades to the creator-only rule and reports it', async () => {
    expect(await fetchIsRondaManager(clientAnswering({ error: { code: 'PGRST202' }, status: 404 }).client, 'r1')).toBe(false)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({
      context: 'ronda_manager.degraded', level: 'warning', meta: { rondaId: 'r1' },
    }))
  })

  it('any other error (network, 5xx, expired session, rate limit, 403) throws so the caller retries', async () => {
    const answers = [
      { error: { code: '' }, status: 0 },
      { error: { code: '57014' }, status: 503 },
      { error: { code: 'PGRST301' }, status: 401 },
      { error: { code: '' }, status: 429 },
      { error: { code: '42501' }, status: 403 },
    ]
    for (const a of answers) {
      await expect(fetchIsRondaManager(clientAnswering(a).client, 'r1')).rejects.toThrow('is_ronda_manager')
    }
    expect(captureError).not.toHaveBeenCalled()
  })
})

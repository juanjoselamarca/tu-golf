/**
 * Tests de /api/push/subscribe — `nuevo` le dice al dispositivo que el servidor no tenía su registro (se borró por
 * muerto al enviar), para que lo cambie por uno nuevo (syncPushOnOpen).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'

const getUserMock = vi.fn()
vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({ auth: { getUser: getUserMock } })),
}))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: vi.fn(() => ({})) }))
vi.mock('@/lib/push/subscriptions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/push/subscriptions')>()
  return { ...real, upsertPushSubscription: vi.fn() }
})
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

import { POST } from '@/app/api/push/subscribe/route'
import { upsertPushSubscription } from '@/lib/push/subscriptions'

const SUB = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: 'BPUBLICKEYPUBLICKEYPUBLICKEY', auth: 'AUTHSECRET123' },
}
let ip = 0
const req = (body: unknown) => new NextRequest('http://localhost/api/push/subscribe', {
  method: 'POST',
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.1.0.${++ip}` },
})

beforeEach(() => {
  vi.clearAllMocks()
  getUserMock.mockResolvedValue({ data: { user: { id: 'u1' } } })
})

describe('POST /api/push/subscribe', () => {
  it('un registro que el servidor ya tenía no es nuevo', async () => {
    vi.mocked(upsertPushSubscription).mockResolvedValue({ id: 's1', existed: true })
    const res = await POST(req({ subscription: SUB }))
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ success: true, nuevo: false })
    expect(upsertPushSubscription).toHaveBeenCalledWith(expect.anything(), { subscription: SUB, userId: 'u1' })
  })

  it('un registro que el servidor no tenía es nuevo', async () => {
    vi.mocked(upsertPushSubscription).mockResolvedValue({ id: 's2', existed: false })
    const res = await POST(req({ subscription: SUB }))
    await expect(res.json()).resolves.toEqual({ success: true, nuevo: true })
  })

  it('sin sesión no guarda nada', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } })
    const res = await POST(req({ subscription: SUB }))
    expect(res.status).toBe(401)
    expect(upsertPushSubscription).not.toHaveBeenCalled()
  })

  it('el límite es por cuenta: en el wifi del club (una sola IP) una cuenta no deja sin guardar a las demás', async () => {
    vi.mocked(upsertPushSubscription).mockResolvedValue({ id: 's1', existed: true })
    const sameIp = () => new NextRequest('http://localhost/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription: SUB }),
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.9.9.9' },
    })
    getUserMock.mockResolvedValue({ data: { user: { id: 'limite-a' } } })
    for (let i = 0; i < 10; i++) expect((await POST(sameIp())).status).toBe(200)
    expect((await POST(sameIp())).status).toBe(429)
    getUserMock.mockResolvedValue({ data: { user: { id: 'limite-b' } } })
    expect((await POST(sameIp())).status).toBe(200)
  })
})

/**
 * triggerRoundUpdatePush — throttle con envío final (review I3).
 *
 * 4 jugadores anotan el mismo hoyo en <15s: antes salía sólo el primero y el
 * resto de la ventana se perdía (el espectador veía al jugador 1 con un hoyo
 * de más). Ahora: el primero sale al instante y UNO más al cerrar la ventana.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'test-vapid-key')
vi.mock('./error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
let pushSupported = false
vi.mock('./push-notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./push-notifications')>()),
  isPushSupported: () => pushSupported,
}))

import {
  triggerRoundUpdatePush, pushThrottleRemainingMs, PUSH_THROTTLE_MS, FORCE_RETRY_DELAYS_MS, forgetFollowedRounds, getFollowedRounds,
  dropFollowedRoundLocally, subscribeFollowedRounds, roundStoppedFromNotification, dropRoundsStoppedFromNotifications,
  STOPPED_ROUNDS_CACHE, spectatorTag,
} from './round-notifications'

const fetchMock = vi.fn(async () => ({ ok: true }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-25T20:00:00Z'))
  sessionStorage.clear()
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const bodies = () => fetchMock.mock.calls.map(c => JSON.parse((c as unknown as [string, { body: string }])[1].body).codigo)

describe('triggerRoundUpdatePush', () => {
  it('primer guardado sale al instante', () => {
    triggerRoundUpdatePush('ABC')
    expect(bodies()).toEqual(['ABC'])
  })

  it('4 guardados en 3s → 1 inmediato + 1 al cerrar la ventana de 15s (no 4, no 1)', () => {
    triggerRoundUpdatePush('ABC')
    vi.advanceTimersByTime(1000); triggerRoundUpdatePush('ABC')
    vi.advanceTimersByTime(1000); triggerRoundUpdatePush('ABC')
    vi.advanceTimersByTime(1000); triggerRoundUpdatePush('ABC')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(PUSH_THROTTLE_MS - 3000 - 1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    // Y la ventana se re-arma desde el envío final.
    triggerRoundUpdatePush('ABC')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('rondas distintas no se frenan entre sí', () => {
    triggerRoundUpdatePush('ABC')
    triggerRoundUpdatePush('XYZ')
    expect(bodies()).toEqual(['ABC', 'XYZ'])
  })

  it('force (ronda finalizada) salta el throttle y cancela el envío pendiente', () => {
    triggerRoundUpdatePush('ABC')
    vi.advanceTimersByTime(500); triggerRoundUpdatePush('ABC')  // queda pendiente
    triggerRoundUpdatePush('ABC', { force: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(PUSH_THROTTLE_MS * 2)
    expect(fetchMock).toHaveBeenCalledTimes(2)  // el pendiente se canceló
  })

  it('sin fetch (entorno sin red) no explota', () => {
    vi.stubGlobal('fetch', undefined)
    expect(() => triggerRoundUpdatePush('ABC', { force: true })).not.toThrow()
  })

  it('el jugadorId (invitado sin cuenta) viaja en el body, también en el envío final', () => {
    triggerRoundUpdatePush('ABC', { jugadorId: 'j-1' })
    vi.advanceTimersByTime(1000); triggerRoundUpdatePush('ABC', { jugadorId: 'j-1' })
    vi.advanceTimersByTime(PUSH_THROTTLE_MS)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const c of fetchMock.mock.calls) {
      expect(JSON.parse((c as unknown as [string, { body: string }])[1].body)).toEqual({ codigo: 'ABC', jugadorId: 'j-1' })
    }
  })

  it('force reintenta ante no-2xx (0 / 500 / 1500 ms) y para al primer 2xx — el resultado final no se pierde (review I-B)', async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true })
    triggerRoundUpdatePush('FIN', { force: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(500)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1500)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(FORCE_RETRY_DELAYS_MS).toEqual([0, 500, 1500])
  })

  it('un envío forzado no pierde el jugadorId del envío pendiente (invitado que termina la ronda, review C-1)', () => {
    triggerRoundUpdatePush('GST', { jugadorId: 'j-guest' })          // sale ya
    vi.advanceTimersByTime(1000); triggerRoundUpdatePush('GST', { jugadorId: 'j-guest' })  // queda pendiente
    triggerRoundUpdatePush('GST', { force: true })                   // finalizar sin jugadorId explícito
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse((fetchMock.mock.calls[1] as unknown as [string, { body: string }])[1].body)).toEqual({ codigo: 'GST', jugadorId: 'j-guest' })
  })

  it('el envío final (trailing) usa el jugadorId del último guardado', () => {
    triggerRoundUpdatePush('TRL')
    vi.advanceTimersByTime(1000); triggerRoundUpdatePush('TRL', { jugadorId: 'j-2' })
    vi.advanceTimersByTime(PUSH_THROTTLE_MS)
    expect(JSON.parse((fetchMock.mock.calls[1] as unknown as [string, { body: string }])[1].body)).toEqual({ codigo: 'TRL', jugadorId: 'j-2' })
  })

  it('sin force NO reintenta (el siguiente guardado ya trae el estado nuevo)', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false })
    triggerRoundUpdatePush('NOF')
    await vi.advanceTimersByTimeAsync(5000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('pushThrottleRemainingMs', () => {
  it('0 y marca la ventana; después informa lo que falta', () => {
    expect(pushThrottleRemainingMs('Q', 1_000_000)).toBe(0)
    expect(pushThrottleRemainingMs('Q', 1_005_000)).toBe(PUSH_THROTTLE_MS - 5_000)
    expect(pushThrottleRemainingMs('Q', 1_000_000 + PUSH_THROTTLE_MS)).toBe(0)
  })
})

describe('forgetFollowedRounds', () => {
  it('leaves no round followed on this device', () => {
    localStorage.setItem('golfers-followed-rounds', JSON.stringify([{ codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 }]))
    expect(getFollowedRounds()).toHaveLength(1)
    const onChange = vi.fn()
    const stop = subscribeFollowedRounds(onChange)
    forgetFollowedRounds()
    stop()
    expect(getFollowedRounds()).toEqual([])
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})

describe('roundStoppedFromNotification', () => {
  it('names a round only when the server stopped it', () => {
    expect(roundStoppedFromNotification({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok: true })).toBe('ABC123')
    expect(roundStoppedFromNotification({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok: false })).toBeNull()
    expect(roundStoppedFromNotification({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123' })).toBeNull()
    expect(roundStoppedFromNotification({ type: 'UNFOLLOW_ROUND', rondaCodigo: 7, ok: true })).toBeNull()
    expect(roundStoppedFromNotification({ type: 'UNFOLLOW_TOURNAMENT', ok: true })).toBeNull()
    expect(roundStoppedFromNotification(null)).toBeNull()
  })
})

describe('a round stopped from its notification', () => {
  let worker: EventTarget
  const postMessage = vi.fn()
  const follow = (...rounds: Array<[string, number]>) => localStorage.setItem('golfers-followed-rounds',
    JSON.stringify(rounds.map(([codigo, followedAt]) => ({ codigo, courseName: 'Los Leones', followedAt }))))
  const followed = () => getFollowedRounds().map(r => r.codigo)
  const cleared = () => postMessage.mock.calls.map(([m]) => (m as { type: string; payload: { tag: string } }))
    .filter(m => m.type === 'CLEAR_NOTIFICATION').map(m => m.payload.tag)
  const stopped = (data: unknown) => worker.dispatchEvent(new MessageEvent('message', { data }))
  const settle = () => new Promise(resolve => setTimeout(resolve, 0))

  // Cache Storage as public/sw.js leaves it: one entry per round the server stopped, with when.
  function stubKeptByServiceWorker(bodies: string[]) {
    const kept = new Map(bodies.map((body, i) => [`https://golfersplus.vercel.app/__ronda-detenida?i=${i}`, body]))
    const cache = {
      keys: async () => [...kept.keys()].map(url => ({ url })),
      match: async (req: { url: string }) => (kept.has(req.url) ? { text: async () => kept.get(req.url)! } : undefined),
      delete: async (req: { url: string }) => kept.delete(req.url),
    }
    const open = vi.fn(async (_name: string) => cache)
    vi.stubGlobal('caches', { open })
    return { kept, open }
  }
  const keptStop = (rondaCodigo: string, stoppedAt: number) => JSON.stringify({ rondaCodigo, stoppedAt })

  beforeEach(() => {
    vi.useRealTimers()
    localStorage.clear()
    postMessage.mockClear()
    pushSupported = true
    worker = Object.assign(new EventTarget(), { ready: Promise.resolve({ active: { postMessage } }) })
    Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true })
  })
  afterEach(() => {
    pushSupported = false
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('when a page opens, leaves the list and the tray even if the app was closed; one followed again after stays', async () => {
    follow(['ABC123', 1_000], ['XYZ789', 5_000], ['QRS111', 3_000], ['LMN456', 1_000])
    const { kept, open } = stubKeptByServiceWorker([keptStop('ABC123', 2_000), keptStop('XYZ789', 3_000), keptStop('QRS111', 3_000), 'not json'])
    const seen: string[][] = []
    dropRoundsStoppedFromNotifications(() => seen.push(followed()))
    await settle()
    expect(open).toHaveBeenCalledWith(STOPPED_ROUNDS_CACHE)
    expect(followed()).toEqual(['XYZ789', 'QRS111', 'LMN456'])
    expect(seen).toEqual([['XYZ789', 'QRS111', 'LMN456']])
    expect(cleared()).toEqual([spectatorTag('ABC123')])
    expect(kept.size).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('a round kept by an older list, without when it was followed, leaves it too', async () => {
    localStorage.setItem('golfers-followed-rounds', JSON.stringify([{ codigo: 'ABC123', courseName: 'Los Leones' }]))
    stubKeptByServiceWorker([keptStop('ABC123', 2_000)])
    dropRoundsStoppedFromNotifications()
    await settle()
    expect(followed()).toEqual([])
  })

  it('while the page is open, the message drops it, clears it and takes out what was kept; one not stopped stays', async () => {
    follow(['ABC123', 1_000], ['XYZ789', 1_000])
    const { kept } = stubKeptByServiceWorker([])
    const stop = dropRoundsStoppedFromNotifications()
    await settle()
    kept.set('https://golfersplus.vercel.app/__ronda-detenida?codigo=ABC123', keptStop('ABC123', 2_000))
    stopped({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok: true })
    stopped({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'XYZ789', ok: false })
    await settle()
    expect(followed()).toEqual(['XYZ789'])
    expect(cleared()).toEqual([spectatorTag('ABC123')])
    expect(kept.size).toBe(0)
    stop()
    stopped({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'XYZ789', ok: true })
    expect(followed()).toEqual(['XYZ789'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('without Cache Storage, opening forgets nothing and does not throw, and the message still counts', async () => {
    follow(['ABC123', 1_000], ['XYZ789', 1_000])
    vi.stubGlobal('caches', { open: async () => { throw new Error('SecurityError') } })
    const read = vi.fn()
    dropRoundsStoppedFromNotifications(read)
    await settle()
    expect(followed()).toEqual(['ABC123', 'XYZ789'])
    expect(read).toHaveBeenCalledTimes(1)
    stopped({ type: 'UNFOLLOW_ROUND', rondaCodigo: 'ABC123', ok: true })
    await settle()
    expect(followed()).toEqual(['XYZ789'])
  })
})

describe('dropFollowedRoundLocally', () => {
  it('drops only that round, without calling the server, and tells who listens', () => {
    localStorage.setItem('golfers-followed-rounds', JSON.stringify([
      { codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 },
      { codigo: 'XYZ789', courseName: 'Valle Escondido', followedAt: 2 },
    ]))
    const onChange = vi.fn()
    const stop = subscribeFollowedRounds(onChange)
    dropFollowedRoundLocally('ABC123')
    stop()
    expect(getFollowedRounds().map(r => r.codigo)).toEqual(['XYZ789'])
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

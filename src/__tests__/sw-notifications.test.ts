/**
 * Contrato del Service Worker (public/sw.js) con la notificación del espectador.
 *
 * El SO reemplaza una notificación por otra con el MISMO tag. Para que la
 * notificación "se actualice sola" (app cerrada → push del servidor; app
 * abierta → mensaje local), ambos caminos tienen que producir el mismo tag y
 * las mismas opciones. Este test carga sw.js en un sandbox y lo verifica.
 * También: "Dejar de seguir" con la app cerrada llega al servidor (review C2) y
 * un avance que llegue después del resultado final no lo tapa (carrera).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { buildSpectatorNotification, spectatorTag, spectatorTeamTag } from '@/golf/notifications/spectator'
import { followTag, playerTag, teamTag, tournamentPartTag, tournamentTag } from '@/golf/notifications/tournament-follow'
import { STOPPED_FOLLOWS_CACHE, unfollowedFromNotification } from '@/lib/tournament-notifications'
import { STOPPED_ROUNDS_CACHE, UNFOLLOW_RETRY_DELAYS_MS } from '@/lib/round-notifications'
import { BADGE_AVISO, ICONO_AVISO } from '@/lib/constants'

/** Ancho y alto de un PNG de /public leyendo su cabecera IHDR (falla si no existe o no es PNG). */
function pngSize(publicPath: string): { w: number; h: number } {
  const buf = readFileSync(path.resolve(process.cwd(), 'public', publicPath.replace(/^\//, '')))
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
}

type Listener = (event: unknown) => void

const DEVICE = { endpoint: 'https://fcm.googleapis.com/fcm/send/dev1', keys: { p256dh: 'P', auth: 'AUTHSECRET' } }
const NEXT_DEVICE = { endpoint: 'https://fcm.googleapis.com/fcm/send/dev1-rotado', keys: { p256dh: 'P2', auth: 'AUTHSECRET2' } }

const UA = {
  iphoneApp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
  ipadAndMacSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
}

// The pause of sw.js before reading what is shown after a result: skipped here, except under a test's fake timers.
const SETTLE_MS = 1000

function loadServiceWorker(userAgent = UA.androidChrome) {
  const listeners = new Map<string, Listener>()
  const showNotification = vi.fn(async () => {})
  const getNotifications = vi.fn(async (): Promise<Array<{ title: string; body: string; data: Record<string, unknown>; close: () => void }>> => [])
  const getSubscription = vi.fn(async () => ({ toJSON: () => DEVICE }))
  const subscribe = vi.fn(async () => ({ toJSON: () => NEXT_DEVICE }))
  const fetch = vi.fn(async () => ({ ok: true, status: 200 }))
  const postMessage = vi.fn()
  const self = {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => [{ postMessage, url: 'https://golfersplus.vercel.app/en-vivo', focus: vi.fn(), navigate: vi.fn() }]), openWindow: vi.fn() },
    registration: { showNotification, getNotifications, pushManager: { getSubscription, subscribe } },
    location: { origin: 'https://golfersplus.vercel.app' },
    navigator: { userAgent },
  }
  // One store per cache name: key → body. Pending "Dejar de seguir" keeps the tap time; the stopped ones, the message.
  const stores = new Map<string, Map<string, string>>()
  const storeOf = (name: string) => stores.get(name) ?? stores.set(name, new Map()).get(name)!
  const urlOf = (key: string | { url: string }) => (typeof key === 'string' ? key : key.url)
  const cacheOf = (store: Map<string, string>) => ({
    put: async (key: string, res: Response) => { store.set(key, await res.text()) },
    match: async (key: string | { url: string }) => {
      const kept = store.get(urlOf(key))
      return kept === undefined ? undefined : { text: async () => kept }
    },
    delete: async (key: string) => store.delete(key),
    keys: async () => [...store.keys()].map((url) => ({ url })),
  })
  const pending = storeOf('golfers-dejar-de-seguir-v1')
  const stopped = storeOf(STOPPED_FOLLOWS_CACHE)
  const stoppedRounds = storeOf(STOPPED_ROUNDS_CACHE)
  const caches = { keys: async () => [], delete: vi.fn(async () => true), open: vi.fn(async (name: string) => cacheOf(storeOf(name))) }
  const source = readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
  // sw.js carga el módulo de sin señal con importScripts: se evalúa en el mismo sandbox.
  const sandbox: Record<string, unknown> = {
    self, caches, Date, Promise, JSON, Set, URL, Response, fetch,
    // Looked up on each call, so a test's fake timers apply.
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms === SETTLE_MS && !vi.isFakeTimers() ? 0 : ms),
    clearTimeout: (...a: Parameters<typeof clearTimeout>) => clearTimeout(...a),
  }
  // Sin la query (`?h=<huella>`): la lleva para que el navegador actualice el SW, no es parte del nombre del archivo.
  sandbox.importScripts = (ruta: string) =>
    vm.runInContext(readFileSync(path.resolve(process.cwd(), 'public', ruta.replace(/^\//, '').split('?')[0]), 'utf8'), sandbox)
  vm.runInNewContext(source, sandbox)
  return { listeners, showNotification, getNotifications, getSubscription, subscribe, fetch, postMessage, pending, stopped, stoppedRounds, caches }
}


function dispatch(listeners: Map<string, Listener>, type: string, event: Record<string, unknown>) {
  const waited: Promise<unknown>[] = []
  listeners.get(type)?.({ ...event, waitUntil: (p: Promise<unknown>) => waited.push(p) })
  return Promise.all(waited)
}

const notif = buildSpectatorNotification({
  courseName: 'Club de Golf Los Leones', codigo: '4YDC3G', totalHoles: 9, hoyosCerrados: 3,
  players: [{ nombre: 'Juan José Lamarca', vsPar: 4, holesCompleted: 3, totalHoles: 9 }],
})

// Payload tal como lo manda /api/push/round-update.
const serverPayload = {
  title: notif.title, body: notif.body, tag: notif.tag, type: 'spectator',
  rondaCodigo: '4YDC3G', finished: false, data: { url: notif.url, rondaCodigo: '4YDC3G' },
}
// Payload tal como lo manda showSpectatorNotification (cliente).
const clientPayload = {
  title: notif.title, body: notif.body, tag: notif.tag, url: notif.url,
  rondaCodigo: '4YDC3G', type: 'spectator', finished: false,
}
const finalNotif = buildSpectatorNotification({
  courseName: 'Los Leones', codigo: '4YDC3G', totalHoles: 9, hoyosCerrados: 9, finished: true,
  players: [{ nombre: 'Juan José Lamarca', vsPar: 4, holesCompleted: 9, totalHoles: 9 }],
})
const finalPayload = { ...serverPayload, title: finalNotif.title, finished: true, data: { url: finalNotif.url } }

let sw: ReturnType<typeof loadServiceWorker>
beforeEach(() => { sw = loadServiceWorker() })

const lastCall = () => sw.showNotification.mock.calls.at(-1) as unknown as [string, Record<string, unknown>]

describe('public/sw.js — la notificación del espectador se reemplaza por tag', () => {
  it('registra los handlers push / notificationclick / message', () => {
    expect([...sw.listeners.keys()]).toEqual(expect.arrayContaining(['push', 'notificationclick', 'message']))
  })

  it('push del servidor: mismo tag por ronda, silenciosa, sin renotify, con acciones', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    expect(sw.showNotification).toHaveBeenCalledTimes(1)
    const [title, options] = lastCall()
    expect(title).toBe('Club de Golf Los Leones · Thru 3')
    expect(options.tag).toBe(spectatorTag('4YDC3G'))
    expect(options.renotify).toBe(false)
    expect(options.silent).toBe(true)
    expect(options.requireInteraction).toBe(true)
    expect(options.actions).toEqual([
      { action: 'open', title: 'Ver ronda' },
      { action: 'unfollow', title: 'Dejar de seguir' },
    ])
    expect((options.data as Record<string, unknown>).url).toBe('/ronda-libre/4YDC3G')
    expect((options.data as Record<string, unknown>).rondaCodigo).toBe('4YDC3G')
  })

  it('mensaje local del cliente produce el MISMO tag y las mismas opciones que el push', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    await dispatch(sw.listeners, 'message', { data: { type: 'SHOW_NOTIFICATION', payload: clientPayload } })
    const [, fromPush] = sw.showNotification.mock.calls[0] as unknown as [string, Record<string, unknown>]
    const [, fromClient] = sw.showNotification.mock.calls[1] as unknown as [string, Record<string, unknown>]
    const strip = (o: Record<string, unknown>) => ({ ...o, data: { ...(o.data as Record<string, unknown>), timestamp: 0 } })
    expect(strip(fromClient)).toEqual(strip(fromPush))
  })

  it('ícono y badge por defecto: los PNG canónicos de constants.ts, que existen en /public', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    const [, options] = lastCall()
    expect(options.icon).toBe(ICONO_AVISO)
    expect(options.badge).toBe(BADGE_AVISO)
    expect(pngSize(String(options.icon))).toEqual({ w: 192, h: 192 })
    expect(pngSize(String(options.badge))).toEqual({ w: 96, h: 96 })
  })

  it('manifest: PNG 192 y 512 "any" + 512 "maskable" (Android no usa el SVG para el splash ni la WebAPK)', () => {
    const manifest = JSON.parse(readFileSync(path.resolve(process.cwd(), 'public', 'manifest.json'), 'utf8')) as {
      icons: { src: string; sizes: string; type: string; purpose: string }[]
    }
    const decl = manifest.icons.map((i) => `${i.sizes} ${i.type} ${i.purpose}`)
    expect(decl).toEqual(expect.arrayContaining(['192x192 image/png any', '512x512 image/png any', '512x512 image/png maskable']))
    expect(manifest.icons.some((i) => i.type === 'image/svg+xml')).toBe(false)
    for (const icon of manifest.icons) {
      const [w, h] = icon.sizes.split('x').map(Number)
      expect(pngSize(icon.src)).toEqual({ w, h })
    }
  })

  it('resultado final: acción "Ver resultado" y ya no exige interacción', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => finalPayload } })
    const [title, options] = lastCall()
    expect(title).toBe('Resultado final · Los Leones')
    expect(options.tag).toBe(spectatorTag('4YDC3G'))
    expect(options.requireInteraction).toBe(false)
    expect(options.actions).toEqual([{ action: 'open', title: 'Ver resultado' }])
  })

  it('un avance que llega DESPUÉS del resultado final no lo tapa (carrera con un push lento)', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => finalPayload } })
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    await dispatch(sw.listeners, 'message', { data: { type: 'SHOW_NOTIFICATION', payload: clientPayload } })
    expect(sw.showNotification).toHaveBeenCalledTimes(1)
    expect(lastCall()[0]).toBe('Resultado final · Los Leones')
    // Otra ronda (otro tag) no se ve afectada.
    await dispatch(sw.listeners, 'push', { data: { json: () => ({ ...serverPayload, tag: spectatorTag('OTRA'), rondaCodigo: 'OTRA' }) } })
    expect(sw.showNotification).toHaveBeenCalledTimes(2)
    // Al limpiar el tag (dejar de seguir / nueva ronda con el mismo código) se vuelve a aceptar.
    await dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag: notif.tag } } })
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    expect(sw.showNotification).toHaveBeenCalledTimes(3)
  })

  it('a clear sent while this tag is still being shown closes what gets shown', async () => {
    const close = vi.fn()
    const tray: Array<{ title: string; body: string; tag: string; data: Record<string, unknown>; close: () => void }> = []
    let finishShowing = () => {}
    sw.showNotification.mockImplementation(((title: string, options: { tag: string }) => new Promise<void>((resolve) => {
      finishShowing = () => { tray.push({ title, body: '', tag: options.tag, data: {}, close }); resolve() }
    })) as never)
    sw.getNotifications.mockImplementation(async () => [...tray])
    const shown = dispatch(sw.listeners, 'message', { data: { type: 'SHOW_NOTIFICATION', payload: clientPayload } })
    await vi.waitFor(() => expect(sw.showNotification).toHaveBeenCalled())
    const cleared = dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag: notif.tag } } })
    await new Promise(resolve => setTimeout(resolve, 0))
    finishShowing()
    await Promise.all([shown, cleared])
    expect(close).toHaveBeenCalled()
  })

  it('a show that comes after a clear of its tag stays in the tray', async () => {
    const tray: Array<{ title: string; body: string; data: Record<string, unknown>; close: () => void }> = []
    const closeNew = vi.fn()
    let finishReading = () => {}
    sw.getNotifications.mockImplementationOnce((() => new Promise((resolve) => { finishReading = () => resolve([...tray]) })) as never)
    sw.showNotification.mockImplementation((async (title: string) => { tray.push({ title, body: '', data: {}, close: closeNew }) }) as never)
    const cleared = dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag: notif.tag } } })
    const shown = dispatch(sw.listeners, 'message', { data: { type: 'SHOW_NOTIFICATION', payload: clientPayload } })
    await new Promise(resolve => setTimeout(resolve, 0))
    finishReading()
    await Promise.all([cleared, shown])
    expect(tray).toHaveLength(1)
    expect(closeNew).not.toHaveBeenCalled()
  })

  it('a final still waiting its turn when its tag is cleared does not hold back what comes after', async () => {
    let finishFirst = () => {}
    sw.showNotification.mockImplementationOnce((() => new Promise<void>((resolve) => { finishFirst = resolve })) as never)
    const first = dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    const final = dispatch(sw.listeners, 'push', { data: { json: () => finalPayload } })
    const cleared = dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag: notif.tag } } })
    await vi.waitFor(() => expect(sw.showNotification).toHaveBeenCalledTimes(1))
    finishFirst()
    await Promise.all([first, final, cleared])
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    expect(sw.showNotification).toHaveBeenCalledTimes(3)
    expect(lastCall()[0]).toBe(serverPayload.title)
  })

  it('a clear whose browser call never answers holds its tag 5 s from when it starts, not for good', async () => {
    vi.useFakeTimers()
    try {
      sw.getNotifications.mockImplementation((() => new Promise(() => {})) as never)
      const clear = () => void dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag: notif.tag } } })
      clear()
      clear()
      void dispatch(sw.listeners, 'message', { data: { type: 'SHOW_NOTIFICATION', payload: clientPayload } })
      await vi.advanceTimersByTimeAsync(9_999)
      expect(sw.showNotification).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(sw.showNotification).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a show whose read of the tray never answers is shown after 5 s', async () => {
    vi.useFakeTimers()
    try {
      sw = loadServiceWorker(UA.iphoneApp)
      sw.getNotifications.mockImplementation((() => new Promise(() => {})) as never)
      void dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
      await vi.advanceTimersByTimeAsync(5_000)
      expect(sw.showNotification).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a show the browser takes more than 5 s to display still goes before the next one of its tag', async () => {
    vi.useFakeTimers()
    try {
      const tray: string[] = []
      sw.showNotification.mockImplementation((async (title: string) => { tray.push(title) }) as never)
      sw.showNotification.mockImplementationOnce(((title: string) => new Promise<void>((resolve) => {
        setTimeout(() => { tray.push(title); resolve() }, 6_000)
      })) as never)
      void dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
      void dispatch(sw.listeners, 'push', { data: { json: () => finalPayload } })
      await vi.advanceTimersByTimeAsync(6_000)
      expect(tray).toEqual([serverPayload.title, finalPayload.title])
    } finally {
      vi.useRealTimers()
    }
  })

  it('un push sin JSON válido no rompe: muestra Golfers+', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => { throw new Error('bad') }, text: () => 'hola' } })
    const [title, options] = lastCall()
    expect(title).toBe('Golfers+')
    expect(options.body).toBe('hola')
  })
})

describe('public/sw.js — "Dejar de seguir" desde la notificación con la app cerrada (review C2)', () => {
  // A failed assertion would leave the clock fake for every test after it.
  afterEach(() => { vi.useRealTimers() })

  it('borra el watcher en el servidor con la prueba de posesión del dispositivo y avisa a las ventanas', async () => {
    const close = vi.fn()
    await dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close, data: { url: '/ronda-libre/4YDC3G', rondaCodigo: '4YDC3G' } },
    })
    expect(close).toHaveBeenCalled()
    expect(sw.getSubscription).toHaveBeenCalled()
    expect(sw.fetch).toHaveBeenCalledTimes(1)
    const [url, init] = sw.fetch.mock.calls[0] as unknown as [string, { method: string; body: string }]
    expect(url).toBe('/api/push/follow')
    expect(init.method).toBe('DELETE')
    expect(JSON.parse(init.body)).toEqual({
      codigo: '4YDC3G',
      subscription: { endpoint: DEVICE.endpoint, keys: { auth: DEVICE.keys.auth } },
    })
    // No manda la clave p256dh: sólo lo necesario para probar posesión.
    expect(init.body).not.toContain('p256dh')
    expect(sw.postMessage).toHaveBeenCalledWith({ type: 'UNFOLLOW_ROUND', rondaCodigo: '4YDC3G', ok: true })
  })

  it('a stop the server did not take at first is retried right away, and the windows hear it once it lands', async () => {
    vi.useFakeTimers()
    const refused = { ok: false, status: 503 } as never
    sw.fetch.mockResolvedValueOnce(refused).mockResolvedValueOnce(refused)
    const clicked = dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    await vi.runAllTimersAsync()
    await clicked
    vi.useRealTimers()
    expect(sw.fetch).toHaveBeenCalledTimes(3)
    expect(sw.postMessage).toHaveBeenCalledTimes(1)
    expect(sw.postMessage).toHaveBeenCalledWith({ type: 'UNFOLLOW_ROUND', rondaCodigo: '4YDC3G', ok: true })
  })

  it('a stop the server never takes tells the windows so, after three tries, and they keep it as followed', async () => {
    vi.useFakeTimers()
    sw.fetch.mockResolvedValue({ ok: false, status: 503 } as never)
    const clicked = dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    await vi.runAllTimersAsync()
    await clicked
    vi.useRealTimers()
    expect(sw.fetch).toHaveBeenCalledTimes(3)
    expect(sw.postMessage).toHaveBeenCalledWith({ type: 'UNFOLLOW_ROUND', rondaCodigo: '4YDC3G', ok: false })
    expect(sw.stoppedRounds.size).toBe(0)
    expect(sw.getNotifications).not.toHaveBeenCalled()
  })

  it('retries a round stop with the pauses the app uses', async () => {
    vi.useFakeTimers()
    sw.fetch.mockResolvedValue({ ok: false, status: 503 } as never)
    const clicked = dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    for (const [tries, delay] of UNFOLLOW_RETRY_DELAYS_MS.entries()) {
      if (delay > 0) {
        await vi.advanceTimersByTimeAsync(delay - 1)
        expect(sw.fetch).toHaveBeenCalledTimes(tries)
      }
      await vi.advanceTimersByTimeAsync(delay > 0 ? 1 : 0)
      expect(sw.fetch).toHaveBeenCalledTimes(tries + 1)
    }
    await vi.runAllTimersAsync()
    await clicked
    expect(sw.fetch).toHaveBeenCalledTimes(UNFOLLOW_RETRY_DELAYS_MS.length)
  })

  it('two stops of the same round are kept apart, so a page reading the first never takes the second', async () => {
    // The sandbox holds the real Date: its clock is set through Date.now.
    const now = vi.spyOn(Date, 'now')
    const unfollowAt = async (at: number) => {
      now.mockReturnValue(at)
      await dispatch(sw.listeners, 'notificationclick', {
        action: 'unfollow',
        notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
      })
    }
    try {
      await unfollowAt(1_000)
      await unfollowAt(2_000)
    } finally {
      now.mockRestore()
    }
    expect([...sw.stoppedRounds.values()].map((body) => JSON.parse(body).stoppedAt)).toEqual([1_000, 2_000])
  })

  it('a round the server stopped is kept with when, and leaves the tray, before the windows hear it', async () => {
    const close = vi.fn(), closeOther = vi.fn()
    sw.getNotifications.mockImplementation((async () => [
      { title: '', body: '', tag: spectatorTag('4YDC3G'), data: {}, close }, { title: '', body: '', tag: spectatorTag('OTRA'), data: {}, close: closeOther },
    ]) as never)
    sw.postMessage.mockImplementationOnce(() => {
      expect(sw.stoppedRounds.size).toBe(1)
      expect(close).toHaveBeenCalled()
    })
    const before = Date.now()
    await dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    expect(sw.postMessage).toHaveBeenCalledTimes(1)
    expect(closeOther).not.toHaveBeenCalled()
    const [kept] = [...sw.stoppedRounds.values()].map((body) => JSON.parse(body))
    expect(kept.rondaCodigo).toBe('4YDC3G')
    expect(kept.stoppedAt).toBeGreaterThanOrEqual(before)
    sw.caches.keys = async () => [STOPPED_ROUNDS_CACHE] as never
    await dispatch(sw.listeners, 'activate', {})
    expect(sw.caches.delete).not.toHaveBeenCalled()
  })

  it('pushsubscriptionchange: se re-suscribe con la misma VAPID key y rota en el servidor con la prueba de la vieja', async () => {
    const key = new Uint8Array([1, 2, 3])
    await dispatch(sw.listeners, 'pushsubscriptionchange', {
      oldSubscription: { toJSON: () => DEVICE, options: { applicationServerKey: key } },
    })
    expect(sw.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: key })
    const [url, init] = sw.fetch.mock.calls[0] as unknown as [string, { method: string; body: string }]
    expect(url).toBe('/api/push/resubscribe')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({
      old: { endpoint: DEVICE.endpoint, keys: { auth: DEVICE.keys.auth } },
      subscription: NEXT_DEVICE,
    })
  })

  it('pushsubscriptionchange sin suscripción vieja no hace nada', async () => {
    await dispatch(sw.listeners, 'pushsubscriptionchange', { oldSubscription: null })
    expect(sw.subscribe).not.toHaveBeenCalled()
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('sin suscripción en el dispositivo no llama al servidor (y no explota)', async () => {
    sw.getSubscription.mockResolvedValue(null as never)
    await dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('si el servidor falla, el click igual termina', async () => {
    vi.useFakeTimers()
    sw.fetch.mockRejectedValue(new Error('offline') as never)
    const clicked = dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    await vi.runAllTimersAsync()
    await expect(clicked).resolves.toBeDefined()
    vi.useRealTimers()
  })
})

// Payload as src/lib/push/tournament-update.ts sends it.
function followPayload(tag: string, version: number, finished = false, title = `Copa Leones · v${version}`) {
  return {
    title, body: 'Lamarca −2 · Thru 5', tag, type: 'tournament-follow', finished,
    data: { url: '/torneo/copa-leones/en-vivo', version, finished, follow: { slug: 'copa-leones' } },
  }
}
const pushFollow = (p: ReturnType<typeof followPayload>) => dispatch(sw.listeners, 'push', { data: { json: () => p } })
/** What the OS shows for a notification the service worker displayed. */
const shownAs = ([title, options]: [string, Record<string, unknown>], close: () => void = () => {}) => ({
  title, body: options.body as string, tag: options.tag as string, data: options.data as Record<string, unknown>, close,
})

describe('public/sw.js — iOS does not replace by tag: what is shown is closed first', () => {
  beforeEach(() => { sw = loadServiceWorker(UA.iphoneApp) })

  /** A tray like the one of iOS: every notification is added, and only close() takes one out. */
  function trayOfIos() {
    const tray: Array<ReturnType<typeof shownAs>> = []
    sw.showNotification.mockImplementation((async (title: string, options: Record<string, unknown>) => {
      const entry = shownAs([title, options], () => { tray.splice(tray.indexOf(entry), 1) })
      tray.push(entry)
    }) as never)
    sw.getNotifications.mockImplementation((async (filter?: { tag: string }) => tray.filter((n) => !filter || n.tag === filter.tag)) as never)
    return tray
  }
  const titles = (tray: ReturnType<typeof trayOfIos>) => tray.map((n) => n.title)

  it('two groups closing a hole at once leave one notification, the newest, in any order', async () => {
    const tag = tournamentTag('copa-leones')
    for (const versions of [[100, 200], [200, 100]]) {
      sw = loadServiceWorker(UA.iphoneApp)
      const tray = trayOfIos()
      await Promise.all(versions.map((v) => pushFollow(followPayload(tag, v))))
      expect(titles(tray), versions.join()).toEqual(['Copa Leones · v200'])
    }
  })

  it('the final takes the place of the last board', async () => {
    const tray = trayOfIos()
    const tag = tournamentTag('copa-leones')
    await pushFollow(followPayload(tag, 1800))
    await pushFollow(followPayload(tag, 1802, true, 'Resultado final · Copa Leones'))
    expect(titles(tray)).toEqual(['Resultado final · Copa Leones'])
  })

  it('a followed round (no version) leaves one notification, and another round keeps its own', async () => {
    const tray = trayOfIos()
    const push = (payload: Record<string, unknown>) => dispatch(sw.listeners, 'push', { data: { json: () => payload } })
    await push({ ...serverPayload, tag: spectatorTag('OTRA'), title: 'Otra ronda' })
    await push(serverPayload)
    await push(serverPayload)
    expect(titles(tray)).toEqual(['Otra ronda', serverPayload.title])
  })

  it('only WebKit closes what is shown; the others replace it in place', async () => {
    const closes = async (userAgent: string) => {
      sw = loadServiceWorker(userAgent)
      const close = vi.fn()
      const tag = tournamentTag('copa-leones')
      await pushFollow(followPayload(tag, 100))
      sw.getNotifications.mockResolvedValue([shownAs(lastCall(), close)])
      await pushFollow(followPayload(tag, 200))
      await pushFollow(followPayload(tag, 300, true))
      expect(sw.showNotification, userAgent).toHaveBeenCalledTimes(3)
      return close.mock.calls.length > 0
    }
    for (const ua of [UA.iphoneApp, UA.iphoneChrome, UA.ipadAndMacSafari]) expect(await closes(ua), ua).toBe(true)
    for (const ua of [UA.androidChrome, UA.firefox]) expect(await closes(ua), ua).toBe(false)
  })

  it('one that fails to show does not hold back the next one of its tag', async () => {
    const tray = trayOfIos()
    const tag = tournamentTag('copa-leones')
    await pushFollow(followPayload(tag, 100))
    sw.showNotification.mockRejectedValueOnce(new Error('denied') as never)
    await expect(pushFollow(followPayload(tag, 200))).rejects.toThrow('denied')
    await pushFollow(followPayload(tag, 300))
    expect(titles(tray)).toEqual(['Copa Leones · v300'])
  })
})

/** The tray of each system: iOS adds every notification, the others replace the one with the same tag. */
function trayOf(ua: string, tray: Array<ReturnType<typeof shownAs>> = []) {
  sw = loadServiceWorker(ua)
  const drop = (entry: (typeof tray)[number]) => { if (tray.includes(entry)) tray.splice(tray.indexOf(entry), 1) }
  sw.showNotification.mockImplementation((async (title: string, options: Record<string, unknown>) => {
    if (ua === UA.androidChrome) tray.filter((n) => n.tag === options.tag).forEach(drop)
    const entry = shownAs([title, options], () => drop(entry))
    tray.push(entry)
  }) as never)
  sw.getNotifications.mockImplementation((async (filter?: { tag: string }) => tray.filter((n) => !filter || n.tag === filter.tag)) as never)
  return () => tray.map((n) => n.title)
}

describe('public/sw.js — a cup: one notification per match, the same on every device', () => {
  const ROOT = tournamentTag('copa-leones')
  const M1 = tournamentPartTag('copa-leones', 'g1')
  const M2 = tournamentPartTag('copa-leones', 'g2')
  const OTHER_CUP = tournamentPartTag('copa-leones-2', 'g9')

  const clear = (tag: string) => dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag } } })
  const withResults = (payload: ReturnType<typeof followPayload>, results: string[]) => ({ ...payload, results })

  for (const [device, ua] of [['iPhone', UA.iphoneApp], ['Android', UA.androidChrome]] as const) {
    it(`${device}: two matches closing a hole at once keep one each, and each result stays`, async () => {
      const titles = trayOf(ua)
      await Promise.all([pushFollow(followPayload(M1, 100, false, 'Match 1 · Thru 1')), pushFollow(followPayload(M2, 200, false, 'Match 2 · Thru 1'))])
      await pushFollow(followPayload(M1, 300, false, 'Match 1 · Thru 2'))
      expect(titles().sort()).toEqual(['Match 1 · Thru 2', 'Match 2 · Thru 1'])
      await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross'))
      await pushFollow(followPayload(M1, 300, false, 'Match 1 · Thru 2'))
      await pushFollow(followPayload(M2, 500, true, 'Soto y Díaz, empate'))
      expect(titles()).toEqual(['Pérez le ganó 3&2 a Ross', 'Soto y Díaz, empate'])
    })

    it(`${device}: the final of the cup leaves the results and takes out what was left in play, even if it arrives late`, async () => {
      const titles = trayOf(ua)
      await pushFollow(followPayload(OTHER_CUP, 100, false, 'Otra copa'))
      await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross'))
      await pushFollow(followPayload(M2, 500, false, 'Match 2 · Thru 8'))
      await pushFollow(followPayload(ROOT, 502, true, 'Junior gana la copa 2 a 1'))
      await pushFollow(followPayload(M2, 500, false, 'Match 2 · Thru 8'))
      expect(titles()).toEqual(['Otra copa', 'Pérez le ganó 3&2 a Ross', 'Junior gana la copa 2 a 1'])
    })

    it(`${device}: a match in play that arrives after the final, with the service worker restarted, leaves the final`, async () => {
      const tray: Array<ReturnType<typeof shownAs>> = []
      trayOf(ua, tray)
      await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross'))
      await pushFollow(followPayload(ROOT, 502, true, 'Junior gana la copa 2 a 1'))
      const titles = trayOf(ua, tray)
      await pushFollow(followPayload(M2, 500, false, 'Match 2 · Thru 8'))
      expect(titles()).toEqual(['Pérez le ganó 3&2 a Ross', 'Junior gana la copa 2 a 1'])
      expect(tray.at(-1)).toMatchObject({ tag: ROOT, data: { finished: true, version: 502 } })
      // Of a match that already ended, its own result is shown again, even if the browser lists the final first.
      const restarted = trayOf(ua, tray)
      const read = sw.getNotifications.getMockImplementation() as unknown as (filter?: { tag: string }) => Promise<typeof tray>
      sw.getNotifications.mockImplementation((async (filter?: { tag: string }) => {
        const shown = await read(filter)
        return [...shown.filter((n) => n.tag === ROOT), ...shown.filter((n) => n.tag !== ROOT)]
      }) as never)
      await pushFollow(followPayload(M1, 300, false, 'Match 1 · Thru 15'))
      expect(restarted().sort()).toEqual(['Junior gana la copa 2 a 1', 'Pérez le ganó 3&2 a Ross'])
    })

    it(`${device}: a tournament reopened after its final: the match that moves on takes that final out`, async () => {
      for (const last of [followPayload(M2, 600, false, 'Match 2 · Thru 9'), followPayload(M2, 600, true, 'Soto y Díaz, empate')]) {
        const titles = trayOf(ua)
        await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross'))
        await pushFollow(followPayload(ROOT, 502, true, 'Junior gana la copa 2 a 1'))
        await pushFollow(last)
        expect(titles()).toEqual(['Pérez le ganó 3&2 a Ross', last.title])
      }
    })

    it(`${device}: a result that arrives after the final of the cup leaves the final`, async () => {
      const titles = trayOf(ua)
      await pushFollow(followPayload(ROOT, 502, true, 'Junior gana la copa 2 a 1'))
      await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross'))
      expect(titles()).toEqual(['Junior gana la copa 2 a 1', 'Pérez le ganó 3&2 a Ross'])
    })

    it(`${device}: the final takes out the result of a match corrected after it was sent`, async () => {
      const titles = trayOf(ua)
      await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 1 UP a Ross'))
      await pushFollow(followPayload(M2, 500, true, 'Soto y Díaz, empate'))
      await pushFollow(withResults(followPayload(ROOT, 502, true, 'Junior 1 – Senior 1'), ['Pérez y Ross, empate', 'Soto y Díaz, empate']))
      expect(titles()).toEqual(['Soto y Díaz, empate', 'Junior 1 – Senior 1'])
    })

    it(`${device}: a tournament reopened only to correct a score: the corrected result takes the old final out`, async () => {
      const tray: Array<ReturnType<typeof shownAs>> = []
      trayOf(ua, tray)
      await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 1 UP a Ross'))
      await pushFollow(withResults(followPayload(ROOT, 500, true, 'Junior gana la copa 2 a 1'), ['Pérez le ganó 1 UP a Ross']))
      const titles = trayOf(ua, tray)
      await pushFollow(followPayload(M1, 600, true, 'Pérez y Ross, empate'))
      expect(titles()).toEqual(['Pérez y Ross, empate'])
      await pushFollow(withResults(followPayload(ROOT, 700, true, 'Junior 1 – Senior 1'), ['Pérez y Ross, empate']))
      expect(titles()).toEqual(['Pérez y Ross, empate', 'Junior 1 – Senior 1'])
    })

    it(`${device}: the old result of a match that arrives after the corrected one leaves the corrected one`, async () => {
      for (const restarted of [false, true]) {
        const tray: Array<ReturnType<typeof shownAs>> = []
        let titles = trayOf(ua, tray)
        await pushFollow(followPayload(M1, 500, true, 'Pérez y Ross, empate'))
        if (restarted) titles = trayOf(ua, tray)
        await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 1 UP a Ross'))
        expect(titles()).toEqual(['Pérez y Ross, empate'])
      }
    })

    it(`${device}: the old result of a match that arrives after the final that corrected it leaves the final`, async () => {
      const tray: Array<ReturnType<typeof shownAs>> = []
      trayOf(ua, tray)
      await pushFollow(withResults(followPayload(ROOT, 500, true, 'Junior 1 – Senior 1'), ['Pérez y Ross, empate']))
      // Twice: the final shown again keeps the results that stand.
      for (let i = 0; i < 2; i++) {
        const titles = trayOf(ua, tray)
        await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 1 UP a Ross'))
        expect(titles()).toEqual(['Junior 1 – Senior 1'])
      }
      const titles = trayOf(ua, tray)
      await pushFollow(followPayload(M1, 450, true, 'Pérez y Ross, empate'))
      expect(titles()).toEqual(['Junior 1 – Senior 1', 'Pérez y Ross, empate'])
    })

    it(`${device}: the old final of a followed player that arrives after the corrected one leaves the corrected one`, async () => {
      const titles = trayOf(ua)
      await pushFollow(followPayload(playerTag('p1'), 700, true, 'Pedro González, 2.º'))
      await pushFollow(followPayload(playerTag('p1'), 500, true, 'Pedro González, 1.º'))
      expect(titles()).toEqual(['Pedro González, 2.º'])
    })

    it(`${device}: an old final that arrives after the reopened cup moved on leaves what came after it`, async () => {
      for (const last of [followPayload(M1, 600, true, 'Pérez y Ross, empate'), followPayload(M1, 600, false, 'Match 1 · Thru 9')]) {
        const titles = trayOf(ua)
        await pushFollow(followPayload(M2, 400, true, 'Soto y Díaz, empate'))
        await pushFollow(followPayload(tournamentPartTag('copa-leones', 'g3'), 550, true, 'Vial le ganó 2&1 a Mena'))
        await pushFollow(last)
        await pushFollow(withResults(followPayload(ROOT, 500, true, 'Junior gana la copa 2 a 1'), ['Soto y Díaz, empate', 'Pérez le ganó 1 UP a Ross']))
        expect(titles().sort()).toEqual([last.title, 'Soto y Díaz, empate', 'Vial le ganó 2&1 a Mena'].sort())
        expect(lastCall()[0]).toBe(last.title)
      }
    })

    it(`${device}: a score corrected and put back: the result that stands stays next to the final`, async () => {
      const titles = trayOf(ua)
      await pushFollow(followPayload(M1, 300, true, 'Pérez le ganó 1 UP a Ross'))
      await pushFollow(withResults(followPayload(ROOT, 500, true, 'Junior gana la copa 2 a 1'), ['Pérez le ganó 1 UP a Ross']))
      await pushFollow(followPayload(M1, 400, true, 'Pérez y Ross, empate'))
      expect(titles().sort()).toEqual(['Junior gana la copa 2 a 1', 'Pérez le ganó 1 UP a Ross'])
    })

    it(`${device}: stopping the follow, from the app or from a match, clears every match of that tournament only`, async () => {
      for (const stop of [
        () => clear(ROOT),
        () => dispatch(sw.listeners, 'notificationclick', { action: 'unfollow', notification: { close: vi.fn(), tag: M2, data: { follow: { slug: 'copa-leones' } } } }),
      ]) {
        const titles = trayOf(ua)
        await pushFollow(followPayload(OTHER_CUP, 100, false, 'Otra copa'))
        await pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross'))
        await Promise.all([pushFollow(followPayload(M2, 500, false, 'Match 2 · Thru 8')), stop()])
        expect(titles()).toEqual(['Otra copa'])
        // Followed again: a match that had ended is shown as it comes.
        await pushFollow(followPayload(M1, 400, false, 'Match 1 · Thru 4'))
        expect(titles()).toEqual(['Otra copa', 'Match 1 · Thru 4'])
      }
    })
  }

  it('a match over offers only "Ver resultado"; in play it can be stopped', async () => {
    await pushFollow(followPayload(M1, 100))
    expect(lastCall()[1]).toMatchObject({ silent: true, requireInteraction: true, actions: [{ action: 'open' }, { action: 'unfollow' }] })
    await pushFollow(followPayload(M1, 200, true))
    expect(lastCall()[1]).toMatchObject({ requireInteraction: false, actions: [{ action: 'open', title: 'Ver resultado' }] })
  })

  // Measured in Chromium 2026-12: a result read 100 ms after it was shown is lost, whatever the filter; at 500 ms it stays.
  it('a result is not lost when another notification is read right after it', async () => {
    vi.useFakeTimers()
    try {
      const titles = trayOf(UA.androidChrome)
      const shownAt = new Map<string, number>()
      const read = sw.getNotifications.getMockImplementation() as unknown as (filter?: { tag: string }) => Promise<Array<{ title: string; data: { finished?: boolean }; close: () => void }>>
      const place = sw.showNotification.getMockImplementation() as unknown as (title: string, options: unknown) => Promise<void>
      sw.showNotification.mockImplementation((async (title: string, options: unknown) => { await place(title, options); shownAt.set(title, Date.now()) }) as never)
      sw.getNotifications.mockImplementation((async (filter?: { tag: string }) => {
        for (const n of await read()) if (n.data.finished && Date.now() - (shownAt.get(n.title) ?? 0) < 500) n.close()
        return read(filter)
      }) as never)
      const pushed = Promise.all([
        pushFollow(followPayload(M1, 400, true, 'Pérez le ganó 3&2 a Ross')),
        pushFollow(followPayload(M2, 500, false, 'Match 2 · Thru 8')),
        pushFollow(followPayload(playerTag('p1'), 500, true, 'Resultado final · Pedro González')),
        pushFollow(followPayload(ROOT, 600, true, 'Junior gana la copa 2 a 1')),
      ])
      await vi.runAllTimersAsync()
      await pushed
      expect(titles()).toEqual(['Pérez le ganó 3&2 a Ross', 'Resultado final · Pedro González', 'Junior gana la copa 2 a 1'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a notification the system never finishes showing does not hold the others for good', async () => {
    vi.useFakeTimers()
    try {
      sw.showNotification.mockImplementationOnce(() => new Promise(() => {}))
      void pushFollow(followPayload(M1, 100))
      const own = pushFollow(followPayload(playerTag('p1'), 100, false, 'Pedro González'))
      await vi.advanceTimersByTimeAsync(9_000)
      expect(sw.showNotification).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(2_000)
      await own
      expect(lastCall()[0]).toBe('Pedro González')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a browser that cannot read what is shown still shows the final', async () => {
    sw.getNotifications.mockRejectedValue(new Error('unsupported'))
    await expect(pushFollow(followPayload(ROOT, 502, true, 'Junior gana la copa 2 a 1'))).resolves.toBeDefined()
    expect(lastCall()[0]).toBe('Junior gana la copa 2 a 1')
  })
})

describe('public/sw.js — scramble and foursome: one notification per team, the same on every device', () => {
  const roundPayload = (tag: string, version: number, title: string, finished = false) =>
    ({ title, body: 'Pos 1 · -3 neto (19 gross)', tag, type: 'spectator', rondaCodigo: '4YDC3G', finished, data: { url: '/ronda-libre/4YDC3G', rondaCodigo: '4YDC3G', version } })

  for (const [followed, root, teamOf, other, payload] of [
    ['a round', spectatorTag('4YDC3G'), (id: string) => spectatorTeamTag('4YDC3G', id), spectatorTeamTag('4YDC3H', 'e9'), roundPayload],
    ['a tournament', tournamentTag('copa-leones'), (id: string) => tournamentPartTag('copa-leones', id), tournamentPartTag('copa-leones-2', 'e9'),
      (tag: string, version: number, title: string, finished = false) => followPayload(tag, version, finished, title)],
  ] as const) {
    const push = (p: object) => dispatch(sw.listeners, 'push', { data: { json: () => p } })

    for (const [device, ua] of [['iPhone', UA.iphoneApp], ['Android', UA.androidChrome]] as const) {
      it(`${followed}, ${device}: each team replaces its own, and an older hole of it does not come back`, async () => {
        const titles = trayOf(ua)
        await push(payload(teamOf('e1'), 100, 'Los Tigres · Thru 4'))
        await push(payload(teamOf('e2'), 200, 'Las Águilas · Thru 4'))
        await push(payload(teamOf('e1'), 300, 'Los Tigres · Thru 5'))
        await push(payload(teamOf('e1'), 100, 'Los Tigres · Thru 4'))
        expect(titles().sort()).toEqual(['Las Águilas · Thru 4', 'Los Tigres · Thru 5'])
      })

      it(`${followed}, ${device}: the final takes out every team, and a late hole does not cover it`, async () => {
        for (const restarted of [false, true]) {
          const tray: Array<ReturnType<typeof shownAs>> = []
          let titles = trayOf(ua, tray)
          await push(payload(other, 100, 'Otro equipo'))
          await push(payload(teamOf('e1'), 100, 'Los Tigres · Thru 18'))
          await push(payload(teamOf('e2'), 200, 'Las Águilas · Thru 17'))
          await push(payload(root, 400, 'Resultado final', true))
          if (restarted) titles = trayOf(ua, tray)
          await push(payload(teamOf('e2'), 300, 'Las Águilas · Thru 18'))
          expect(titles()).toEqual(['Otro equipo', 'Resultado final'])
        }
      })
    }
  }

  it('"Dejar de seguir" on a team, or the app clearing the round, takes out every team of that round only', async () => {
    const round = spectatorTag('4YDC3G')
    for (const stop of [
      () => dispatch(sw.listeners, 'message', { data: { type: 'CLEAR_NOTIFICATION', payload: { tag: round } } }),
      () => dispatch(sw.listeners, 'notificationclick', { action: 'unfollow', notification: { close: vi.fn(), tag: spectatorTeamTag('4YDC3G', 'e2'), data: { rondaCodigo: '4YDC3G' } } }),
    ]) {
      const titles = trayOf(UA.iphoneApp)
      for (const [tag, title] of [[spectatorTeamTag('4YDC3H', 'e9'), 'Otra ronda'], [spectatorTeamTag('4YDC3G', 'e1'), 'Los Tigres'], [spectatorTeamTag('4YDC3G', 'e2'), 'Las Águilas']]) {
        await dispatch(sw.listeners, 'push', { data: { json: () => roundPayload(tag, 100, title) } })
      }
      await stop()
      expect(titles()).toEqual(['Otra ronda'])
    }
  })
})

describe('public/sw.js — a followed tournament, player or team', () => {
  it('the three tags are silent and persistent, and carry the version and what is followed', async () => {
    for (const tag of [tournamentTag('copa-leones'), playerTag('p1'), teamTag('g1')]) {
      await pushFollow(followPayload(tag, 301))
      const [, options] = lastCall()
      expect(options).toMatchObject({ tag, silent: true, renotify: false, requireInteraction: true })
      expect(options.data).toMatchObject({ url: '/torneo/copa-leones/en-vivo', version: 301, follow: { slug: 'copa-leones' } })
    }
  })

  it('an older board does not replace the shown one: the current one is shown again', async () => {
    const tag = tournamentTag('copa-leones')
    await pushFollow(followPayload(tag, 500))
    sw.getNotifications.mockResolvedValue([shownAs(lastCall())])
    await pushFollow(followPayload(tag, 300))
    expect(sw.getNotifications).toHaveBeenCalledWith({ tag })
    expect(sw.showNotification).toHaveBeenCalledTimes(2)
    expect(lastCall()[0]).toBe('Copa Leones · v500')
    expect(lastCall()[1].data).toMatchObject({ version: 500 })
  })

  it('a newer board replaces it', async () => {
    const tag = playerTag('p1')
    await pushFollow(followPayload(tag, 300))
    sw.getNotifications.mockResolvedValue([shownAs(lastCall())])
    await pushFollow(followPayload(tag, 400))
    expect(lastCall()[0]).toBe('Copa Leones · v400')
  })

  it('a late board does not cover the final, with the service worker alive or restarted', async () => {
    const tag = tournamentTag('copa-leones')
    await pushFollow(followPayload(tag, 1810, true, 'Resultado final · Copa Leones'))
    await pushFollow(followPayload(tag, 1810))
    expect(sw.showNotification).toHaveBeenCalledTimes(1)

    const final = shownAs(lastCall())
    sw = loadServiceWorker()
    sw.getNotifications.mockResolvedValue([final])
    await pushFollow(followPayload(tag, 1810))
    expect(lastCall()[0]).toBe('Resultado final · Copa Leones')
  })

  it('a tournament reopened after its final that moves on is shown again', async () => {
    const tag = teamTag('g1')
    await pushFollow(followPayload(tag, 1205, true, 'Resultado final · Copa Leones'))
    sw.getNotifications.mockResolvedValue([shownAs(lastCall())])
    await pushFollow(followPayload(tag, 1305))
    expect(sw.showNotification).toHaveBeenCalledTimes(2)
    expect(lastCall()[0]).toBe('Copa Leones · v1305')
  })

  it('two boards in flight: the older one never ends on top of the newer', async () => {
    const shown: ReturnType<typeof shownAs>[] = []
    sw.getNotifications.mockImplementation(async () => [...shown])
    const show = async (title: string, options: Record<string, unknown>) => { shown.splice(0, shown.length, shownAs([title, options])) }
    sw.showNotification.mockImplementation(show as () => Promise<void>)
    const tag = tournamentTag('copa-leones')
    await Promise.all([pushFollow(followPayload(tag, 500)), pushFollow(followPayload(tag, 300))])
    expect(lastCall()[0]).toBe('Copa Leones · v500')
  })

  it('without getNotifications (it throws) the board is shown', async () => {
    sw.getNotifications.mockImplementation(() => { throw new Error('not a function') })
    await pushFollow(followPayload(tournamentTag('copa-leones'), 100))
    expect(lastCall()[0]).toBe('Copa Leones · v100')
  })

  it('without the shown notifications (an error) the board is shown', async () => {
    sw.getNotifications.mockRejectedValue(new Error('unsupported'))
    await pushFollow(followPayload(tournamentTag('copa-leones'), 100))
    expect(lastCall()[0]).toBe('Copa Leones · v100')
  })
})

describe('public/sw.js — "Dejar de seguir" a followed tournament, player or team', () => {
  const follows = [
    { tag: tournamentTag('copa-leones'), follow: { slug: 'copa-leones' } },
    { tag: playerTag('p1'), follow: { slug: 'copa-leones', playerId: 'p1' } },
    { tag: teamTag('g1'), follow: { slug: 'copa-leones', groupId: 'g1' } },
  ]

  it('in progress the three tags offer "Ver en vivo" and "Dejar de seguir"; the final only "Ver resultado"', async () => {
    for (const { tag } of follows) {
      await pushFollow(followPayload(tag, 301))
      expect(lastCall()[1].actions).toEqual([
        { action: 'open', title: 'Ver en vivo' },
        { action: 'unfollow', title: 'Dejar de seguir' },
      ])
      await pushFollow(followPayload(tag, 302, true))
      expect(lastCall()[1].actions).toEqual([{ action: 'open', title: 'Ver resultado' }])
    }
  })

  it('removes the follow on the server with the device proof and tells the open windows, for each of the three', async () => {
    for (const { follow } of follows) {
      sw.fetch.mockClear()
      sw.postMessage.mockClear()
      const close = vi.fn()
      await dispatch(sw.listeners, 'notificationclick', {
        action: 'unfollow',
        notification: { close, tag: followTag(follow), data: { url: '/torneo/copa-leones/en-vivo', rondaCodigo: null, follow } },
      })
      expect(close).toHaveBeenCalled()
      expect(sw.fetch).toHaveBeenCalledTimes(1)
      const [url, init] = sw.fetch.mock.calls[0] as unknown as [string, { method: string; body: string }]
      expect(url).toBe('/api/push/follow-tournament')
      expect(init.method).toBe('DELETE')
      expect(JSON.parse(init.body)).toEqual({
        ...follow, tappedMsAgo: expect.any(Number), subscription: { endpoint: DEVICE.endpoint, keys: { auth: DEVICE.keys.auth } },
      })
      expect(init.body).not.toContain('p256dh')
      expect(sw.postMessage).toHaveBeenCalledWith({ type: 'UNFOLLOW_TOURNAMENT', follow })
    }
  })

  it('opening the notification from its action goes to the live page, without unfollowing', async () => {
    await dispatch(sw.listeners, 'notificationclick', {
      action: 'open',
      notification: { close: vi.fn(), data: { url: '/torneo/copa-leones/en-vivo', follow: follows[0].follow } },
    })
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('without a subscription on the device it does not call the server, and a failed server still ends the click', async () => {
    sw.getSubscription.mockResolvedValueOnce(null as never)
    const click = () => dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), tag: follows[1].tag, data: { follow: follows[1].follow } },
    })
    await click()
    expect(sw.fetch).not.toHaveBeenCalled()
    sw.fetch.mockRejectedValue(new Error('offline') as never)
    await expect(click()).resolves.toBeDefined()
  })

  const unfollowClick = (follow: (typeof follows)[number]['follow'], sentAt?: unknown) => dispatch(sw.listeners, 'notificationclick', {
    action: 'unfollow', notification: { close: vi.fn(), tag: followTag(follow), data: sentAt === undefined ? { follow } : { follow, sentAt } },
  })
  const tournamentDeletes = () => sw.fetch.mock.calls
    .filter((c) => (c as unknown as [string])[0] === '/api/push/follow-tournament')
    .map((c) => JSON.parse((c as unknown as [string, { body: string }])[1].body))
  const PENDING_KEY_G1 = 'https://golfersplus.vercel.app/__dejar-de-seguir?slug=copa-leones&groupId=g1'
  const T0 = new Date('2026-12-11T15:00:00Z').getTime()

  it('an unfollow that never reached the server is retried on the next push, with when it was tapped and when its notification was sent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(T0)
      sw = loadServiceWorker()
      sw.fetch.mockRejectedValueOnce(new Error('offline') as never)
      await unfollowClick(follows[1].follow, T0 - 30_000)
      expect(tournamentDeletes()[0]).toMatchObject({ ...follows[1].follow, tappedMsAgo: 0, sentAt: T0 - 30_000 })
      expect(sw.pending.size).toBe(1)

      sw.fetch.mockClear()
      vi.setSystemTime(T0 + 90_000)
      await pushFollow(followPayload(tournamentTag('copa-leones'), 100))
      expect(tournamentDeletes()).toEqual([expect.objectContaining({ ...follows[1].follow, tappedMsAgo: 90_000, sentAt: T0 - 30_000 })])
      expect(sw.pending.size).toBe(0)

      sw.fetch.mockClear()
      await pushFollow(followPayload(tournamentTag('copa-leones'), 200))
      expect(sw.fetch).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('an older retry that ends late leaves the pending entry of a newer tap of the same follow', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(T0)
      sw = loadServiceWorker()
      sw.fetch.mockRejectedValueOnce(new Error('offline') as never)
      await unfollowClick(follows[2].follow)

      let release: (res: unknown) => void = () => {}
      sw.fetch.mockImplementationOnce(() => new Promise((resolve) => { release = resolve }) as never)
      const lateRetry = pushFollow(followPayload(tournamentTag('copa-leones'), 100))
      await vi.waitFor(() => expect(tournamentDeletes()).toHaveLength(2))

      vi.setSystemTime(T0 + 60_000)
      sw.fetch.mockRejectedValueOnce(new Error('offline') as never)
      await unfollowClick(follows[2].follow)
      release({ ok: true, status: 200 })
      await lateRetry
      expect([...sw.pending.values()]).toEqual([JSON.stringify({ tappedAt: T0 + 60_000 })])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a busy or failing server (429, 503) keeps the unfollow pending; an answer a retry would not change (404, 400) does not', async () => {
    for (const [status, stays] of [[429, true], [503, true], [404, false], [400, false]] as const) {
      sw = loadServiceWorker()
      sw.fetch.mockResolvedValueOnce({ ok: false, status } as never)
      await unfollowClick(follows[0].follow)
      expect(sw.pending.size, `status ${status}`).toBe(stays ? 1 : 0)
    }
  })

  it('a pending entry lives in a cache activate keeps, one per follow', async () => {
    for (const { follow } of follows) {
      sw.fetch.mockRejectedValueOnce(new Error('offline') as never)
      await unfollowClick(follow)
    }
    expect(sw.pending.size).toBe(3)
    expect(sw.pending.has(PENDING_KEY_G1)).toBe(true)
    expect(sw.caches.open).toHaveBeenCalledWith('golfers-dejar-de-seguir-v1')
    sw.caches.keys = async () => ['golfers-dejar-de-seguir-v1'] as never
    await dispatch(sw.listeners, 'activate', {})
    expect(sw.caches.delete).not.toHaveBeenCalled()
  })

  it('keeps what was stopped, before telling the open windows, so a board opened later also forgets it', async () => {
    for (const { follow } of follows) {
      sw.postMessage.mockImplementationOnce(() => { expect(sw.stopped.size).toBeGreaterThan(0) })
      await unfollowClick(follow)
    }
    expect(sw.caches.open).toHaveBeenCalledWith(STOPPED_FOLLOWS_CACHE)
    expect([...sw.stopped.values()].map((kept) => unfollowedFromNotification(JSON.parse(kept)))).toEqual(follows.map((f) => f.follow))
    sw.caches.keys = async () => [STOPPED_FOLLOWS_CACHE] as never
    await dispatch(sw.listeners, 'activate', {})
    expect(sw.caches.delete).not.toHaveBeenCalled()
  })

  it('a round unfollow keeps nothing for the board', async () => {
    await dispatch(sw.listeners, 'notificationclick', { action: 'unfollow', notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } } })
    expect(sw.stopped.size).toBe(0)
  })

  it('a pending entry the SW cannot read does not hold back the others', async () => {
    sw.pending.set('not a url', JSON.stringify({ tappedAt: T0 }))
    sw.pending.set(PENDING_KEY_G1, JSON.stringify({ tappedAt: T0 }))
    await pushFollow(followPayload(tournamentTag('copa-leones'), 100))
    expect(tournamentDeletes()).toEqual([expect.objectContaining(follows[2].follow)])
    expect(sw.pending.has(PENDING_KEY_G1)).toBe(false)
  })

  it('a pending entry with unreadable times goes without them, so the server removes the follow instead of refusing it', async () => {
    for (const kept of ['NaN', '', '{"tappedAt":"x","sentAt":5}', '{"tappedAt":-1}']) {
      sw = loadServiceWorker()
      sw.pending.set(PENDING_KEY_G1, kept)
      await pushFollow(followPayload(tournamentTag('copa-leones'), 100))
      expect(tournamentDeletes(), kept).toHaveLength(1)
      expect(tournamentDeletes()[0], kept).not.toHaveProperty('tappedMsAgo')
      expect(tournamentDeletes()[0], kept).not.toHaveProperty('sentAt')
      expect(sw.pending.size, kept).toBe(0)
    }
  })

  it('the send time travels from the push to the "Dejar de seguir" tapped on the notification it showed', async () => {
    const payload = followPayload(tournamentTag('copa-leones'), 100)
    await pushFollow({ ...payload, data: { ...payload.data, sentAt: T0 - 30_000 } } as typeof payload)
    const [, shown] = lastCall()
    sw.fetch.mockClear()
    await dispatch(sw.listeners, 'notificationclick', { action: 'unfollow', notification: { close: vi.fn(), tag: payload.tag, data: shown.data } })
    expect(tournamentDeletes()).toEqual([expect.objectContaining({ slug: 'copa-leones', sentAt: T0 - 30_000 })])
  })

  it('a notification without a usable send time is unfollowed by the tap time alone', async () => {
    for (const sentAt of [undefined, 'ayer', 1.5]) {
      sw = loadServiceWorker()
      await unfollowClick(follows[0].follow, sentAt)
      expect(tournamentDeletes()[0], String(sentAt)).toHaveProperty('tappedMsAgo')
      expect(tournamentDeletes()[0], String(sentAt)).not.toHaveProperty('sentAt')
    }
  })

  it('a round unfollow is never kept for a later retry: it retries at once', async () => {
    sw.fetch.mockRejectedValueOnce(new Error('offline') as never)
    await dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow', notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })
    expect(sw.pending.size).toBe(0)
  })
})

describe('public/sw.js — un aviso suelto con su propio botón (ej. «Ver tu regalo»)', () => {
  const regalo = { title: '¡Buena, Cris!', body: 'Te dejamos un regalo.', tag: 'regalo-cristobal', data: { url: '/regalo/cristobal' } }

  it('muestra el botón del payload, como acción de abrir', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => ({ ...regalo, actions: [{ action: 'unfollow', title: ' Ver tu regalo ' }] }) } })
    const [, options] = lastCall()
    expect(options.actions).toEqual([{ action: 'open', title: 'Ver tu regalo' }])
    expect((options.data as Record<string, unknown>).url).toBe('/regalo/cristobal')
  })

  it('descarta botones sin título y deja máximo 2', async () => {
    const actions = [{ title: '' }, null, { title: 'Uno' }, { title: 'Dos' }, { title: 'Tres' }]
    await dispatch(sw.listeners, 'push', { data: { json: () => ({ ...regalo, actions }) } })
    expect(lastCall()[1].actions).toEqual([{ action: 'open', title: 'Uno' }, { action: 'open', title: 'Dos' }])
  })

  it('sin botones en el payload, el aviso no trae ninguno', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => regalo } })
    expect(lastCall()[1].actions).toBeUndefined()
  })

  it('un aviso de espectador ignora botones del payload (mantiene los suyos)', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => ({ ...serverPayload, actions: [{ title: 'Otro' }] }) } })
    expect(lastCall()[1].actions).toEqual([{ action: 'open', title: 'Ver ronda' }, { action: 'unfollow', title: 'Dejar de seguir' }])
  })
})

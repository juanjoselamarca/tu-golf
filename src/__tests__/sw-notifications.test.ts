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
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { buildSpectatorNotification, spectatorTag } from '@/golf/notifications/spectator'
import { playerTag, teamTag, tournamentTag } from '@/golf/notifications/tournament-follow'

type Listener = (event: unknown) => void

const DEVICE = { endpoint: 'https://fcm.googleapis.com/fcm/send/dev1', keys: { p256dh: 'P', auth: 'AUTHSECRET' } }
const NEXT_DEVICE = { endpoint: 'https://fcm.googleapis.com/fcm/send/dev1-rotado', keys: { p256dh: 'P2', auth: 'AUTHSECRET2' } }

function loadServiceWorker() {
  const listeners = new Map<string, Listener>()
  const showNotification = vi.fn(async () => {})
  const getNotifications = vi.fn(async (): Promise<Array<{ title: string; body: string; data: Record<string, unknown> }>> => [])
  const getSubscription = vi.fn(async () => ({ toJSON: () => DEVICE }))
  const subscribe = vi.fn(async () => ({ toJSON: () => NEXT_DEVICE }))
  const fetch = vi.fn(async () => ({ ok: true }))
  const postMessage = vi.fn()
  const self = {
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => [{ postMessage, url: 'https://golfersplus.vercel.app/en-vivo', focus: vi.fn(), navigate: vi.fn() }]), openWindow: vi.fn() },
    registration: { showNotification, getNotifications, pushManager: { getSubscription, subscribe } },
    location: { origin: 'https://golfersplus.vercel.app' },
  }
  const caches = { keys: async () => [], delete: async () => true }
  const source = readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
  // sw.js carga el módulo de sin señal con importScripts: se evalúa en el mismo sandbox.
  const sandbox: Record<string, unknown> = { self, caches, Date, Promise, JSON, Set, URL, fetch }
  // Sin la query (`?h=<huella>`): la lleva para que el navegador actualice el SW, no es parte del nombre del archivo.
  sandbox.importScripts = (ruta: string) =>
    vm.runInContext(readFileSync(path.resolve(process.cwd(), 'public', ruta.replace(/^\//, '').split('?')[0]), 'utf8'), sandbox)
  vm.runInNewContext(source, sandbox)
  return { listeners, showNotification, getNotifications, getSubscription, subscribe, fetch, postMessage }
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

  it('el ícono por defecto existe en /public (no /icons/icon-192x192.png)', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => serverPayload } })
    const [, options] = lastCall()
    expect(options.icon).toBe('/icon-192.svg')
    expect(() => readFileSync(path.resolve(process.cwd(), 'public', String(options.icon).slice(1)))).not.toThrow()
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

  it('un push sin JSON válido no rompe: muestra Golfers+', async () => {
    await dispatch(sw.listeners, 'push', { data: { json: () => { throw new Error('bad') }, text: () => 'hola' } })
    const [title, options] = lastCall()
    expect(title).toBe('Golfers+')
    expect(options.body).toBe('hola')
  })
})

describe('public/sw.js — "Dejar de seguir" desde la notificación con la app cerrada (review C2)', () => {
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
    expect(sw.postMessage).toHaveBeenCalledWith({ type: 'UNFOLLOW_ROUND', rondaCodigo: '4YDC3G' })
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

  it('si el servidor falla, el click igual termina (la app lo reintenta al abrirse)', async () => {
    sw.fetch.mockRejectedValue(new Error('offline') as never)
    await expect(dispatch(sw.listeners, 'notificationclick', {
      action: 'unfollow',
      notification: { close: vi.fn(), data: { rondaCodigo: '4YDC3G' } },
    })).resolves.toBeDefined()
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
const shownAs = ([title, options]: [string, Record<string, unknown>]) => ({ title, body: options.body as string, data: options.data as Record<string, unknown> })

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

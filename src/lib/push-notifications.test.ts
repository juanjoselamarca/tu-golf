import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// VAPID key before the module is imported: it reads it once at load.
vi.hoisted(() => { vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'test-vapid-key') })

const captureError = vi.hoisted(() => vi.fn())
vi.mock('./error-tracking', () => ({ captureError }))

import {
  isIOS,
  getIOSVersion,
  isStandalonePWA,
  getPushSupportStatus,
  isPushSupported,
  releasePushOnSignOut,
  resumePushOnSignIn,
  settlePushResume,
  pushResumeFor,
  unsubscribePush,
  SIGN_OUT_PUSH_BUDGET_MS,
  syncPushOnOpen,
  setupPushNotifications,
  resetPushSyncBackoff,
  pushRenewalPending,
  settlePushRenewal,
  PUSH_RENEW_TRIES,
  PUSH_SYNC_EVERY_MS,
  PUSH_SYNC_RETRY_MS,
} from './push-notifications'

// Helper: inyecta un user agent + matchMedia simulados en globals de jsdom.
function mockBrowser(opts: {
  userAgent: string
  standalone?: boolean
  standaloneNav?: boolean
  pushApiAvailable?: boolean
}) {
  Object.defineProperty(navigator, 'userAgent', {
    value: opts.userAgent,
    configurable: true,
  })

  // navigator.standalone (iOS Safari)
  Object.defineProperty(navigator, 'standalone', {
    value: opts.standaloneNav ?? false,
    configurable: true,
  })

  // matchMedia('(display-mode: standalone)')
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({
    matches: q.includes('standalone') && (opts.standalone ?? false),
    media: q,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))

  // Push APIs — por default presentes (sobrescribir si se pasa false)
  const pushAvailable = opts.pushApiAvailable ?? true
  if (pushAvailable) {
    if (!('PushManager' in window)) {
      ;(window as unknown as Record<string, unknown>).PushManager = class {}
    }
    if (!('Notification' in window)) {
      ;(window as unknown as Record<string, unknown>).Notification = class {}
    }
    if (!('serviceWorker' in navigator)) {
      Object.defineProperty(navigator, 'serviceWorker', {
        value: { ready: Promise.resolve({}) },
        configurable: true,
      })
    }
  }
}

beforeEach(() => {
  // Reset mocks antes de cada test
  vi.restoreAllMocks()
})

describe('isIOS — detección de plataforma', () => {
  it('detecta iPhone', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X) AppleWebKit/605.1.15' })
    expect(isIOS()).toBe(true)
  })

  it('detecta iPad', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_4) AppleWebKit/605.1.15' })
    expect(isIOS()).toBe(true)
  })

  it('NO detecta como iOS un Android', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36' })
    expect(isIOS()).toBe(false)
  })

  // Note: Mac desktop sin touch es difícil de testear en jsdom porque
  // 'ontouchend' in document puede devolver true vía prototype. La lógica
  // real en producción es safe porque el iPad-as-Mac requiere AMBOS: UA Mac
  // + ontouchend. En jsdom no podemos simular fácilmente. Skipping.
})

describe('getIOSVersion — parsing del user agent', () => {
  it('parsea iOS 16.4 correctamente', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X)' })
    expect(getIOSVersion()).toBe(16.4)
  })

  it('parsea iOS 15.2', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_2 like Mac OS X)' })
    expect(getIOSVersion()).toBe(15.2)
  })

  it('retorna null si no hay versión en UA', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 12)' })
    expect(getIOSVersion()).toBe(null)
  })
})

describe('getPushSupportStatus — gate completo (BUG #14 P2)', () => {
  it('Android Chrome: supported', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 12) Chrome/120' })
    expect(getPushSupportStatus()).toEqual({ supported: true })
  })

  it('iOS 15.x: bloquea con ios_too_old', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X)' })
    const status = getPushSupportStatus()
    expect(status.supported).toBe(false)
    if (!status.supported) {
      expect(status.reason).toBe('ios_too_old')
      expect(status.minIOSVersion).toBe(16.4)
    }
  })

  it('iOS 16.4 Safari sin PWA: bloquea con ios_not_pwa', () => {
    mockBrowser({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X) Safari/604.1',
      standalone: false,
      standaloneNav: false,
    })
    const status = getPushSupportStatus()
    expect(status.supported).toBe(false)
    if (!status.supported) expect(status.reason).toBe('ios_not_pwa')
  })

  describe('without the Web Push APIs, as Safari has them outside the installed app', () => {
    const removeApis = (names: string[]) => names.forEach((n) => delete (window as unknown as Record<string, unknown>)[n])

    it('an iPhone in Safari is asked to install the app', () => {
      mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1' })
      removeApis(['Notification'])
      expect(getPushSupportStatus()).toEqual({ supported: false, reason: 'ios_not_pwa' })
    })

    it('an iPhone on iOS 15 is told it is too old', () => {
      mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X)' })
      removeApis(['Notification', 'PushManager'])
      expect(getPushSupportStatus()).toEqual({ supported: false, reason: 'ios_too_old', minIOSVersion: 16.4 })
    })

    it('the installed app without them, and any other browser, have no Web Push', () => {
      mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)', standaloneNav: true })
      removeApis(['Notification'])
      expect(getPushSupportStatus()).toEqual({ supported: false, reason: 'no_browser_api' })
      mockBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 12) Chrome/120', pushApiAvailable: false })
      removeApis(['Notification', 'PushManager'])
      expect(getPushSupportStatus()).toEqual({ supported: false, reason: 'no_browser_api' })
    })
  })

  it('iOS 16.4+ con PWA instalado (display-mode): supported', () => {
    mockBrowser({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      standalone: true,
    })
    expect(getPushSupportStatus()).toEqual({ supported: true })
  })

  it('iOS 17 con navigator.standalone=true (add to home screen): supported', () => {
    mockBrowser({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
      standaloneNav: true,
    })
    expect(getPushSupportStatus()).toEqual({ supported: true })
  })
})

describe('isPushSupported — boolean shortcut', () => {
  it('delega a getPushSupportStatus().supported', () => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 12) Chrome/120' })
    expect(isPushSupported()).toBe(true)

    mockBrowser({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0)' })
    expect(isPushSupported()).toBe(false)
  })
})

describe('isStandalonePWA', () => {
  it('detecta display-mode: standalone', () => {
    mockBrowser({ userAgent: 'test', standalone: true })
    expect(isStandalonePWA()).toBe(true)
  })

  it('detecta navigator.standalone (iOS legacy)', () => {
    mockBrowser({ userAgent: 'test', standaloneNav: true })
    expect(isStandalonePWA()).toBe(true)
  })

  it('retorna false en browser normal', () => {
    mockBrowser({ userAgent: 'test', standalone: false, standaloneNav: false })
    expect(isStandalonePWA()).toBe(false)
  })
})

const followed = { rounds: [{ codigo: 'ABC123', courseName: 'Los Leones', followedAt: 1 }] }

describe('releasePushOnSignOut', () => {
  const endpoint = 'https://push.example/device-1'
  const fetchMock = vi.fn()
  const unsubscribe = vi.fn()

  function deviceWith(subscription: object | null) {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { getRegistration: () => Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(subscription) } }) },
      configurable: true,
    })
  }

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true })
    unsubscribe.mockReset().mockResolvedValue(true)
    captureError.mockClear()
    localStorage.clear()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('drops the device on the server while the session holds and in the browser', async () => {
    deviceWith({ endpoint, unsubscribe })
    await releasePushOnSignOut('user-a', followed)
    expect(fetchMock).toHaveBeenCalledWith('/api/push/subscribe', expect.objectContaining({
      method: 'DELETE',
      body: JSON.stringify({ endpoint }),
      keepalive: true,
    }))
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(captureError).not.toHaveBeenCalled()
  })

  it('without signal still drops the browser subscription, so the endpoint dies', async () => {
    deviceWith({ endpoint, unsubscribe })
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await releasePushOnSignOut('user-a', followed)
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(captureError).not.toHaveBeenCalled()
  })

  it('a browser that keeps the subscription is fine once the server dropped it', async () => {
    deviceWith({ endpoint, unsubscribe })
    unsubscribe.mockRejectedValue(new Error('AbortError'))
    await releasePushOnSignOut('user-a', followed)
    expect(captureError).not.toHaveBeenCalled()
  })

  it('reports a device that may keep getting the account, when the server refused and the browser too', async () => {
    deviceWith({ endpoint, unsubscribe })
    fetchMock.mockResolvedValue({ ok: false, status: 401 })
    const refusal = new Error('AbortError')
    unsubscribe.mockRejectedValue(refusal)
    await releasePushOnSignOut('user-a', followed)
    expect(captureError).toHaveBeenCalledWith(refusal, expect.objectContaining({
      context: 'push.sign-out',
      meta: { server: 'Error: push sign-out: server answered 401' },
    }))
  })

  it('does nothing on a device without a subscription or a service worker', async () => {
    deviceWith(null)
    await releasePushOnSignOut('user-a', followed)
    Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true })
    await releasePushOnSignOut('user-a', followed)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(localStorage.getItem('golfers-push-resume')).toBeNull()
  })

  it('never holds sign-out past the budget when the network hangs, and reports it', async () => {
    vi.useFakeTimers()
    deviceWith({ endpoint, unsubscribe })
    fetchMock.mockReturnValue(new Promise(() => {}))
    unsubscribe.mockReturnValue(new Promise(() => {}))
    let done = false
    const release = releasePushOnSignOut('user-a', followed).then(() => { done = true })
    await vi.advanceTimersByTimeAsync(SIGN_OUT_PUSH_BUDGET_MS - 1)
    expect(done).toBe(false)
    expect(captureError).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await release
    expect(done).toBe(true)
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'push.sign-out' }))
  })
})

describe('resumePushOnSignIn', () => {
  const subscription = {
    endpoint: 'https://push.example/device-1',
    toJSON: () => ({ endpoint: 'https://push.example/device-1', keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  }
  const fetchMock = vi.fn()
  const subscribe = vi.fn()
  const requestPermission = vi.fn()
  let current: object | null

  function chromeWith(permission: NotificationPermission) {
    mockBrowser({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' })
    const pushManager = { getSubscription: () => Promise.resolve(current), subscribe }
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { ready: Promise.resolve({ pushManager }), getRegistration: () => Promise.resolve({ pushManager }) },
      configurable: true,
    })
    vi.stubGlobal('Notification', { permission, requestPermission })
  }

  beforeEach(() => {
    current = subscription
    fetchMock.mockReset().mockResolvedValue({ ok: true })
    subscribe.mockReset().mockImplementation(() => { current = subscription; return Promise.resolve(subscription) })
    requestPermission.mockReset()
    captureError.mockClear()
    localStorage.clear()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function signOutAndBackIn(signOutUser: string, signInUser: string) {
    await releasePushOnSignOut(signOutUser, followed)
    current = null
    fetchMock.mockClear()
    return resumePushOnSignIn(signInUser)
  }

  it('the same account gets its push back on sign-in, without touching its preferences', async () => {
    chromeWith('granted')
    localStorage.setItem('golfers-notif-prefs', JSON.stringify({ enabled: true, player: false, spectator: true }))
    expect(await signOutAndBackIn('user-a', 'user-a')).toEqual(followed)
    expect(subscribe).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledWith('/api/push/subscribe', expect.objectContaining({ method: 'POST' }))
    expect(JSON.parse(localStorage.getItem('golfers-notif-prefs') ?? '{}')).toEqual({ enabled: true, player: false, spectator: true })
    settlePushResume('user-a')
    fetchMock.mockClear()
    expect(await resumePushOnSignIn('user-a')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('until it settles, what was followed here stays for that account; once settled, only what is left', async () => {
    chromeWith('granted')
    await signOutAndBackIn('user-a', 'user-a')
    expect(pushResumeFor('user-a')).toEqual(followed)
    const left = { rounds: [followed.rounds[0]] }
    settlePushResume('user-a', left)
    expect(pushResumeFor('user-a')).toEqual(left)
    expect(pushResumeFor('user-b')).toBeNull()
    expect(await resumePushOnSignIn('user-a')).toEqual(left)
  })

  it('what keeps failing is given up after three tries, so it is not asked for on every load', async () => {
    chromeWith('granted')
    await signOutAndBackIn('user-a', 'user-a')
    const left = { rounds: [followed.rounds[0]] }
    expect(settlePushResume('user-a', left)).toBe(true)
    expect(settlePushResume('user-a', left)).toBe(true)
    expect(settlePushResume('user-a', left)).toBe(false)
    expect(pushResumeFor('user-a')).toBeNull()
  })

  it('counts only the tries of the same account', () => {
    localStorage.setItem('golfers-push-resume', JSON.stringify({ userId: 'user-b', followed, tries: 2 }))
    expect(settlePushResume('user-a', followed)).toBe(true)
    expect(pushResumeFor('user-a')).toEqual(followed)
  })

  it('a marker it cannot write again is given up, not kept as it was', () => {
    localStorage.setItem('golfers-push-resume', JSON.stringify({ userId: 'user-a', followed }))
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    try {
      expect(settlePushResume('user-a', followed)).toBe(false)
    } finally {
      setItem.mockRestore()
    }
    expect(pushResumeFor('user-a')).toBeNull()
  })

  it('stopped by a sign-out while it subscribes, it registers nothing and keeps the marker', async () => {
    chromeWith('granted')
    await releasePushOnSignOut('user-a', followed)
    current = null
    fetchMock.mockClear()
    expect(await resumePushOnSignIn('user-a', () => true)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(pushResumeFor('user-a')).toEqual(followed)
  })

  it('a marker it cannot read is nothing to resume', async () => {
    chromeWith('granted')
    localStorage.setItem('golfers-push-resume', '{not json')
    expect(pushResumeFor('user-a')).toBeNull()
    expect(await resumePushOnSignIn('user-a')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('another account on the same device does not get push it never asked for', async () => {
    chromeWith('granted')
    expect(await signOutAndBackIn('user-a', 'user-b')).toBeNull()
    expect(subscribe).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tries again on the next sign-in when the server did not take it', async () => {
    chromeWith('granted')
    await releasePushOnSignOut('user-a', followed)
    current = null
    fetchMock.mockReset().mockResolvedValue({ ok: false, status: 503 })
    expect(await resumePushOnSignIn('user-a')).toBeNull()
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'push.resume' }))
    fetchMock.mockReset().mockResolvedValue({ ok: true })
    expect(await resumePushOnSignIn('user-a')).toEqual(followed)
    expect(fetchMock).toHaveBeenCalledWith('/api/push/subscribe', expect.objectContaining({ method: 'POST' }))
  })

  it('never asks for permission again', async () => {
    chromeWith('default')
    await signOutAndBackIn('user-a', 'user-a')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('push the user turned off stays off', async () => {
    chromeWith('granted')
    await releasePushOnSignOut('user-a', followed)
    await unsubscribePush()
    current = null
    fetchMock.mockClear()
    await resumePushOnSignIn('user-a')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('syncPushOnOpen — renovar el registro al abrir', () => {
  const T0 = 1_800_000_000_000
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
  const sub = (endpoint: string, auth = 'a') => ({
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  })
  const fetchMock = vi.fn()
  const subscribe = vi.fn()
  const requestPermission = vi.fn()
  let current: ReturnType<typeof sub> | null

  function device(permission: NotificationPermission, userAgent = ANDROID, standalone = false) {
    mockBrowser({ userAgent, standalone })
    const pushManager = { getSubscription: () => Promise.resolve(current), subscribe }
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { ready: Promise.resolve({ pushManager }), getRegistration: () => Promise.resolve({ pushManager }) },
      configurable: true,
    })
    vi.stubGlobal('Notification', { permission, requestPermission })
  }
  const respond = (byKey: Record<string, { ok?: boolean; status?: number; body?: object }>) =>
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      const r = byKey[`${init.method} ${url}`] ?? {}
      return Promise.resolve({ ok: r.ok ?? true, status: r.status ?? 200, json: () => Promise.resolve(r.body ?? {}) })
    })
  const calls = (method: string) => fetchMock.mock.calls.filter(([u, init]) => u === '/api/push/subscribe' && init.method === method)
  const posted = (i: number) => JSON.parse(calls('POST')[i][1].body).subscription.endpoint
  const enabledHere = () => localStorage.setItem('golfers-notif-prefs', JSON.stringify({ enabled: true }))

  beforeEach(() => {
    current = sub('https://fcm.example/vivo')
    fetchMock.mockReset()
    respond({ 'POST /api/push/subscribe': { body: { success: true, nuevo: false } } })
    subscribe.mockReset().mockImplementation(() => { current = sub('https://fcm.example/nuevo', 'b'); return Promise.resolve(current) })
    requestPermission.mockReset()
    captureError.mockClear()
    localStorage.clear()
    resetPushSyncBackoff()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('con el registro vivo lo confirma al servidor y no vuelve a hacerlo dentro del plazo', async () => {
    device('granted')
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('confirmado')
    expect(posted(0)).toBe('https://fcm.example/vivo')
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_EVERY_MS - 1 })).resolves.toBe('al-dia')
    expect(calls('POST')).toHaveLength(1)
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_EVERY_MS })).resolves.toBe('confirmado')
    expect(subscribe).not.toHaveBeenCalled()
    expect(captureError).not.toHaveBeenCalled()
  })

  /** Este dispositivo ya le confirmó su registro al servidor; después el servidor lo borró por muerto. */
  async function confirmadoYLuegoBorrado() {
    await syncPushOnOpen('u1', { now: T0 - PUSH_SYNC_EVERY_MS })
    fetchMock.mockClear()
    respond({ 'POST /api/push/subscribe': { body: { success: true, nuevo: true } } })
  }

  it('el registro que el servidor borró por muerto se cambia por uno nuevo y el muerto sale del servidor', async () => {
    device('granted')
    await confirmadoYLuegoBorrado()
    const muerto = current!
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('recuperado')
    expect(muerto.unsubscribe).toHaveBeenCalledOnce()
    expect(subscribe).toHaveBeenCalledOnce()
    expect(posted(1)).toBe('https://fcm.example/nuevo')
    expect(JSON.parse(calls('DELETE')[0][1].body)).toEqual({ endpoint: 'https://fcm.example/vivo' })
    expect(captureError).toHaveBeenCalledOnce()
    respond({ 'POST /api/push/subscribe': { body: { nuevo: false } } })
    await expect(syncPushOnOpen('u1', { now: T0 + 1 })).resolves.toBe('al-dia')
  })

  it('un registro recién creado que el servidor aún no tiene (su POST viene en camino) no se toca', async () => {
    device('granted')
    respond({ 'POST /api/push/subscribe': { body: { success: true, nuevo: true } } })
    const recien = current!
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('confirmado')
    expect(recien.unsubscribe).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('si el navegador no suelta el registro muerto no finge haberlo renovado', async () => {
    device('granted')
    await confirmadoYLuegoBorrado()
    subscribe.mockImplementation(() => Promise.resolve(current))
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('fallo')
    expect(calls('POST')).toHaveLength(1)
    expect(captureError).toHaveBeenCalledOnce()
    // No queda como al día: la próxima vez vuelve a intentarlo (pasada la espera).
    await expect(syncPushOnOpen('u1', { now: T0 + 1 })).resolves.toBe('espera')
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_RETRY_MS })).resolves.toBe('fallo')
  })

  it('sin registro en el navegador y con los avisos encendidos aquí, crea uno sin pedir permiso', async () => {
    device('granted')
    enabledHere()
    current = null
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('recuperado')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(posted(0)).toBe('https://fcm.example/nuevo')
    expect(captureError).toHaveBeenCalledOnce()
  })

  it('en iPhone no intenta suscribir sin un toque del usuario', async () => {
    device('granted', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1', true)
    enabledHere()
    current = null
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('apagado')
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('quien apagó los avisos en Perfil no vuelve a quedar suscrito', async () => {
    device('granted')
    localStorage.setItem('golfers-notif-prefs', JSON.stringify({ enabled: false }))
    current = null
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('apagado')
    expect(subscribe).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('otra cuenta que entra en el dispositivo no hereda los avisos de la que cerró sesión', async () => {
    device('granted')
    enabledHere()
    await releasePushOnSignOut('u1', {})
    current = null
    fetchMock.mockClear()
    await expect(syncPushOnOpen('u2', { now: T0 })).resolves.toBe('apagado')
    expect(subscribe).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('tampoco la hereda si la otra cuenta cerró sesión antes de existir esta revisión', async () => {
    device('granted')
    enabledHere()
    localStorage.setItem('golfers-push-resume', JSON.stringify({ userId: 'u1', followed: {} }))
    current = null
    await expect(syncPushOnOpen('u2', { now: T0 })).resolves.toBe('apagado')
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('volviendo a entrar, deja que lo haga resumePushOnSignIn: dos a la vez se pisan', async () => {
    device('granted')
    localStorage.setItem('golfers-push-resume', JSON.stringify({ userId: 'u1', followed: { rounds: [] } }))
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('espera')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('un cierre de sesión a mitad de camino no vuelve a suscribir el dispositivo', async () => {
    device('granted')
    await confirmadoYLuegoBorrado()
    const muerto = current!
    muerto.unsubscribe.mockImplementationOnce(async () => { current = null; await releasePushOnSignOut('u1', {}); return true })
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('detenido')
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('si el POST del registro nuevo falla, la próxima revisión lo guarda y sigue renovando', async () => {
    device('granted')
    await confirmadoYLuegoBorrado()
    respond({ 'POST /api/push/subscribe': { body: { nuevo: true } } })
    let posts = 0
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      const fail = init.method === 'POST' && ++posts === 2
      return Promise.resolve({ ok: !fail, status: fail ? 429 : 200, json: () => Promise.resolve({ nuevo: true }) })
    })
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('fallo')
    expect(pushRenewalPending('u1')).toBe(true)
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_RETRY_MS })).resolves.toBe('recuperado')
    expect(posted(2)).toBe('https://fcm.example/nuevo')
    expect(pushRenewalPending('u1')).toBe(true)
  })

  it('si tras soltar la muerta no pudo crear otra, la reintenta aunque solo siga torneos (interruptor apagado)', async () => {
    device('granted')
    await confirmadoYLuegoBorrado()
    subscribe.mockRejectedValueOnce(new Error('sin red'))
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('fallo')
    current = null
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_RETRY_MS })).resolves.toBe('recuperado')
  })

  it('apagar los avisos en Perfil corta una renovación pendiente', async () => {
    device('granted')
    await confirmadoYLuegoBorrado()
    subscribe.mockRejectedValueOnce(new Error('sin red'))
    await syncPushOnOpen('u1', { now: T0 })
    await unsubscribePush()
    current = null
    expect(pushRenewalPending('u1')).toBe(false)
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_RETRY_MS })).resolves.toBe('apagado')
  })

  it('volver a seguir se reintenta hasta lograrlo, espaciado y con tope', () => {
    localStorage.setItem('golfers-push-sync', JSON.stringify({ userId: 'u1', endpoint: 'e', at: 1, renovando: 0 }))
    let t = T0
    for (let i = 1; i < PUSH_RENEW_TRIES; i++) {
      settlePushRenewal('u1', false, t)
      expect(pushRenewalPending('u1', t + PUSH_SYNC_RETRY_MS - 1)).toBe(false)
      t += PUSH_SYNC_RETRY_MS
      expect(pushRenewalPending('u1', t)).toBe(true)
    }
    settlePushRenewal('u1', false, t)
    expect(pushRenewalPending('u1')).toBe(false)
    expect(captureError).toHaveBeenCalledOnce()
    expect(JSON.parse(localStorage.getItem('golfers-push-sync')!)).toEqual({ userId: 'u1', endpoint: 'e', at: 1 })
    localStorage.setItem('golfers-push-sync', JSON.stringify({ userId: 'u1', renovando: 1 }))
    settlePushRenewal('u1', true)
    expect(pushRenewalPending('u1')).toBe(false)
  })

  it('iPhone: tras soltar el muerto, encender en Perfil vuelve a seguir lo de este dispositivo', async () => {
    device('granted', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1', true)
    await confirmadoYLuegoBorrado()
    await syncPushOnOpen('u1', { now: T0 })
    current = null
    await setupPushNotifications()
    expect(posted(calls('POST').length - 1)).toBe('https://fcm.example/nuevo')
    // Encender ya lo guardó: el servidor lo tiene.
    respond({ 'POST /api/push/subscribe': { body: { nuevo: false } } })
    await expect(syncPushOnOpen('u1', { now: T0 + 1 })).resolves.toBe('confirmado')
    expect(pushRenewalPending('u1', T0 + 1)).toBe(true)
  })

  it('un registro de otra cuenta que no se soltó al cerrar sesión no pasa a esta', async () => {
    device('granted')
    localStorage.setItem('golfers-push-sync', JSON.stringify({ userId: 'u1' }))
    await expect(syncPushOnOpen('u2', { now: T0 })).resolves.toBe('apagado')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('en iPhone, un registro muerto se suelta: Perfil lo muestra apagado y el servidor no lo intenta más', async () => {
    device('granted', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1', true)
    await confirmadoYLuegoBorrado()
    const muerto = current!
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('apagado')
    expect(muerto.unsubscribe).toHaveBeenCalledOnce()
    expect(subscribe).not.toHaveBeenCalled()
    expect(JSON.parse(calls('DELETE')[0][1].body)).toEqual({ endpoint: 'https://fcm.example/vivo' })
    expect(captureError).toHaveBeenCalledOnce()
  })

  it('stopped corta antes de tocar el servidor', async () => {
    device('granted')
    await expect(syncPushOnOpen('u1', { now: T0, stopped: () => true })).resolves.toBe('detenido')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sin permiso del navegador nunca lo pide, y avisa una sola vez que se perdió', async () => {
    device('granted')
    await syncPushOnOpen('u1', { now: T0 })
    device('denied')
    await expect(syncPushOnOpen('u1', { now: T0 + 1 })).resolves.toBe('sin-permiso')
    await expect(syncPushOnOpen('u1', { now: T0 + 2 })).resolves.toBe('sin-permiso')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(captureError).toHaveBeenCalledOnce()
  })

  it('la IP del club sobre el límite (429) o la sesión que se fue (401) no se reportan, y se espera antes de reintentar', async () => {
    device('granted')
    respond({ 'POST /api/push/subscribe': { ok: false, status: 429 } })
    await expect(syncPushOnOpen('u1', { now: T0 })).resolves.toBe('fallo')
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_RETRY_MS - 1 })).resolves.toBe('espera')
    expect(calls('POST')).toHaveLength(1)
    respond({ 'POST /api/push/subscribe': { ok: false, status: 401 } })
    await expect(syncPushOnOpen('u1', { now: T0 + PUSH_SYNC_RETRY_MS })).resolves.toBe('fallo')
    expect(captureError).not.toHaveBeenCalled()
    respond({ 'POST /api/push/subscribe': { ok: false, status: 500 } })
    await expect(syncPushOnOpen('u1', { now: T0 + 2 * PUSH_SYNC_RETRY_MS })).resolves.toBe('fallo')
    expect(captureError).toHaveBeenCalledOnce()
  })
})

describe('setupPushNotifications', () => {
  const subscription = {
    endpoint: 'https://fcm.example/d',
    toJSON: () => ({ endpoint: 'https://fcm.example/d', keys: { p256dh: 'p', auth: 'a' } }),
  }
  const fetchMock = vi.fn()

  beforeEach(() => {
    mockBrowser({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36' })
    const pushManager = { getSubscription: () => Promise.resolve(subscription), subscribe: vi.fn() }
    Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve({ pushManager }) }, configurable: true })
    vi.stubGlobal('Notification', { permission: 'granted', requestPermission: vi.fn() })
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
    captureError.mockClear()
    resetPushSyncBackoff()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('si el servidor no lo guardó (la IP del club sobre el límite) queda encendido: la revisión al abrir lo guarda', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, json: () => Promise.resolve({}) })
    await expect(setupPushNotifications()).resolves.toBe(true)
    expect(JSON.parse(localStorage.getItem('golfers-notif-prefs')!).enabled).toBe(true)
    expect(captureError).not.toHaveBeenCalled()
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ nuevo: true }) })
    await expect(syncPushOnOpen('u1', { now: 1 })).resolves.toBe('confirmado')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('encendido aquí después de que otra cuenta cerró sesión, es de la cuenta con sesión', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ nuevo: false }) })
    localStorage.setItem('golfers-push-sync', JSON.stringify({ userId: 'u1' }))
    await expect(syncPushOnOpen('u2', { now: 1 })).resolves.toBe('apagado')
    await setupPushNotifications()
    await expect(syncPushOnOpen('u2', { now: 2 })).resolves.toBe('confirmado')
  })

  it('guardado, queda encendido', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ success: true, nuevo: true }) })
    await expect(setupPushNotifications()).resolves.toBe(true)
    expect(JSON.parse(localStorage.getItem('golfers-notif-prefs')!).enabled).toBe(true)
  })
})

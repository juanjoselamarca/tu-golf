/**
 * Push Notifications v2 — Golfers+
 * Real Web Push with VAPID keys + server-side delivery
 */

import { captureError } from './error-tracking'
import { BADGE_AVISO, ICONO_AVISO } from './constants'
import { esIOS } from './platform'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || ''

// Validate VAPID key at module load (server-side only)
if (typeof window === 'undefined' && !VAPID_PUBLIC_KEY) {
  throw new Error('[Push] NEXT_PUBLIC_VAPID_PUBLIC_KEY is not set. Push notifications require a valid VAPID key.')
}

// ── Support checks ──────────────────────────────────────────────

/** Detección canónica en `@/lib/platform` (incluye iPadOS que se presenta como Mac). */
export const isIOS = esIOS

export function getIOSVersion(): number | null {
  if (typeof navigator === 'undefined') return null
  const match = navigator.userAgent.match(/OS (\d+)_(\d+)/)
  if (!match) return null
  return parseFloat(`${match[1]}.${match[2]}`)
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false
  // iOS Safari: navigator.standalone. Modern browsers: matchMedia display-mode.
  const navStandalone = (window.navigator as { standalone?: boolean }).standalone === true
  const mqStandalone = typeof window.matchMedia === 'function'
    ? window.matchMedia('(display-mode: standalone)').matches
    : false
  return navStandalone || mqStandalone
}

/**
 * Status detallado de soporte de push. iOS tiene requisitos extra:
 * 16.4+ obligatorio + app debe estar instalada como PWA (add to home screen).
 */
export type PushSupportStatus =
  | { supported: true }
  | { supported: false; reason: 'no_browser_api' | 'ios_too_old' | 'ios_not_pwa'; minIOSVersion?: number }

export function getPushSupportStatus(): PushSupportStatus {
  if (typeof window === 'undefined') return { supported: false, reason: 'no_browser_api' }
  // iPhone first: outside the installed app Safari has no Notification, and what it lacks is being installed.
  if (isIOS()) {
    const v = getIOSVersion()
    if (v != null && v < 16.4) {
      return { supported: false, reason: 'ios_too_old', minIOSVersion: 16.4 }
    }
    if (!isStandalonePWA()) {
      return { supported: false, reason: 'ios_not_pwa' }
    }
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return { supported: false, reason: 'no_browser_api' }
  }
  return { supported: true }
}

export function isPushSupported(): boolean {
  return getPushSupportStatus().supported
}

export function getPermissionState(): NotificationPermission | 'unsupported' {
  if (!isPushSupported()) return 'unsupported'
  return Notification.permission
}

// ── Permission + Subscribe ──────────────────────────────────────

/** Forma serializable de la suscripción del dispositivo (PushSubscription.toJSON con keys presentes). */
export interface PushSubscriptionPayload {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

function toPayload(sub: PushSubscription | null): PushSubscriptionPayload | null {
  if (!sub) return null
  const json = sub.toJSON()
  const p256dh = json.keys?.p256dh
  const auth = json.keys?.auth
  if (!json.endpoint || !p256dh || !auth) return null
  return { endpoint: json.endpoint, keys: { p256dh, auth } }
}

/**
 * Suscripción push actual del dispositivo, sin pedir permiso ni crear una
 * nueva. null si no hay soporte, permiso o suscripción.
 */
export async function getCurrentPushSubscription(): Promise<PushSubscriptionPayload | null> {
  if (!isPushSupported() || Notification.permission !== 'granted') return null
  try {
    const registration = await navigator.serviceWorker.ready
    return toPayload(await registration.pushManager.getSubscription())
  } catch {
    return null
  }
}

/** La única forma de suscribir este dispositivo: con la clave VAPID de Golfers+ y avisos siempre visibles. */
function createSubscription(registration: ServiceWorkerRegistration): Promise<PushSubscription> {
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
  })
}

/**
 * Guarda el registro de este dispositivo para la cuenta con sesión. `nuevo`: el servidor no lo tenía (si el dispositivo
 * ya lo usaba, lo borró por muerto al enviar). Lanza solo sin red.
 */
async function postSubscription(subscription: PushSubscriptionPayload): Promise<{ ok: boolean; status: number; nuevo: boolean }> {
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription }),
  })
  // Un cuerpo ilegible no anula el guardado: solo no se sabe si era nuevo.
  const body = res.ok ? await Promise.resolve().then(() => res.json()).catch(() => null) as { nuevo?: boolean } | null : null
  return { ok: res.ok, status: res.status, nuevo: body?.nuevo === true }
}

/** Saca este endpoint de la cuenta con sesión. `keepalive`: sobrevive a la navegación (cierre de sesión). */
function deleteSubscriptionOnServer(endpoint: string, { keepalive = false }: { keepalive?: boolean } = {}): Promise<Response> {
  return fetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
    ...(keepalive ? { keepalive } : {}),
  })
}

/**
 * Garantiza una suscripción push del dispositivo: pide permiso si hace falta,
 * reutiliza la existente o crea una con la VAPID key. Es la identidad con la
 * que el servidor sabe a qué dispositivo empujar (con o sin cuenta).
 */
export async function ensurePushSubscription(): Promise<PushSubscriptionPayload | null> {
  if (!isPushSupported()) return null

  const permission = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission()
  if (permission !== 'granted') return null

  if (!VAPID_PUBLIC_KEY) {
    void captureError('NEXT_PUBLIC_VAPID_PUBLIC_KEY no configurada', { context: 'push.ensure-subscription', level: 'warning' })
    return null
  }

  try {
    const registration = await navigator.serviceWorker.ready
    const existing = toPayload(await registration.pushManager.getSubscription())
    if (existing) return existing
    return toPayload(await createSubscription(registration))
  } catch (err) {
    void captureError(err, { context: 'push.ensure-subscription', level: 'warning' })
    return null
  }
}

/** `userId` de los avisos encendidos aquí sin saber la cuenta (setupPushNotifications): son de quien tenga la sesión. */
const TURNED_ON_HERE = ''

/**
 * Request permission, subscribe to push, and save subscription to server
 * (usuario autenticado). Returns true if fully set up.
 */
export async function setupPushNotifications(): Promise<boolean> {
  const subscription = await ensurePushSubscription()
  if (!subscription) return false

  // Encendido aquí por quien tenga la sesión: la revisión al abrir (syncPushOnOpen) se lo confirma al servidor a esa
  // cuenta, aunque antes los avisos de este dispositivo fueran de otra.
  // Una renovación pendiente sigue: lo que el servidor borró con el registro muerto no vuelve por encenderlos.
  const previous = readSyncRecord()
  writeSyncRecord({ userId: TURNED_ON_HERE, ...renewalOf(previous) })
  try {
    // Sin sesión (espectador: lo registra /api/push/follow) el servidor responde 401. Con sesión, si no lo guardó (la IP
    // del club sobre el límite), la revisión al abrir lo vuelve a intentar: el registro ya existe en el dispositivo.
    const saved = await postSubscription(subscription)
    if (!saved.ok && saved.status !== 401 && saved.status !== 429) {
      void captureError(new Error(`push setup: el servidor respondió ${saved.status}`), { context: 'push.setup', level: 'warning' })
    }

    // Save local preference — enable all types by default on first setup
    setNotifPrefs({ enabled: true, player: true, spectator: true })

    return true
  } catch (err) {
    void captureError(err, { context: 'push.setup', level: 'warning' })
    return false
  }
}

/** Whose push this device released at sign-out, and what it followed (releasePushOnSignOut → resumePushOnSignIn). */
const RESUME_PUSH_KEY = 'golfers-push-resume'

/**
 * Unsubscribe from push notifications
 */
export async function unsubscribePush(): Promise<boolean> {
  if (!isPushSupported()) return false

  try {
    const registration = await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription()

    // Apagado a mano: una renovación pendiente no lo vuelve a encender.
    const record = readSyncRecord()
    if (record) writeSyncRecord({ userId: record.userId })
    if (subscription) {
      // Remove from server
      await deleteSubscriptionOnServer(subscription.endpoint)
      // Unsubscribe locally
      await subscription.unsubscribe()
    }

    setNotifPrefs({ enabled: false })
    localStorage.removeItem(RESUME_PUSH_KEY)
    return true
  } catch {
    return false
  }
}

export const SIGN_OUT_PUSH_BUDGET_MS = 3000

/** True if `work` did not finish within SIGN_OUT_PUSH_BUDGET_MS: sign-out never waits longer than that for push. */
export async function outlastsSignOutBudget(work: Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timedOut = await Promise.race([
    work.then(() => false, () => false),
    new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(true), SIGN_OUT_PUSH_BUDGET_MS) }),
  ])
  clearTimeout(timer)
  return timedOut
}

/** Cierres de sesión en esta página: una revisión que empezó antes de uno se detiene. */
let pushReleases = 0

/**
 * On sign-out this device stops getting what its user follows: the server drops it while the session still holds,
 * and the browser drops the subscription too, so a request that never lands still leaves a dead endpoint that the
 * next send prunes. Remembers whose push it was and what it followed here, so that account gets both back on sign-in
 * (resumePushOnSignIn). Never holds sign-out longer than SIGN_OUT_PUSH_BUDGET_MS.
 */
export async function releasePushOnSignOut(userId: string | null, followed: unknown): Promise<void> {
  // Los avisos encendidos aquí eran de esta cuenta: quien entre después no los hereda (syncPushOnOpen), y una revisión
  // que iba a mitad de camino no vuelve a suscribir este dispositivo después de soltarlo.
  if (userId) writeSyncRecord({ userId })
  pushReleases++
  const release = (async () => {
    const registration = await navigator.serviceWorker?.getRegistration()
    const subscription = await registration?.pushManager?.getSubscription()
    if (!subscription) return
    if (userId) try { localStorage.setItem(RESUME_PUSH_KEY, JSON.stringify({ userId, followed })) } catch { /* private mode / no storage */ }
    const [deleted, unsubscribed] = await Promise.allSettled([
      deleteSubscriptionOnServer(subscription.endpoint, { keepalive: true }).then((res) => { if (!res.ok) throw new Error(`push sign-out: server answered ${res.status}`) }),
      subscription.unsubscribe(),
    ])
    // Either one is enough; with neither, this device keeps getting what the account follows.
    if (deleted.status === 'rejected' && unsubscribed.status === 'rejected') {
      void captureError(unsubscribed.reason, { context: 'push.sign-out', level: 'warning', meta: { server: String(deleted.reason) } })
    }
  })().catch((err) => void captureError(err, { context: 'push.sign-out', level: 'warning' }))
  if (await outlastsSignOutBudget(release)) void captureError(new Error('push sign-out ran out of time'), { context: 'push.sign-out', level: 'warning' })
}

/** What this device followed for `userId` and still has to follow again (releasePushOnSignOut); null if none. */
export function pushResumeFor<T>(userId: string): T | null {
  try {
    const marker = JSON.parse(localStorage.getItem(RESUME_PUSH_KEY) ?? 'null') as { userId?: string; followed?: T } | null
    return marker?.userId === userId ? marker.followed ?? null : null
  } catch {
    return null
  }
}

/** Follows that keep failing are tried this many times: a round deleted or a tournament that cannot be followed never lands. */
const RESUME_TRIES = 3

/**
 * Once followed again: the marker goes, or keeps only what is `left` to follow for the next sign-in or reload, up to
 * RESUME_TRIES times. True if it kept something.
 */
export function settlePushResume(userId: string, left?: unknown): boolean {
  let tries = 1
  try {
    const marker = JSON.parse(localStorage.getItem(RESUME_PUSH_KEY) ?? 'null') as { userId?: string; tries?: number } | null
    if (marker?.userId === userId) tries += marker.tries ?? 0
  } catch { /* unreadable: a first try */ }
  // Removed first: a write that fails (storage full) gives up instead of keeping the old marker forever.
  try {
    localStorage.removeItem(RESUME_PUSH_KEY)
    if (left === undefined || tries >= RESUME_TRIES) return false
    localStorage.setItem(RESUME_PUSH_KEY, JSON.stringify({ userId, followed: left, tries }))
    return true
  } catch {
    return false
  }
}

/**
 * On sign-in: the account whose push this device released at sign-out gets it back, without asking for permission.
 * Returns what it followed here, once that push reaches this device again; otherwise null. The marker stays until
 * settlePushResume, so a follow that does not land is tried again. `stopped` (a sign-out meanwhile) registers nothing.
 */
export async function resumePushOnSignIn<T>(userId: string, stopped: () => boolean = () => false): Promise<T | null> {
  const followed = pushResumeFor<T>(userId)
  if (followed === null) return null
  if (!isPushSupported() || Notification.permission !== 'granted') return null
  const subscription = await ensurePushSubscription()
  if (!subscription || stopped()) return null
  try {
    const saved = await postSubscription(subscription)
    if (saved.ok) return followed
    void captureError(new Error(`push resume: server answered ${saved.status}`), { context: 'push.resume', level: 'warning' })
  } catch (err) {
    void captureError(err, { context: 'push.resume', level: 'warning' })
  }
  return null
}

// ── Renovar al abrir ────────────────────────────────────────────
//
// Chrome anula registros sin avisar de forma confiable (permiso quitado, datos borrados, token rotado) y lo que recomienda
// es revisar el registro cada vez que se abre la app. Pasó el 16-dic: el teléfono de Juanjo seguía con su registro, el
// servidor también, y los avisos morían en Google (410). Hasta apagar y encender los avisos en Perfil no volvieron.

/** Lo último que este dispositivo le confirmó al servidor, y de quién. */
const PUSH_SYNC_KEY = 'golfers-push-sync'
/**
 * Con el registro vivo y confirmado, se vuelve a confirmar a lo más cada esto: abrir la app no es un POST. Es también
 * lo que más puede tardar en recuperarse un registro que el servidor borró por muerto (en torneo, minutos importan).
 */
export const PUSH_SYNC_EVERY_MS = 10 * 60 * 1000
/** Tras un intento fallido (sin señal, servidor caído, la IP del club sobre el límite) no se reintenta antes de esto. */
export const PUSH_SYNC_RETRY_MS = 5 * 60 * 1000
/** Sin service worker listo en este plazo (desarrollo, o un registro que falló) no se espera más. */
const SW_READY_TIMEOUT_MS = 10_000

/**
 * `renovando`: el registro se cambió (o se está cambiando) por uno nuevo y falta volver a seguir lo que este dispositivo
 * sigue; cuenta los intentos ya hechos, y `intentoAt` dice cuándo fue el último. Dura hasta lograrlo (renewPushOnOpen),
 * cerrar sesión o apagar los avisos; encenderlos a mano no la cierra: el registro nuevo tampoco tiene esos seguimientos.
 */
interface PushSyncRecord { userId: string; endpoint?: string; at?: number; renovando?: number; intentoAt?: number }

/** Veces que se intenta volver a seguir lo de este dispositivo tras renovar: una ronda borrada nunca se logra. */
export const PUSH_RENEW_TRIES = 3

function readSyncRecord(): PushSyncRecord | null {
  try {
    const r = JSON.parse(localStorage.getItem(PUSH_SYNC_KEY) ?? 'null') as PushSyncRecord | null
    return r && typeof r.userId === 'string' ? r : null
  } catch {
    return null
  }
}

function writeSyncRecord(record: PushSyncRecord): void {
  try { localStorage.setItem(PUSH_SYNC_KEY, JSON.stringify(record)) } catch { /* modo privado / sin espacio */ }
}

/** De quién es la marca que deja releasePushOnSignOut, aunque ya no tenga nada que seguir. */
function resumeOwner(): string | null {
  try {
    const marker = JSON.parse(localStorage.getItem(RESUME_PUSH_KEY) ?? 'null') as { userId?: unknown } | null
    return typeof marker?.userId === 'string' ? marker.userId : null
  } catch {
    return null
  }
}

/** La renovación pendiente de un registro, para conservarla al reescribirlo. */
function renewalOf(record: PushSyncRecord | null): Pick<PushSyncRecord, 'renovando' | 'intentoAt'> {
  if (record?.renovando === undefined) return {}
  return record.intentoAt === undefined ? { renovando: record.renovando } : { renovando: record.renovando, intentoAt: record.intentoAt }
}

/**
 * Confirmado al servidor: queda anotado, sin perder una renovación pendiente de esta cuenta (o de los avisos encendidos
 * aquí a mano, que son de ella).
 */
function confirmSync(userId: string, endpoint: string, now: number): void {
  const record = readSyncRecord()
  const own = record?.userId === userId || record?.userId === TURNED_ON_HERE
  writeSyncRecord({ userId, endpoint, at: now, ...(own ? renewalOf(record) : {}) })
}

/** Antes de tocar el registro: si algo falla a mitad de camino, la próxima revisión sabe que estaba renovando. */
function startRenewal(userId: string, record: PushSyncRecord | null): void {
  const own = record?.userId === userId ? record : { userId }
  writeSyncRecord({ ...own, userId, renovando: own.renovando ?? 0 })
}

/**
 * Toca volver a seguir, para esta cuenta, lo que este dispositivo sigue (renewPushOnOpen): hay una renovación pendiente
 * y su último intento fue hace al menos PUSH_SYNC_RETRY_MS (cambiar de app tres veces sin señal no agota los intentos).
 */
export function pushRenewalPending(userId: string, now = Date.now()): boolean {
  const record = readSyncRecord()
  if (record?.userId !== userId || record.renovando === undefined) return false
  return record.intentoAt === undefined || now - record.intentoAt >= PUSH_SYNC_RETRY_MS
}

/** Tras volver a seguir: `done` cierra la renovación; si no, cuenta el intento y se rinde a los PUSH_RENEW_TRIES. */
export function settlePushRenewal(userId: string, done: boolean, now = Date.now()): void {
  const record = readSyncRecord()
  if (record?.userId !== userId || record.renovando === undefined) return
  const { renovando, intentoAt: _lastTry, ...rest } = record
  const tries = renovando + 1
  if (done || tries >= PUSH_RENEW_TRIES) {
    if (!done) void captureError(new Error('push: tras renovar no se pudo volver a seguir todo'), { context: 'push.sync', level: 'warning' })
    writeSyncRecord(rest)
  } else {
    writeSyncRecord({ ...rest, renovando: tries, intentoAt: now })
  }
}

async function serviceWorkerReady(): Promise<ServiceWorkerRegistration | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), SW_READY_TIMEOUT_MS) }),
  ])
  clearTimeout(timer)
  return registration
}

/**
 * `confirmado`/`al-dia`: el registro sigue y el servidor lo tiene. `recuperado`: estaba perdido o muerto y quedó uno
 * nuevo, sin lo que seguía (renewPushOnOpen lo vuelve a seguir). `apagado`: los avisos no están encendidos aquí para
 * esta cuenta. `sin-permiso`: el navegador no los permite (acá nunca se pide). `espera`: le toca a otro (vuelta tras
 * cerrar sesión), o un intento recién falló. `detenido`: se cerró sesión a mitad de camino.
 */
export type PushSyncResult =
  | 'sin-soporte' | 'sin-permiso' | 'apagado' | 'espera' | 'al-dia' | 'confirmado' | 'recuperado' | 'detenido' | 'fallo'

/** Último intento fallido en esta página: se espera PUSH_SYNC_RETRY_MS antes de volver a intentar. */
let lastSyncFailureAt: number | null = null

/** Para las pruebas: cada una parte sin intentos fallidos anteriores. */
export function resetPushSyncBackoff(): void {
  lastSyncFailureAt = null
}

/** Avisa que este dispositivo perdió su registro: es la señal para ver cuánto pasa y en qué teléfonos. */
function reportLost(motivo: string, renovado = true): void {
  void captureError(new Error(`push: registro perdido (${motivo})${renovado ? ', renovado' : ''}`), {
    context: 'push.sync',
    level: 'warning',
    meta: { motivo, standalone: isStandalonePWA() },
  })
}

/**
 * Al abrir la app con sesión: confirma al servidor el registro de avisos de este dispositivo y, si se perdió o murió,
 * crea uno nuevo sin pedir nada al usuario.
 *  - Sin registro en el navegador: se crea otro solo si los avisos estaban encendidos aquí para esta misma cuenta
 *    (apagarlos en Perfil o cerrar sesión lo impide) y el permiso sigue dado.
 *  - Con un registro que este dispositivo ya le había confirmado y el servidor ya no tiene: lo borró por muerto al
 *    enviar (410), junto con lo que seguía. Se cambia
 *    por uno nuevo, y quien llama vuelve a seguir lo que este dispositivo sigue (renewPushOnOpen).
 * `stopped` (cierre de sesión) corta antes de cada suscripción y de cada request.
 */
export async function syncPushOnOpen(
  userId: string,
  { now = Date.now(), stopped = () => false }: { now?: number; stopped?: () => boolean } = {},
): Promise<PushSyncResult> {
  if (!isPushSupported()) return 'sin-soporte'
  const releasesAtStart = pushReleases
  const halted = () => stopped() || pushReleases !== releasesAtStart
  // Volviendo tras cerrar sesión: resumePushOnSignIn lo hace, con lo que seguía. Dos a la vez se pisan.
  if (pushResumeFor(userId) !== null) return 'espera'
  if (lastSyncFailureAt !== null && now - lastSyncFailureAt < PUSH_SYNC_RETRY_MS) return 'espera'
  const record = readSyncRecord()
  const owner = resumeOwner()
  const mine = record ? record.userId === userId || record.userId === TURNED_ON_HERE : owner === null || owner === userId
  const renewing = mine && record?.renovando !== undefined
  if (Notification.permission !== 'granted') {
    // Una sola vez: tenía avisos confirmados aquí y el permiso desapareció.
    if (mine && record?.endpoint) {
      void captureError(new Error('push: el navegador quitó el permiso de avisos'), {
        context: 'push.sync', level: 'warning', meta: { permission: Notification.permission, standalone: isStandalonePWA() },
      })
      writeSyncRecord({ userId })
    }
    return 'sin-permiso'
  }

  const failed = (status?: number, err?: unknown): PushSyncResult => {
    lastSyncFailureAt = now
    // 401: la sesión se fue entre medio. 429: la IP compartida del club; pasa sola.
    if (status === 401 || status === 429) return 'fallo'
    void captureError(err ?? new Error(`push sync: el servidor respondió ${status}`), { context: 'push.sync', level: 'warning' })
    return 'fallo'
  }

  try {
    const registration = await serviceWorkerReady()
    if (!registration) return 'fallo'
    const current = await registration.pushManager.getSubscription()
    const payload = toPayload(current)

    if (!current || !payload) {
      // Una renovación que quedó a medias también vale: quien solo sigue torneos no tiene el interruptor encendido.
      if (!mine || !(getNotifPrefs().enabled || renewing)) return 'apagado'
      // Safari exige un toque del usuario para suscribir: ahí se recupera desde Perfil, no sola.
      if (isIOS()) return 'apagado'
      if (halted()) return 'detenido'
      startRenewal(userId, record)
      const fresh = toPayload(await createSubscription(registration))
      if (!fresh) return failed(undefined, new Error('push sync: suscripción sin claves'))
      if (halted()) return 'detenido'
      const saved = await postSubscription(fresh)
      if (!saved.ok) return failed(saved.status)
      reportLost('sin registro en el navegador')
      confirmSync(userId, fresh.endpoint, now)
      return 'recuperado'
    }

    // De otra cuenta, que no la soltó al cerrar sesión: no pasa a esta. Encender los avisos en Perfil la hace suya.
    if (!mine) return 'apagado'
    if (record?.endpoint === payload.endpoint && record.at && now - record.at < PUSH_SYNC_EVERY_MS) return 'al-dia'
    if (halted()) return 'detenido'
    const saved = await postSubscription(payload)
    if (!saved.ok) return failed(saved.status)
    // El servidor la tenía: sigue viva. O no la tenía, pero este dispositivo nunca se la había confirmado: es recién
    // creada (encender los avisos en Perfil mientras corre esta revisión, con su propio POST en camino), o la que creó
    // una renovación que no alcanzó a guardarla. Ahora quedó guardada.
    if (!saved.nuevo || record?.endpoint !== payload.endpoint) {
      confirmSync(userId, payload.endpoint, now)
      if (saved.nuevo && renewing) {
        reportLost('renovación que no alcanzó a guardarse')
        return 'recuperado'
      }
      return 'confirmado'
    }

    // Se la había confirmado y ya no la tiene: la borró por muerta al enviar. La misma no sirve; se cambia por una nueva.
    if (isIOS()) {
      // Safari no deja suscribir sin un toque. Se suelta la muerta (y sale del servidor, que la acaba de volver a
      // guardar): Perfil muestra los avisos apagados y encenderlos ahí crea una nueva.
      await current.unsubscribe().catch(() => false)
      void deleteSubscriptionOnServer(payload.endpoint).catch(() => { /* el próximo envío la borra con su 410 */ })
      reportLost('iPhone: queda apagado hasta encenderlo en Perfil', false)
      // Al encenderlos en Perfil falta volver a seguir lo de este dispositivo: el servidor lo borró con el muerto.
      writeSyncRecord({ userId, renovando: record?.userId === userId ? record.renovando ?? 0 : 0 })
      return 'apagado'
    }
    startRenewal(userId, record)
    await current.unsubscribe().catch(() => false)
    if (halted()) return 'detenido'
    const fresh = toPayload(await createSubscription(registration))
    // Si el navegador no la soltó, devuelve la misma: no hay nada nuevo que registrar.
    if (!fresh || fresh.endpoint === payload.endpoint) return failed(undefined, new Error('push sync: el navegador no cambió la suscripción muerta'))
    if (halted()) return 'detenido'
    const renewed = await postSubscription(fresh)
    if (!renewed.ok) return failed(renewed.status)
    // La muerta se acaba de volver a guardar al preguntar: fuera, para que el próximo envío no la intente.
    void deleteSubscriptionOnServer(payload.endpoint).catch(() => { /* el próximo envío la borra con su 410 */ })
    reportLost('el servidor lo había borrado por muerto')
    confirmSync(userId, fresh.endpoint, now)
    return 'recuperado'
  } catch (err) {
    return failed(undefined, err)
  }
}

/**
 * Check if user is currently subscribed to push
 */
export async function isSubscribedToPush(): Promise<boolean> {
  if (!isPushSupported()) return false
  try {
    const registration = await navigator.serviceWorker.ready
    const subscription = await registration.pushManager.getSubscription()
    return !!subscription
  } catch {
    return false
  }
}

// ── Send push via server ────────────────────────────────────────

// El envío masivo (/api/push/send) es solo para broadcast del admin desde el
// servidor. El navegador NUNCA lo llama: un birdie de un admin sin `userIds`
// llegaba a TODOS los usuarios (bug 29-sep-2026). Los avisos de una ronda van
// a sus seguidores vía /api/push/round-update.

// ── Local notification fallback ─────────────────────────────────

export async function sendLocalNotification(
  title: string,
  body: string,
  options?: { tag?: string; url?: string }
): Promise<boolean> {
  if (!isPushSupported() || Notification.permission !== 'granted') return false
  try {
    const registration = await navigator.serviceWorker.ready
    await registration.showNotification(title, {
      body,
      icon: ICONO_AVISO,
      badge: BADGE_AVISO,
      tag: options?.tag || 'golfers-local',
      data: { url: options?.url || '/' },
    } as NotificationOptions & Record<string, unknown>)
    return true
  } catch {
    return false
  }
}

// ── Event-specific notifications ────────────────────────────────

export async function notifyScoreEvent(
  playerName: string,
  event: 'birdie' | 'eagle' | 'leader_change' | 'round_finished',
  details: string,
  rondaUrl: string
): Promise<boolean> {
  const titles: Record<string, string> = {
    birdie: 'Birdie',
    eagle: 'Eagle',
    leader_change: 'Cambio de lider',
    round_finished: 'Ronda finalizada',
  }
  return sendLocalNotification(
    `${titles[event]} — ${playerName}`,
    details,
    { tag: `ronda-${event}`, url: rondaUrl }
  )
}

// ── Preferences ─────────────────────────────────────────────────

interface NotifPrefs {
  enabled?: boolean
  spectator?: boolean
  player?: boolean
}

export function getNotifPrefs(): { enabled: boolean; spectator: boolean; player: boolean } {
  try {
    const stored = localStorage.getItem('golfers-notif-prefs')
    return stored ? { enabled: false, spectator: false, player: false, ...JSON.parse(stored) } : { enabled: false, spectator: false, player: false }
  } catch {
    return { enabled: false, spectator: false, player: false }
  }
}

export function setNotifPrefs(prefs: NotifPrefs): void {
  const current = getNotifPrefs()
  const updated = { ...current, ...prefs }
  localStorage.setItem('golfers-notif-prefs', JSON.stringify(updated))
}

// ── Helpers ─────────────────────────────────────────────────────

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

// Backwards compatibility
export async function requestPermission(): Promise<boolean> {
  return setupPushNotifications()
}

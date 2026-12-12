/**
 * Round Notifications — Golfers+ (plomería cliente)
 *
 * Notificaciones persistentes del SO para rondas libres:
 * - Tipo A (jugador): "Hoyo 7 · Par 4 · Score: +3" con deep link al scorer.
 * - Tipo B (espectador): tabla PGA de la ronda seguida.
 *
 * El CONTENIDO de la notificación del espectador (título, cuerpo, tag, url) se
 * arma en src/golf/notifications/spectator.ts — la misma función que usa el
 * servidor. Acá sólo vive lo que habla con el browser: Service Worker,
 * localStorage y los endpoints /api/push/*.
 *
 * Seguir una ronda funciona con y sin cuenta: la identidad del seguidor es la
 * suscripción push del dispositivo (ver /api/push/follow).
 */

import {
  isPushSupported,
  getNotifPrefs,
  setNotifPrefs,
  ensurePushSubscription,
  getCurrentPushSubscription,
} from './push-notifications'
import { captureError } from './error-tracking'
import { isSharedBallFormat } from '@/golf/formats'
import {
  buildSpectatorNotification,
  shouldNotifySpectators,
  spectatorTag,
  TAG_PLAYER,
  type SpectatorPlayer,
} from '@/golf/notifications/spectator'

export { TAG_PLAYER, TAG_SPECTATOR_PREFIX, spectatorTag } from '@/golf/notifications/spectator'
export type { SpectatorPlayer } from '@/golf/notifications/spectator'

export async function postToServiceWorker(message: unknown): Promise<void> {
  const sw = await navigator.serviceWorker.ready
  sw.active?.postMessage(message)
}

// ── Tipo A: jugador ──

/**
 * ¿Este dispositivo muestra la notificación fija del jugador? Requiere permiso del navegador concedido y la
 * preferencia "Mientras scoreo" encendida. Una sola fuente: la usan el envío y el aviso que la anuncia.
 */
export function notificacionJugadorActiva(): boolean {
  return isPushSupported() && Notification.permission === 'granted' && getNotifPrefs().player
}

interface PlayerNotifPayload {
  courseName: string
  hole: number
  par: number
  codigo: string
  /** vs-par actual (+3, E, -2) */
  vsPar: string
}

/** Muestra o actualiza la notificación persistente del jugador (silenciosa). */
export async function showPlayerNotification(payload: PlayerNotifPayload): Promise<void> {
  if (!notificacionJugadorActiva()) return

  await postToServiceWorker({
    type: 'SHOW_NOTIFICATION',
    payload: {
      title: `Hoyo ${payload.hole} · Par ${payload.par} · Score: ${payload.vsPar}`,
      body: payload.courseName,
      tag: TAG_PLAYER,
      url: `/ronda-libre/${payload.codigo}/score?hole=${payload.hole}`,
      rondaCodigo: payload.codigo,
      type: 'player',
    },
  })
}

/** Convierte la notificación del jugador en el resultado final. */
export async function showPlayerFinishedNotification(payload: {
  courseName: string
  grossScore: number
  vsPar: string
  codigo: string
}): Promise<void> {
  if (!notificacionJugadorActiva()) return

  await postToServiceWorker({
    type: 'SHOW_NOTIFICATION',
    payload: {
      title: `Ronda terminada · ${payload.vsPar}`,
      body: `${payload.courseName} · ${payload.grossScore} golpes`,
      tag: TAG_PLAYER,
      url: `/ronda-libre/${payload.codigo}?finished=true`,
      rondaCodigo: payload.codigo,
      type: 'player',
      finished: true,
    },
  })
}

export async function clearPlayerNotification(): Promise<void> {
  if (!isPushSupported()) return
  await postToServiceWorker({ type: 'CLEAR_NOTIFICATION', payload: { tag: TAG_PLAYER } })
}

// ── Tipo B: espectador ──

export interface SpectatorNotifPayload {
  courseName: string
  codigo: string
  players: SpectatorPlayer[]
  /** Hoyos de la ronda (9/18). */
  totalHoles: number
  /** Hoyos que cerró todo el grupo (`hoyosCerradosPorElGrupo`). */
  hoyosCerrados: number
  finished?: boolean
  /** Timba y Skins: sin ranking por golpes (`buildSpectatorNotification`). */
  formato: string | null
}

/**
 * Muestra o actualiza la notificación del espectador para una ronda (tag por
 * ronda: se pueden seguir varias a la vez). Mismo contenido y misma condición
 * que el push del servidor, por construcción: una ronda en curso sin hoyos
 * cerrados no se avisa (shouldNotifySpectators), ni al tocar "Seguir" ni al abrir
 * el marcador. Si había un aviso y el anotador borró el único hoyo, se retira
 * en vez de dejar un dato que ya no existe (el servidor no puede: el Service
 * Worker no recibe "borrar" por push).
 *
 * En bola compartida (scramble, foursome) no muestra nada: cada equipo tiene su aviso y lo manda solo el servidor,
 * que sabe cuál cerró un hoyo. Tampoco limpia: `hoyosCerrados` es el del equipo más atrasado.
 */
export async function showSpectatorNotification(payload: SpectatorNotifPayload): Promise<void> {
  if (!isPushSupported() || Notification.permission !== 'granted') return
  if (!getNotifPrefs().spectator || isSharedBallFormat(payload.formato)) return
  if (!shouldNotifySpectators(payload.hoyosCerrados, payload.finished === true)) {
    await clearSpectatorNotification(payload.codigo)
    return
  }

  const notif = buildSpectatorNotification(payload)
  await postToServiceWorker({
    type: 'SHOW_NOTIFICATION',
    payload: {
      title: notif.title,
      body: notif.body,
      tag: notif.tag,
      url: notif.url,
      rondaCodigo: payload.codigo,
      type: 'spectator',
      finished: notif.finished,
    },
  })
}

export async function showSpectatorFinishedNotification(payload: Omit<SpectatorNotifPayload, 'finished'>): Promise<void> {
  return showSpectatorNotification({ ...payload, finished: true })
}

export async function clearSpectatorNotification(codigo: string): Promise<void> {
  if (!isPushSupported()) return
  await postToServiceWorker({ type: 'CLEAR_NOTIFICATION', payload: { tag: spectatorTag(codigo) } })
}

// ── Rondas seguidas (este dispositivo) ──

const FOLLOWED_ROUNDS_KEY = 'golfers-followed-rounds'
const FOLLOWED_ROUNDS_CHANGED = 'golfers-followed-rounds-changed'

export interface FollowedRound {
  codigo: string
  courseName: string
  followedAt: number
}

export function getFollowedRounds(): FollowedRound[] {
  try {
    const stored = localStorage.getItem(FOLLOWED_ROUNDS_KEY)
    return stored ? JSON.parse(stored) : []
  } catch {
    return []
  }
}

function saveFollowedRounds(rounds: FollowedRound[]): void {
  try { localStorage.setItem(FOLLOWED_ROUNDS_KEY, JSON.stringify(rounds)) } catch { /* privado / sin storage */ }
  window.dispatchEvent(new Event(FOLLOWED_ROUNDS_CHANGED))
}

/** `onChange` runs whenever this device's list changes. Returns the cleanup. */
export function subscribeFollowedRounds(onChange: () => void): () => void {
  window.addEventListener(FOLLOWED_ROUNDS_CHANGED, onChange)
  return () => window.removeEventListener(FOLLOWED_ROUNDS_CHANGED, onChange)
}

export function isFollowingRound(codigo: string): boolean {
  return getFollowedRounds().some(r => r.codigo === codigo)
}

/** On sign-out: this device no longer gets any round (releasePushOnSignOut), so none shows as followed. */
export function forgetFollowedRounds(): void {
  try { localStorage.removeItem(FOLLOWED_ROUNDS_KEY) } catch { /* privado / sin storage */ }
  window.dispatchEvent(new Event(FOLLOWED_ROUNDS_CHANGED))
}

/** The round the service worker says the server stopped from its notification («Dejar de seguir»), or null. */
export function roundStoppedFromNotification(data: unknown): string | null {
  const message = data as { type?: unknown; rondaCodigo?: unknown; ok?: unknown } | null
  return message?.type === 'UNFOLLOW_ROUND' && typeof message.rondaCodigo === 'string' && message.ok === true
    ? message.rondaCodigo
    : null
}

/** Drops one round from this device's list only: telling the server is the caller's job. */
export function dropFollowedRoundLocally(codigo: string): void {
  saveFollowedRounds(getFollowedRounds().filter(r => r.codigo !== codigo))
}

/** Where public/sw.js (CACHE_STOPPED_ROUNDS) keeps each round stopped from its notification, until a page reads it. */
export const STOPPED_ROUNDS_CACHE = 'golfers-rondas-detenidas-v1'

interface StoppedRound { rondaCodigo: string; stoppedAt: number }

function stoppedRoundOf(kept: unknown): StoppedRound | null {
  const stop = kept as Partial<StoppedRound> | null
  return typeof stop?.rondaCodigo === 'string' && typeof stop.stoppedAt === 'number'
    ? { rondaCodigo: stop.rondaCodigo, stoppedAt: stop.stoppedAt }
    : null
}

/** Applies the stops the service worker kept (dropRoundsStoppedFromNotifications), and forgets them. */
export async function forgetRoundsKeptByServiceWorker(): Promise<void> {
  if (typeof caches === 'undefined') return
  const cache = await caches.open(STOPPED_ROUNDS_CACHE)
  const kept = await cache.keys()
  const stops = (await Promise.all(kept.map(async (request) => {
    try { return stoppedRoundOf(JSON.parse((await (await cache.match(request))?.text()) ?? 'null')) } catch { return null }
  }))).filter((stop): stop is StoppedRound => stop !== null)
  const current = getFollowedRounds()
  // Followed again after its stop: that follow stands.
  const gone = current.filter(r => stops.some(s => s.rondaCodigo === r.codigo && !(r.followedAt >= s.stoppedAt)))
  if (gone.length > 0) saveFollowedRounds(current.filter(r => !gone.includes(r)))
  for (const r of gone) void clearSpectatorNotification(r.codigo)
  await Promise.all(kept.map((request) => cache.delete(request)))
}

const KEPT_READ_MAX_MS = 1500

/**
 * A round stopped from its notification leaves this device's list and its tray: from what the service worker kept,
 * when the page opens (the app may have been closed when it was tapped), and from its message while the page is open.
 * Only here: the service worker already told the server. `onKeptRead` runs once what was kept is applied, or after
 * KEPT_READ_MAX_MS if Cache Storage does not answer. Returns the cleanup.
 */
export function dropRoundsStoppedFromNotifications(onKeptRead?: () => void): () => void {
  const forgetKept = () => forgetRoundsKeptByServiceWorker().catch(() => { /* no Cache Storage: the message still counts */ })
  const onMessage = (e: MessageEvent) => {
    const codigo = roundStoppedFromNotification(e.data)
    if (!codigo) return
    dropFollowedRoundLocally(codigo)
    // This page may have shown it again while the server answered.
    void clearSpectatorNotification(codigo)
    void forgetKept()
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  void Promise.race([forgetKept(), new Promise<void>((resolve) => { timer = setTimeout(resolve, KEPT_READ_MAX_MS) })])
    .then(() => { clearTimeout(timer); onKeptRead?.() })
  navigator.serviceWorker?.addEventListener('message', onMessage)
  return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
}

export type FollowOutcome = 'ok' | 'unsupported' | 'permission_denied' | 'round_over' | 'error'

/**
 * Seguir una ronda en ESTE dispositivo (con o sin cuenta).
 *
 * 1. Asegura la suscripción push del dispositivo (pide permiso si hace falta;
 *    reutiliza o crea la suscripción). Siempre — antes sólo se registraba la
 *    primera vez y un endpoint rotado dejaba al seguidor sin push.
 * 2. La registra en el servidor junto con el watcher (/api/push/follow).
 * 3. Recién con el servidor OK marca la ronda como seguida localmente.
 */
export async function followRound(codigo: string, courseName: string): Promise<FollowOutcome> {
  if (!isPushSupported()) return 'unsupported'

  const subscription = await ensurePushSubscription()
  if (!subscription) {
    return Notification.permission === 'denied' ? 'permission_denied' : 'error'
  }

  try {
    const res = await fetch('/api/push/follow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo, subscription }),
    })
    if (res.status === 409) {
      // Ronda terminada, o el endpoint pertenece a otro dispositivo (no debería pasar).
      const body = await res.json().catch(() => ({})) as { code?: string }
      return body.code === 'round_over' ? 'round_over' : 'error'
    }
    if (!res.ok) return 'error'
  } catch (err) {
    void captureError(err, { context: 'notif.follow', level: 'warning', meta: { codigo } })
    return 'error'
  }

  if (!getNotifPrefs().spectator) setNotifPrefs({ spectator: true, enabled: true })
  const rounds = getFollowedRounds().filter(r => r.codigo !== codigo)
  rounds.push({ codigo, courseName, followedAt: Date.now() })
  saveFollowedRounds(rounds)
  return 'ok'
}

/** public/sw.js retries a stop from the notification with the same pauses (ROUND_UNFOLLOW_RETRY_DELAYS_MS). */
export const UNFOLLOW_RETRY_DELAYS_MS = [0, 500, 1500]

/**
 * Avisa al servidor que este dispositivo (y el usuario, si hay sesión) deja de
 * seguir. Reintenta 3 veces. Devuelve true si el servidor lo confirmó.
 */
async function unfollowOnServer(codigo: string): Promise<boolean> {
  const subscription = await getCurrentPushSubscription()
  const body = JSON.stringify({
    codigo,
    subscription: subscription
      ? { endpoint: subscription.endpoint, keys: { auth: subscription.keys.auth } }
      : undefined,
  })
  for (const delay of UNFOLLOW_RETRY_DELAYS_MS) {
    if (delay > 0) await new Promise(r => setTimeout(r, delay))
    try {
      const res = await fetch('/api/push/follow', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      })
      // 404 = el servidor ya no tiene el watcher: objetivo cumplido.
      if (res.ok || res.status === 404) return true
    } catch { /* red: reintentar */ }
  }
  return false
}

/**
 * Dejar de seguir. Estado honesto: si el servidor no confirmó (seguiría
 * empujando), la ronda vuelve a la lista local y se devuelve false para que la
 * UI lo diga.
 */
export async function unfollowRound(codigo: string): Promise<boolean> {
  const entry = getFollowedRounds().find(r => r.codigo === codigo)
  dropFollowedRoundLocally(codigo)
  void clearSpectatorNotification(codigo)

  const ok = await unfollowOnServer(codigo)
  if (!ok) {
    if (entry) saveFollowedRounds([...getFollowedRounds().filter(r => r.codigo !== codigo), entry])
    void captureError('unfollow no confirmado por el servidor', { context: 'notif.unfollow', level: 'warning', meta: { codigo } })
  }
  return ok
}

/**
 * Limpia las rondas seguidas que ya no están activas: localStorage y
 * watchers en el servidor (el servidor también borra los watchers al empujar
 * el resultado final; acá se reintenta lo que haya quedado).
 */
export function cleanupFollowedRounds(activeCodigos: string[]): void {
  const current = getFollowedRounds()
  const stale = current.filter(r => !activeCodigos.includes(r.codigo))
  if (stale.length === 0) return
  saveFollowedRounds(current.filter(r => activeCodigos.includes(r.codigo)))
  for (const r of stale) void unfollowOnServer(r.codigo)
}

// ── Disparo del push del servidor (desde la capa de datos, al guardar) ──

const PUSH_THROTTLE_KEY = 'golfers-push-throttle'
/** Máximo 1 push cada 15s por ronda: 4 jugadores × 18 hoyos son 72 guardados. */
export const PUSH_THROTTLE_MS = 15_000

/**
 * Milisegundos que faltan para poder empujar esta ronda. 0 = se puede ahora
 * (y deja la marca). Ventana por sessionStorage: sobrevive a recargas.
 */
export function pushThrottleRemainingMs(codigo: string, now: number = Date.now()): number {
  try {
    const key = `${PUSH_THROTTLE_KEY}-${codigo}`
    const last = parseInt(sessionStorage.getItem(key) ?? '0')
    const remaining = PUSH_THROTTLE_MS - (now - last)
    if (remaining > 0) return remaining
    sessionStorage.setItem(key, String(now))
    return 0
  } catch {
    return 0
  }
}

/** ¿Hay que frenar el push de esta ronda ahora mismo? */
export function shouldThrottlePush(codigo: string): boolean {
  return pushThrottleRemainingMs(codigo) > 0
}

export interface TriggerPushOptions {
  /** Ronda finalizada: salta el throttle y reintenta si el servidor no responde 2xx. */
  force?: boolean
  /** Fila del jugador que anota: un invitado sin cuenta prueba con él que participa. */
  jugadorId?: string
}

/** Reintentos del push FORZADO (resultado final): 0 / 500 / 1500 ms, como unfollowOnServer. */
export const FORCE_RETRY_DELAYS_MS = [0, 500, 1500]

/** Envío final pendiente por ronda (throttle), con las opciones del último guardado. */
const trailingTimers = new Map<string, { timer: ReturnType<typeof setTimeout>; opts: TriggerPushOptions }>()

async function postRoundUpdate(codigo: string, opts: TriggerPushOptions): Promise<void> {
  if (typeof fetch !== 'function') return
  const body = JSON.stringify({ codigo, ...(opts.jugadorId ? { jugadorId: opts.jugadorId } : {}) })
  const delays = opts.force ? FORCE_RETRY_DELAYS_MS : [0]
  for (const delay of delays) {
    if (delay > 0) await new Promise(r => setTimeout(r, delay))
    try {
      const res = await fetch('/api/push/round-update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      })
      if (res.ok) return
    } catch { /* red: reintentar si es forzado */ }
  }
}

/**
 * Pide al servidor que empuje el estado ACTUAL de la ronda (lo lee de la BD)
 * a quienes la siguen.
 *
 * Throttle con envío final: el primer guardado de la ventana sale al instante;
 * si llegan más dentro de los 15s (hoyos pasados seguidos), se agenda UN
 * envío al cerrar la ventana — así el último puntaje siempre llega. Antes era
 * sólo "borde de entrada" y el resto de la ventana se perdía.
 *
 * `force` (ronda finalizada) salta el throttle, cancela el envío pendiente y
 * reintenta ante no-2xx: el "Resultado final" no se puede perder.
 */
export function triggerRoundUpdatePush(codigo: string, opts: TriggerPushOptions = {}): void {
  const pending = trailingTimers.get(codigo)
  // El jugadorId del envío pendiente no se pierde: si el forzado (o el último
  // guardado) no lo trae, se usa el del pendiente (invitado sin cuenta).
  const merged: TriggerPushOptions = { ...opts, jugadorId: opts.jugadorId ?? pending?.opts.jugadorId }
  if (opts.force) {
    if (pending) { clearTimeout(pending.timer); trailingTimers.delete(codigo) }
    void postRoundUpdate(codigo, merged)
    return
  }
  const wait = pushThrottleRemainingMs(codigo)
  if (wait === 0) { void postRoundUpdate(codigo, merged); return }
  if (pending) { pending.opts = merged; return }
  trailingTimers.set(codigo, {
    opts: merged,
    timer: setTimeout(() => {
      const entry = trailingTimers.get(codigo)
      trailingTimers.delete(codigo)
      triggerRoundUpdatePush(codigo, entry?.opts ?? merged)
    }, wait),
  })
}

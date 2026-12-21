// Golfers+ Service Worker v5 — Persistent Round Notifications
// Supports: ongoing player notification, spectator table, push events
//
// Contrato con el servidor y el cliente: la notificación de una ronda seguida
// usa SIEMPRE el tag `golfers-spectator-<codigo>` (src/golf/notifications/
// spectator.ts). Mismo tag ⇒ el SO REEMPLAZA la notificación anterior en vez
// de apilar una nueva; `renotify: false` + `silent: true` ⇒ sin vibrar.
// El push del servidor y el mensaje local del cliente arman las opciones con
// la misma función (buildOptions) para que se comporten igual.
// Scramble y foursome: un aviso por equipo, `golfers-spectator-<codigo>/<equipo>`, con `data.version` creciente; el
// "Resultado final" va con el tag de la ronda, que es la raíz de todos.
// Followed tournament, player or team: tags `golfers-torneo-`, `golfers-jugador-`, `golfers-equipo-`
// (src/golf/notifications/tournament-follow.ts), just as silent, with a growing `data.version`. A cup has one per
// match, `golfers-torneo-<slug>/<match>`, and a team format one per team: the tournament's tag is their root.

const CACHE_NAME = 'golfers-v5'

// Abrir el scorer sin señal (public/sw-sin-senal.js): define self.GolfersSinSenal.
// El ?h= es la huella de ese archivo (un test la exige al día): cambiarlo cambia los bytes de sw.js, y así TODO
// navegador instala el SW nuevo, aunque no compare los scripts importados.
importScripts('/sw-sin-senal.js?h=024fbb0363d1')
const SIN_SENAL = self.GolfersSinSenal
// A tournament's "Dejar de seguir" waits here, with the time it was tapped and the time the server sent that
// notification, until the server confirms it (no signal, 429 and 5xx are retried on every push): otherwise the follow
// keeps pushing until the final. The server removes only follows made before both, so a late or slow request never
// removes a follow made again afterwards. Rounds only retry at once (unfollowRoundOnServer); if that fails too, they
// stay followed.
const CACHE_UNFOLLOWS = 'golfers-dejar-de-seguir-v1'
// What was stopped from a notification, for the board: it forgets the follow when it opens, even if the app was closed
// when it was tapped (dropFollowsStoppedFromNotifications, src/lib/tournament-notifications.ts).
const CACHE_STOPPED_FOLLOWS = 'golfers-seguimientos-detenidos-v1'
// The same for a round the server confirmed stopped, with when: a page drops it from the list when it opens, unless it
// was followed again after that (dropRoundsStoppedFromNotifications, src/lib/round-notifications.ts).
const CACHE_STOPPED_ROUNDS = 'golfers-rondas-detenidas-v1'
const CACHES_VIGENTES = [CACHE_NAME, CACHE_UNFOLLOWS, CACHE_STOPPED_FOLLOWS, CACHE_STOPPED_ROUNDS].concat(SIN_SENAL.CACHES)

// ── Tags for notification types ──
const TAG_PLAYER = 'golfers-player-round'
const TAG_SPECTATOR_PREFIX = 'golfers-spectator-'
const TAG_TOURNAMENT_PREFIX = 'golfers-torneo-'
const TAG_FOLLOW_PREFIXES = [TAG_TOURNAMENT_PREFIX, 'golfers-jugador-', 'golfers-equipo-']
const TAG_DEFAULT = 'golfers-default'
// Iguales a ICONO_AVISO y BADGE_AVISO de src/lib/constants.ts (el test lo exige).
const DEFAULT_ICON = '/icons/icon-192.png'
const DEFAULT_BADGE = '/icons/badge-96.png'

// Tags cuyo "Resultado final" ya se mostró: un push de avance que llegue
// después (carrera con un envío lento o retenido por el servicio de push) no
// debe volver a tapar el resultado. Vive en memoria del SW: si el SO lo mata,
// el `topic` del servicio de push ya colapsó los pendientes.
// Value: the final's version (null without one). A followed tournament that reopens and moves on comes with a
// higher version and is shown; without the SW memory, the version of the shown notification still rules.
const finishedTags = new Map()

// Install
self.addEventListener('install', (event) => {
  self.skipWaiting()
})

// Activate — clean old caches (las de sin señal vigentes se quedan), take control
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => !CACHES_VIGENTES.includes(k)).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  )
})

// Fetch — solo los scorers (red primero, copia si no hay señal) y /_next/static (caché primero). El resto, sin tocar.
self.addEventListener('fetch', (event) => {
  SIN_SENAL.alPedir(event, {
    origin: self.location.origin, caches, fetch: (...a) => fetch(...a),
    setTimeout: (...a) => setTimeout(...a), clearTimeout: (...a) => clearTimeout(...a),
  })
})

/**
 * Opciones de showNotification para un payload (push del servidor o mensaje
 * del cliente — misma forma: title, body, tag, url|data.url, rondaCodigo,
 * type, finished, icon?, badge?, image?).
 */
function buildOptions(p) {
  const tag = p.tag || TAG_DEFAULT
  const isSpectator = tag.startsWith(TAG_SPECTATOR_PREFIX)
  const isPlayer = tag === TAG_PLAYER
  const isFollow = TAG_FOLLOW_PREFIXES.some((prefix) => tag.startsWith(prefix))
  const isPersistent = isPlayer || isSpectator || isFollow
  const finished = p.finished === true

  const options = {
    body: p.body || '',
    icon: p.icon || DEFAULT_ICON,
    badge: p.badge || DEFAULT_BADGE,
    tag: tag,
    // Persistent notifications: silent update, no re-alert.
    // Event notifications (birdie, eagle): vibrate + renotify.
    renotify: !isPersistent,
    silent: isPersistent,
    // Keep persistent notifications visible until dismissed (not once finished).
    requireInteraction: isPersistent && !finished,
    data: {
      url: (p.data && p.data.url) || p.url || '/',
      type: p.type || 'default',
      rondaCodigo: p.rondaCodigo || (p.data && p.data.rondaCodigo) || null,
      finished,
      version: versionOf(p),
      follow: (p.data && p.data.follow) || null,
      results: p.results || null,
      sentAt: p.data && isTime(p.data.sentAt) ? p.data.sentAt : null,
      timestamp: Date.now(),
    },
  }

  if (finished) {
    options.actions = [{ action: 'open', title: 'Ver resultado' }]
  } else if (isSpectator) {
    options.actions = [
      { action: 'open', title: 'Ver ronda' },
      { action: 'unfollow', title: 'Dejar de seguir' },
    ]
  } else if (isFollow) {
    options.actions = [
      { action: 'open', title: 'Ver en vivo' },
      { action: 'unfollow', title: 'Dejar de seguir' },
    ]
  } else if (isPlayer) {
    options.actions = [{ action: 'open', title: 'Volver al scorer' }]
  } else {
    // Otros avisos pueden traer su botón (ej. «Ver tu regalo»): todos abren data.url, igual que tocar el aviso.
    const own = openActionsOf(p)
    if (own.length) options.actions = own
  }

  if (p.image) options.image = p.image
  return options
}

/** Botones que trae el payload: solo de abrir (nunca «unfollow»), con título, máximo 2 (lo que muestra Android). */
function openActionsOf(p) {
  if (!Array.isArray(p.actions)) return []
  return p.actions
    .filter((a) => a && typeof a.title === 'string' && a.title.trim())
    .slice(0, 2)
    .map((a) => ({ action: 'open', title: a.title.trim() }))
}

function versionOf(p) {
  return p.data && typeof p.data.version === 'number' ? p.data.version : null
}

/** The final of a version covers every progress push up to that version; without versions, every one. */
function coveredByFinal(tag, version) {
  if (!finishedTags.has(tag)) return false
  const finalVersion = finishedTags.get(tag)
  return finalVersion == null || version == null || version <= finalVersion
}

/** A shown notification of a followed tournament that is newer than the incoming push; with the same version, a result wins. */
function newerThan(shown, version) {
  const d = shown.data || {}
  return typeof d.version === 'number' && (d.version > version || (d.version === version && d.finished === true))
}

/**
 * Shows (or replaces) the notification; ignores progress that arrives after the final result. A followed tournament
 * is never replaced by an older board (two groups closing holes at once can arrive out of order): the current one is
 * shown again, because a push that shows nothing penalizes the subscription.
 */
function showFromPayload(p) {
  const tag = p.tag || TAG_DEFAULT
  return inQueue(() => showNow(p, tag))
}

const rootOf = (tag) => tag.split('/')[0]

// One at a time, whatever the tag: two pushes in flight would both read what is shown before either shows its own, a
// clear that runs before a show still under way leaves that one in the tray, and reading while another tag is being
// shown can lose it (SETTLE_MS).
// A task that never settles holds the others TASK_MAX_MS at most.
const TASK_MAX_MS = 10000
let queue = Promise.resolve()
function inQueue(task) {
  const done = queue.then(task)
  queue = queue.then(() => atMost(TASK_MAX_MS, done.catch(() => {})))
  return done
}

/** The promise, or `late` once `ms` have passed. */
function atMost(ms, promise, late) {
  let timer
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(() => resolve(late), ms) })])
    .finally(() => clearTimeout(timer))
}

// Chromium loses a notification that does not require interaction (a result) when the shown ones are read within moments
// of showing it, whatever the filter: the next read waits this long after it.
const SETTLE_MS = 1000
let settled = Promise.resolve()

function show(title, p) {
  const options = buildOptions(p)
  return self.registration.showNotification(title || 'Golfers+', options).then(() => {
    if (!options.requireInteraction) settled = new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
  })
}

// A browser that never answers which notifications are shown holds the queue SHOWN_READ_MAX_MS at most: after that it is
// taken as nothing shown.
const SHOWN_READ_MAX_MS = 5000
function shownNow(filter) {
  return settled.then(() => atMost(SHOWN_READ_MAX_MS, Promise.resolve().then(() => self.registration.getNotifications(filter)), []))
}

/** A tournament (its matches or its teams) and a round (its teams) have notifications under their tag. */
const canHaveParts = (tag) => tag.startsWith(TAG_TOURNAMENT_PREFIX) || tag.startsWith(TAG_SPECTATOR_PREFIX)

/** What is shown with a tag, and under it. */
function shownUnder(tag) {
  if (!canHaveParts(tag)) return shownNow({ tag })
  return shownNow().then((shown) => shown.filter((n) => n.tag === tag || rootOf(n.tag) === tag))
}

function clearTag(tag) {
  return inQueue(() => {
    for (const t of [...finishedTags.keys()]) if (t === tag || rootOf(t) === tag) finishedTags.delete(t)
    return shownUnder(tag).then((notifications) => { notifications.forEach((n) => n.close()) })
  })
}

// WebKit (Safari, and every browser on iOS) stacks notifications of the same tag instead of replacing them (WebKit bug
// 258922): there the shown ones are closed first. The other browsers replace them in place, without a gap.
// WebKit ignores close() on a notification shown less than 30 s ago, without throwing (WebKit bug 309940): two of the same
// tag closer than that stay stacked until a later one closes them, and a match in play (or a team) shown less than 30 s
// before the final of its tournament stays next to it.
function stacksSameTag() {
  const ua = self.navigator.userAgent
  return ua.includes('AppleWebKit') && !/Chrome|Chromium/.test(ua)
}

// "Part": a match or a team, `<root>/<part>`. Below, what is said of a match in play goes for a team, which has no result.
// The final of a tournament also closes its matches left in play, which would say "Thru 8" for good, and the results
// corrected after they were sent (`results`: those that stand). They are closed before showing it, never after: Chromium can lose one when others are closed right after it.
// If the SW restarted without its memory (finishedTags), a match in play that arrives after that final shows it again;
// a match that moves on after it (the tournament was reopened) takes it out. Results follow the same order: one older
// than what its tag shows, or that the final already shown does not count among those that stand, is not shown; and a
// final older than a match already shown (the tournament was reopened) shows the newest of those matches again.
function showNow(p, tag) {
  const finished = p.finished === true
  const version = versionOf(p)
  const root = rootOf(tag)
  if (!finished && (coveredByFinal(tag, version) || coveredByFinal(root, version))) return Promise.resolve()
  if (finished) finishedTags.set(tag, version)
  else finishedTags.delete(tag)
  const stacks = stacksSameTag()
  const isPart = tag !== root
  const endsParts = finished && !isPart && canHaveParts(tag)
  if (!stacks && version == null) return show(p.title, p)
  return (endsParts || isPart ? shownUnder(root) : shownNow({ tag }))
    .catch(() => [])
    .then((shown) => {
      const isFinal = (n) => !!(n.data && n.data.finished)
      const stands = (title, results) => !results || results.includes(title)
      const newer = version == null ? [] : shown.filter((n) => newerThan(n, version))
      const current = newer.find((n) => n.tag === tag) || (endsParts
        ? newer.sort((a, b) => b.data.version - a.data.version)[0]
        : newer.find((n) => n.tag === root && isFinal(n) && !(finished && stands(p.title, n.data.results))))
      const shownTag = current ? current.tag : tag
      const isOutdated = (n) => !newer.includes(n)
        && (isPart ? n.tag === root : endsParts && !(isFinal(n) && stands(n.title, p.results)))
      shown.filter((n) => (n.tag === shownTag ? stacks : isOutdated(n))).forEach((n) => n.close())
      if (!current) return show(p.title, p)
      return show(current.title, { body: current.body, tag: current.tag, type: current.data.type, finished: current.data.finished, results: current.data.results, data: current.data })
    })
}

// Push — receive push notifications from Golfers+ server
self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: 'Golfers+', body: event.data?.text() || '' }
  }

  event.waitUntil(Promise.all([showFromPayload(data), retryPendingUnfollows()]))
})

/**
 * "Dejar de seguir" desde la notificación con la app CERRADA: avisar a las
 * ventanas abiertas (si las hay) no alcanza — el servidor seguiría empujando.
 * El SW borra el watcher de este dispositivo con la prueba de posesión
 * (endpoint + secreto `auth` de su suscripción). `target`: { codigo } of a round
 * (/api/push/follow) or the `data.follow` of a tournament (/api/push/follow-tournament).
 */
// Resolves true when there is nothing left to retry: no subscription on this device, or the server answered with
// something a retry would not change (2xx, 404, 400).
function unfollowOnServer(url, target) {
  return self.registration.pushManager.getSubscription()
    .then((sub) => {
      if (!sub) return true
      const json = sub.toJSON()
      if (!json.endpoint || !json.keys || !json.keys.auth) return true
      return fetch(url, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.assign({}, target, {
          subscription: { endpoint: json.endpoint, keys: { auth: json.keys.auth } },
        })),
      }).then((res) => res.status < 500 && res.status !== 429)
    })
    .catch(() => false)
}

// The same pauses as unfollowRound in src/lib/round-notifications.ts.
const ROUND_UNFOLLOW_RETRY_DELAYS_MS = [0, 500, 1500]

function unfollowRoundOnServer(codigo) {
  return ROUND_UNFOLLOW_RETRY_DELAYS_MS.reduce((previous, delay) => previous.then((done) => done ||
    new Promise((resolve) => setTimeout(resolve, delay)).then(() => unfollowOnServer('/api/push/follow', { codigo }))),
  Promise.resolve(false))
}

// One entry per stop: a page that is reading the stops deletes only what it read, never a later stop of that round.
function rememberStoppedRound(codigo) {
  const stoppedAt = Date.now()
  const key = new URL('/__ronda-detenida', self.location.origin)
  key.searchParams.set('codigo', codigo)
  key.searchParams.set('at', String(stoppedAt))
  return caches.open(CACHE_STOPPED_ROUNDS)
    .then((cache) => cache.put(key.href, new Response(JSON.stringify({ rondaCodigo: codigo, stoppedAt }))))
    .catch(() => {})
}

function pendingUnfollowKey(follow) {
  const url = new URL('/__dejar-de-seguir', self.location.origin)
  url.searchParams.set('slug', follow.slug)
  if (follow.playerId) url.searchParams.set('playerId', follow.playerId)
  if (follow.groupId) url.searchParams.set('groupId', follow.groupId)
  return url.href
}

function followOfKey(href) {
  const params = new URL(href).searchParams
  const follow = { slug: params.get('slug') }
  if (params.get('playerId')) follow.playerId = params.get('playerId')
  if (params.get('groupId')) follow.groupId = params.get('groupId')
  return follow
}

function isTime(value) {
  return Number.isInteger(value) && value >= 0
}

// `kept` is the text of the pending entry. One that cannot be read goes without times: the server removes the follow
// whenever it was made. Once done, the entry goes only if it is still this tap's: a newer tap keeps its own.
function sendPendingUnfollow(follow, kept) {
  const key = pendingUnfollowKey(follow)
  const body = Object.assign({}, follow)
  let tap = null
  try { tap = JSON.parse(kept) } catch (_) { /* sent without times */ }
  if (tap && isTime(tap.tappedAt)) {
    body.tappedMsAgo = Math.max(0, Date.now() - tap.tappedAt)
    if (isTime(tap.sentAt)) body.sentAt = tap.sentAt
  }
  return unfollowOnServer('/api/push/follow-tournament', body)
    .then((done) => done && caches.open(CACHE_UNFOLLOWS).then((cache) =>
      cache.match(key).then((res) => res && res.text()).then((now) => now === kept && cache.delete(key))))
    .catch(() => {})
}

function unfollowTournament(follow, sentAt) {
  const kept = JSON.stringify(isTime(sentAt) ? { tappedAt: Date.now(), sentAt } : { tappedAt: Date.now() })
  return caches.open(CACHE_UNFOLLOWS)
    .then((cache) => cache.put(pendingUnfollowKey(follow), new Response(kept)))
    .catch(() => {})
    .then(() => sendPendingUnfollow(follow, kept))
}

function retryPendingUnfollows() {
  return caches.open(CACHE_UNFOLLOWS)
    .then((cache) => cache.keys().then((requests) => Promise.all(requests.map((req) =>
      cache.match(req).then((res) => res.text()).then((kept) => sendPendingUnfollow(followOfKey(req.url), kept))
        .catch(() => {})))))
    .catch(() => {})
}

function rememberStopped(message) {
  return caches.open(CACHE_STOPPED_FOLLOWS)
    .then((cache) => cache.put(pendingUnfollowKey(message.follow), new Response(JSON.stringify(message))))
    .catch(() => {})
}

function notifyClients(message) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) client.postMessage(message)
  })
}

// Click — navigate to the relevant page
self.addEventListener('notificationclick', (event) => {
  const { action } = event
  const data = event.notification.data || {}
  const url = data.url || '/'

  // "Dejar de seguir" action — dismiss + unfollow on server + tell open clients
  if (action === 'unfollow' && data.rondaCodigo) {
    event.notification.close()
    const codigo = data.rondaCodigo
    // Told after the server answers: a window drops it from its list only once no push will come. Kept first, for a page
    // that opens later; the tray is cleared again, for a push shown while it was retried.
    event.waitUntil(unfollowRoundOnServer(codigo)
      .then((ok) => (ok ? Promise.all([rememberStoppedRound(codigo), clearTag(TAG_SPECTATOR_PREFIX + codigo).catch(() => {})]) : Promise.resolve())
        .then(() => notifyClients({ type: 'UNFOLLOW_ROUND', rondaCodigo: codigo, ok }))))
    return
  }

  if (action === 'unfollow' && data.follow) {
    event.notification.close()
    const stopped = { type: 'UNFOLLOW_TOURNAMENT', follow: data.follow }
    // Kept before telling the open windows: a board that reads it on that message also takes it out. Every match or team
    // of the tournament is cleared.
    event.waitUntil(Promise.all([
      clearTag(rootOf(event.notification.tag)).catch(() => {}),
      unfollowTournament(data.follow, data.sentAt),
      rememberStopped(stopped).then(() => notifyClients(stopped)),
    ]))
    return
  }

  // Default: close and navigate
  event.notification.close()

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Try to focus an existing Golfers+ window
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url)
          return client.focus()
        }
      }
      // No existing window — open new
      return self.clients.openWindow(url)
    })
  )
})

// El servicio de push rotó la suscripción (el SO lo hace sin avisar a la app).
// Se re-suscribe con la misma VAPID key y se actualiza la fila en el servidor
// con la prueba de posesión de la vieja: los watchers sobreviven.
self.addEventListener('pushsubscriptionchange', (event) => {
  const oldSub = event.oldSubscription
  const oldJson = oldSub ? oldSub.toJSON() : null
  const key = (oldSub && oldSub.options && oldSub.options.applicationServerKey) || null
  if (!oldJson || !oldJson.endpoint || !oldJson.keys || !oldJson.keys.auth || !key) return
  event.waitUntil(
    self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      .then((next) => fetch('/api/push/resubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          old: { endpoint: oldJson.endpoint, keys: { auth: oldJson.keys.auth } },
          subscription: next.toJSON(),
        }),
      }))
      .catch(() => { /* la app re-registra al abrirse (followRound / setupPushNotifications) */ })
  )
})

// Message from client — handle local notification updates
self.addEventListener('message', (event) => {
  const { type, payload } = event.data || {}

  if (type === 'SHOW_NOTIFICATION' && payload) {
    event.waitUntil(showFromPayload(payload))
  }

  if (type === SIN_SENAL.MENSAJE_GUARDAR && payload) {
    event.waitUntil(SIN_SENAL.guardarParaSinSenal(payload, {
      origin: self.location.origin, caches, fetch: (...a) => fetch(...a),
    }))
  }

  if (type === 'CLEAR_NOTIFICATION' && payload?.tag) {
    event.waitUntil(clearTag(payload.tag))
  }
})

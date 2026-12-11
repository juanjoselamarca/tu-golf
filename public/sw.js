// Golfers+ Service Worker v5 — Persistent Round Notifications
// Supports: ongoing player notification, spectator table, push events
//
// Contrato con el servidor y el cliente: la notificación de una ronda seguida
// usa SIEMPRE el tag `golfers-spectator-<codigo>` (src/golf/notifications/
// spectator.ts). Mismo tag ⇒ el SO REEMPLAZA la notificación anterior en vez
// de apilar una nueva; `renotify: false` + `silent: true` ⇒ sin vibrar.
// El push del servidor y el mensaje local del cliente arman las opciones con
// la misma función (buildOptions) para que se comporten igual.
// Followed tournament, player or team: tags `golfers-torneo-`, `golfers-jugador-`, `golfers-equipo-`
// (src/golf/notifications/tournament-follow.ts), just as silent, with a growing `data.version`.

const CACHE_NAME = 'golfers-v5'

// Abrir el scorer sin señal (public/sw-sin-senal.js): define self.GolfersSinSenal.
// El ?h= es la huella de ese archivo (un test la exige al día): cambiarlo cambia los bytes de sw.js, y así TODO
// navegador instala el SW nuevo, aunque no compare los scripts importados.
importScripts('/sw-sin-senal.js?h=024fbb0363d1')
const SIN_SENAL = self.GolfersSinSenal
const CACHES_VIGENTES = [CACHE_NAME].concat(SIN_SENAL.CACHES)

// ── Tags for notification types ──
const TAG_PLAYER = 'golfers-player-round'
const TAG_SPECTATOR_PREFIX = 'golfers-spectator-'
const TAG_FOLLOW_PREFIXES = ['golfers-torneo-', 'golfers-jugador-', 'golfers-equipo-']
const TAG_DEFAULT = 'golfers-default'
const DEFAULT_ICON = '/icon-192.svg'

// Tags cuyo "Resultado final" ya se mostró: un push de avance que llegue
// después (carrera con un envío lento o retenido por el servicio de push) no
// debe volver a tapar el resultado. Vive en memoria del SW: si el SO lo mata,
// el `topic` del servicio de push ya colapsó los pendientes.
// Value: the final's version (null without one). A followed tournament that reopens and moves on comes with a
// higher version and is shown; without the SW memory, the version of the shown notification still rules.
const finishedTags = new Map()
const showQueues = new Map()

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
    badge: p.badge || DEFAULT_ICON,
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
  } else if (isPlayer) {
    options.actions = [{ action: 'open', title: 'Volver al scorer' }]
  }

  if (p.image) options.image = p.image
  return options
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

/** A shown notification of a followed tournament that is newer than the incoming progress push. */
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
  // One at a time per tag: two pushes in flight would both read what is shown before either shows its own.
  const shown = (showQueues.get(tag) || Promise.resolve()).then(() => showNow(p, tag))
  const settled = shown.catch(() => {})
  showQueues.set(tag, settled)
  settled.then(() => { if (showQueues.get(tag) === settled) showQueues.delete(tag) })
  return shown
}

function showNow(p, tag) {
  const finished = p.finished === true
  const version = versionOf(p)
  if (!finished && coveredByFinal(tag, version)) return Promise.resolve()
  if (finished) finishedTags.set(tag, version)
  else finishedTags.delete(tag)
  const show = (title, payload) => self.registration.showNotification(title || 'Golfers+', buildOptions(payload))
  if (finished || version == null) return show(p.title, p)
  return Promise.resolve()
    .then(() => self.registration.getNotifications({ tag }))
    .catch(() => [])
    .then((shown) => {
      const current = shown.find((n) => newerThan(n, version))
      if (!current) return show(p.title, p)
      return show(current.title, { body: current.body, tag, type: current.data.type, finished: current.data.finished, data: current.data })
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

  event.waitUntil(showFromPayload(data))
})

/**
 * "Dejar de seguir" desde la notificación con la app CERRADA: avisar a las
 * ventanas abiertas (si las hay) no alcanza — el servidor seguiría empujando.
 * El SW borra el watcher de este dispositivo con la prueba de posesión
 * (endpoint + secreto `auth` de su suscripción).
 */
function unfollowOnServer(codigo) {
  return self.registration.pushManager.getSubscription()
    .then((sub) => {
      if (!sub) return
      const json = sub.toJSON()
      if (!json.endpoint || !json.keys || !json.keys.auth) return
      return fetch('/api/push/follow', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codigo,
          subscription: { endpoint: json.endpoint, keys: { auth: json.keys.auth } },
        }),
      })
    })
    .catch(() => { /* la app lo reintenta al abrirse (cleanupFollowedRounds) */ })
}

function notifyClientsUnfollow(codigo) {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) {
      client.postMessage({ type: 'UNFOLLOW_ROUND', rondaCodigo: codigo })
    }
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
    event.waitUntil(Promise.all([
      unfollowOnServer(data.rondaCodigo),
      notifyClientsUnfollow(data.rondaCodigo),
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
    finishedTags.delete(payload.tag)
    event.waitUntil(
      self.registration.getNotifications({ tag: payload.tag }).then((notifications) => {
        notifications.forEach((n) => n.close())
      })
    )
  }
})

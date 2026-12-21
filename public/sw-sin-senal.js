// Golfers+ — abrir el scorer SIN SEÑAL (LB Open 10-dic-2026).
//
// En la cancha el navegador descarta la pestaña (pantalla bloqueada, cambio de app). Si el anotador la reabre donde
// no hay señal, sin esto ve la página de error del navegador y no puede seguir anotando, aunque sus golpes pendientes
// estén guardados en el teléfono (cola de `useGrupoScoreSave`). Los datos de la ronda ya tienen su copia local
// (`saveScorerGrupoSnapshot`); lo que faltaba era la página y su JavaScript.
//
// Estrategia conservadora (lo carga sw.js con importScripts; los tests lo cargan en un sandbox):
// - Navegación a un scorer (`RUTAS_SIN_SENAL`): primero la red, SIEMPRE. La copia guardada se usa solo si la red
//   falla (sin señal), responde 5xx o no contesta en `PLAZO_RED_MS` (señal que no alcanza). Con red, un deploy nuevo
//   se sirve nuevo. Cada respuesta buena (200, del mismo origen, HTML, sin redirección) reemplaza la copia.
// - `/_next/static/*`: archivos inmutables (el nombre lleva el hash del contenido) → primero el caché.
// - Todo lo demás (otras páginas, `/api/*`, POST, otros dominios, RSC): el SW no se mete; va a la red como siempre.
// - La página avisa (mensaje `GUARDAR_PARA_SIN_SENAL`, `src/lib/pwa/sin-senal.ts`) qué scorer abrió y qué archivos
//   cargó: así queda guardado aunque se haya llegado navegando dentro de la app (sin pedir el HTML al SW).
;(function (scope) {
  var VERSION = 'v1'
  var CACHE_PAGINAS = 'golfers-sin-senal-paginas-' + VERSION
  var CACHE_ESTATICOS = 'golfers-sin-senal-estaticos-' + VERSION
  /** Más que esto y se poda lo que la página actual no usa (deploys viejos). */
  var MAX_ESTATICOS = 600
  /** Señal que no alcanza: pasado este plazo, si hay copia guardada, se abre la copia. */
  var PLAZO_RED_MS = 8000
  /** Una copia del HTML más nueva que esto no se vuelve a pedir al montar el scorer (la navegación con red la renueva). */
  var RENOVAR_COPIA_MS = 30 * 60 * 1000
  /** Las únicas páginas que se guardan: los scorers de ronda libre (los grupos de un torneo juegan como ronda libre). */
  var RUTAS_SIN_SENAL = [
    /^\/ronda-libre\/[A-Za-z0-9]+\/score-grupo\/?$/,
    /^\/ronda-libre\/[A-Za-z0-9]+\/score\/?$/,
  ]
  var PREFIJO_ESTATICOS = '/_next/static/'

  function rutaSinSenal(pathname) {
    for (var i = 0; i < RUTAS_SIN_SENAL.length; i++) if (RUTAS_SIN_SENAL[i].test(pathname)) return true
    return false
  }

  /** Qué hace el SW con un pedido: 'pagina' (red primero), 'estatico' (caché primero) o null (no se mete). */
  function estrategia(req, origin) {
    if (req.method !== 'GET') return null
    var url = new URL(req.url)
    if (url.origin !== origin) return null
    if (url.pathname.indexOf('/api/') === 0) return null
    if (url.pathname.indexOf(PREFIJO_ESTATICOS) === 0) return 'estatico'
    if (req.mode === 'navigate' && rutaSinSenal(url.pathname)) return 'pagina'
    return null
  }

  /** La copia de una página va por ruta, sin query ni hash (un `?` distinto no duplica ni esconde la copia). */
  function clavePagina(href, origin) {
    var url = new URL(href, origin)
    return url.origin + url.pathname
  }

  function esPaginaGuardable(res) {
    if (!res || res.status !== 200 || res.type !== 'basic' || res.redirected) return false
    var tipo = (res.headers && res.headers.get('content-type')) || ''
    return tipo.indexOf('text/html') !== -1
  }

  function esEstaticoGuardable(res) {
    return !!res && res.status === 200 && res.type === 'basic'
  }

  /**
   * Red primero. La copia solo si la red falla, da 5xx o no contesta a tiempo (y solo si hay copia: sin copia se
   * espera a la red y su error, como sin SW).
   */
  function responderPagina(req, deps) {
    var clave = clavePagina(req.url, deps.origin)
    var copia = function () { return deps.caches.open(CACHE_PAGINAS).then(function (c) { return c.match(clave) }) }
    return new Promise(function (resolve, reject) {
      var resuelto = false
      var entregar = function (res) { if (!resuelto) { resuelto = true; resolve(res) } }
      var conCopia = function (siNoHay) {
        return copia().then(function (c) {
          if (resuelto) return
          if (c) entregar(c)
          else siNoHay()
        }, function () { if (!resuelto) siNoHay() })
      }
      var plazo = deps.setTimeout(function () { conCopia(function () { /* sin copia: se sigue esperando a la red */ }) }, PLAZO_RED_MS)
      deps.fetch(req).then(function (res) {
        deps.clearTimeout(plazo)
        if (esPaginaGuardable(res)) {
          var paraGuardar = res.clone()
          deps.waitUntil(deps.caches.open(CACHE_PAGINAS).then(function (c) { return c.put(clave, paraGuardar) }).catch(function () {}))
        }
        if (res.status >= 500) conCopia(function () { entregar(res) })
        else entregar(res)
      }, function (err) {
        deps.clearTimeout(plazo)
        conCopia(function () { if (!resuelto) { resuelto = true; reject(err) } })
      })
    })
  }

  /** Caché primero: los archivos de `/_next/static/` no cambian nunca (el nombre lleva el hash). */
  function responderEstatico(req, deps) {
    return deps.caches.open(CACHE_ESTATICOS).then(function (c) {
      // Sin la query (p. ej. ?dpl= de Vercel): el nombre lleva el hash, mismo archivo. Igual que la validación por ruta.
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit
        return deps.fetch(req).then(function (res) {
          if (esEstaticoGuardable(res)) {
            var paraGuardar = res.clone()
            deps.waitUntil(c.put(req, paraGuardar).catch(function () {}))
          }
          return res
        })
      })
    }, function () { return deps.fetch(req) })
  }

  /** Handler del evento `fetch`: si no le toca, no llama a respondWith (el navegador sigue como sin SW). */
  function alPedir(event, deps) {
    var tipo = estrategia(event.request, deps.origin)
    if (!tipo) return
    var d = {
      origin: deps.origin, caches: deps.caches, fetch: deps.fetch, setTimeout: deps.setTimeout,
      clearTimeout: deps.clearTimeout, waitUntil: function (p) { event.waitUntil(p) },
    }
    event.respondWith(tipo === 'pagina' ? responderPagina(event.request, d) : responderEstatico(event.request, d))
  }

  /**
   * Se borran los archivos de deploys viejos que la página actual ya no usa, solo si son demasiados. Resuelve true si
   * podó (entonces hay que revisar las copias de páginas: `limpiarCopiasIncompletas`).
   */
  function podarEstaticos(cache, enUso) {
    return cache.keys().then(function (keys) {
      if (keys.length <= MAX_ESTATICOS) return false
      return Promise.all(keys.filter(function (k) { return !enUso[k.url] }).map(function (k) { return cache.delete(k) }))
        .then(function () { return true })
    })
  }

  /**
   * Los .js y .css de `/_next/static/` que pide el HTML de una copia (por ruta: el nombre lleva el hash). Sin los
   * `<script noModule>`: un navegador moderno nunca los descarga, y exigirlos borraría copias que abren bien.
   */
  function estaticosDelHtml(html) {
    var etiquetas = /<(?:script|link)\b[^>]*>/gi
    var ruta = /\b(?:src|href)="(\/_next\/static\/[^"?#]+\.(?:js|css))(?:[?#][^"]*)?"/
    var rutas = []
    var t
    while ((t = etiquetas.exec(html)) !== null) {
      if (/\bnomodule\b/i.test(t[0])) continue
      var m = ruta.exec(t[0])
      if (m && rutas.indexOf(m[1]) === -1) rutas.push(m[1])
    }
    return rutas
  }

  /**
   * Tras una poda, borra solo las copias de páginas a las que les falta algún script o estilo: una copia sin sus
   * archivos abre en blanco (sin copia, al menos el navegador dice que no hay señal). Las que tienen todo se quedan:
   * el scorer de la otra ronda del día (Ryder 1-9 y Padre-Hijo 10-18) sigue abriendo sin señal.
   */
  function limpiarCopiasIncompletas(deps) {
    return Promise.all([deps.caches.open(CACHE_PAGINAS), deps.caches.open(CACHE_ESTATICOS)]).then(function (cs) {
      var paginas = cs[0]
      var estaticos = cs[1]
      return estaticos.keys().then(function (ks) {
        var guardados = {}
        ks.forEach(function (k) { guardados[new URL(k.url).pathname] = true })
        return paginas.keys().then(function (pks) {
          return Promise.all(pks.map(function (k) {
            return paginas.match(k).then(function (copia) {
              if (!copia) return
              return copia.text().then(function (html) {
                var falta = estaticosDelHtml(html).some(function (ruta) { return !guardados[ruta] })
                if (falta) return paginas.delete(k)
              })
            }).catch(function () { return paginas.delete(k) })
          }))
        })
      })
    })
  }

  /**
   * ¿Hay que volver a pedir el HTML? Sí sin copia, con copia sin fecha o más vieja que `RENOVAR_COPIA_MS`. Cada
   * pedido es un render del servidor con lecturas a la base: no se repite en cada montaje del scorer.
   */
  function hayQueRenovarCopia(copia, ahora) {
    if (!copia) return true
    var fecha = Date.parse((copia.headers && copia.headers.get('date')) || '')
    return Number.isNaN(fecha) || ahora - fecha > RENOVAR_COPIA_MS
  }

  /**
   * Mensaje de la página: `{ url, recursos, pagina }`. Guarda los `/_next/static/` que la página cargó y, EN
   * PARALELO, con `pagina` vuelve a pedir el HTML del scorer si la copia falta o es vieja (`hayQueRenovarCopia`). Si
   * se podaron archivos, después se renueva la copia de esta página (podría ser de un deploy anterior) y se borran las
   * copias que quedaron sin sus archivos. Nunca rechaza (sin señal no hay nada que guardar).
   */
  function guardarParaSinSenal(datos, deps) {
    var origin = deps.origin
    if (!datos || typeof datos.url !== 'string') return Promise.resolve()
    var url
    try { url = new URL(datos.url, origin) } catch (e) { return Promise.resolve() }
    if (url.origin !== origin || !rutaSinSenal(url.pathname)) return Promise.resolve()
    var enUso = {}
    var recursos = []
    var lista = Array.isArray(datos.recursos) ? datos.recursos : []
    for (var i = 0; i < lista.length && recursos.length < MAX_ESTATICOS; i++) {
      var r
      try { r = new URL(lista[i], origin) } catch (e) { continue }
      if (r.origin !== origin || r.pathname.indexOf(PREFIJO_ESTATICOS) !== 0 || enUso[r.href]) continue
      enUso[r.href] = true
      recursos.push(r.href)
    }
    var clave = clavePagina(url.href, origin)
    var nada = function () {}
    var renovarCopia = function (siempre) {
      return deps.caches.open(CACHE_PAGINAS).then(function (c) {
        return c.match(clave).then(function (copia) {
          if (!siempre && !hayQueRenovarCopia(copia, deps.ahora ? deps.ahora() : Date.now())) return
          return deps.fetch(url.origin + url.pathname, { credentials: 'same-origin' }).then(function (res) {
            if (esPaginaGuardable(res)) return c.put(clave, res)
          })
        })
      }).then(nada, nada)
    }
    var estaticos = deps.caches.open(CACHE_ESTATICOS).then(function (c) {
      return Promise.all(recursos.map(function (href) {
        return c.match(href, { ignoreSearch: true }).then(function (hit) {
          if (hit) return
          return deps.fetch(href, { credentials: 'same-origin' }).then(function (res) {
            if (esEstaticoGuardable(res)) return c.put(href, res)
          })
        }).catch(nada)
      })).then(function () { return podarEstaticos(c, enUso) })
    }).then(null, function () { return false })
    var pagina = datos.pagina ? renovarCopia(false) : Promise.resolve()
    return Promise.all([estaticos, pagina]).then(function (res) {
      if (!res[0]) return
      return renovarCopia(true).then(function () { return limpiarCopiasIncompletas(deps) })
    }).then(nada, nada)
  }

  scope.GolfersSinSenal = {
    CACHES: [CACHE_PAGINAS, CACHE_ESTATICOS],
    MENSAJE_GUARDAR: 'GUARDAR_PARA_SIN_SENAL',
    PLAZO_RED_MS: PLAZO_RED_MS,
    MAX_ESTATICOS: MAX_ESTATICOS,
    RENOVAR_COPIA_MS: RENOVAR_COPIA_MS,
    rutaSinSenal: rutaSinSenal,
    estrategia: estrategia,
    clavePagina: clavePagina,
    alPedir: alPedir,
    guardarParaSinSenal: guardarParaSinSenal,
    estaticosDelHtml: estaticosDelHtml,
  }
})(self)

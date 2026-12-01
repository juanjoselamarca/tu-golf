/**
 * Abrir el scorer SIN SEÑAL (public/sw-sin-senal.js, LB Open 10-dic-2026): estrategia del service worker.
 *
 * - Solo los scorers de ronda libre (navegación) y `/_next/static/*`; el resto (API, POST, otras páginas, RSC, otros
 *   dominios) el SW no lo toca.
 * - Página: red primero SIEMPRE (un deploy nuevo se sirve nuevo); la copia solo si la red falla, da 5xx o no contesta a
 *   tiempo. Solo se guarda un 200 HTML del mismo origen sin redirección.
 * - Estáticos: caché primero; solo se guardan los 200.
 * - El mensaje de la página guarda el scorer y sus archivos, y poda los de deploys viejos.
 * - sw.js: `activate` borra los cachés viejos y deja los vigentes de sin señal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { MENSAJE_GUARDAR_PARA_SIN_SENAL, recursosEstaticosCargados } from '@/lib/pwa/sin-senal'

const ORIGIN = 'https://golfersplus.vercel.app'
const SCORER = `${ORIGIN}/ronda-libre/ABC123/score-grupo`

interface FakeRes {
  status: number; type: string; redirected: boolean; cuerpo: string
  headers: { get: (k: string) => string | null }
  clone: () => FakeRes
  text: () => Promise<string>
}
function res(cuerpo: string, o: Partial<{ status: number; type: string; redirected: boolean; tipo: string; fecha: string }> = {}): FakeRes {
  const r: FakeRes = {
    status: o.status ?? 200, type: o.type ?? 'basic', redirected: o.redirected ?? false, cuerpo,
    headers: { get: (k: string) => (k.toLowerCase() === 'content-type' ? (o.tipo ?? 'text/html; charset=utf-8') : k.toLowerCase() === 'date' ? (o.fecha ?? null) : null) },
    clone: () => ({ ...r }),
    text: async () => cuerpo,
  }
  return r
}

const claveDe = (k: unknown) => (typeof k === 'string' ? k : (k as { url: string }).url)
function fakeCaches() {
  const almacen = new Map<string, Map<string, FakeRes>>()
  const abrir = (nombre: string) => {
    if (!almacen.has(nombre)) almacen.set(nombre, new Map())
    const m = almacen.get(nombre)!
    return {
      match: async (k: unknown, o?: { ignoreSearch?: boolean }) => {
        if (!o?.ignoreSearch) return m.get(claveDe(k))
        const sinQuery = (u: string) => u.split('?')[0]
        const buscada = sinQuery(claveDe(k))
        return [...m.entries()].find(([u]) => sinQuery(u) === buscada)?.[1]
      },
      put: async (k: unknown, v: FakeRes) => { m.set(claveDe(k), v) },
      keys: async () => [...m.keys()].map(url => ({ url })),
      delete: async (k: unknown) => m.delete(claveDe(k)),
    }
  }
  return {
    almacen,
    open: async (n: string) => abrir(n),
    keys: async () => [...almacen.keys()],
    delete: async (n: string) => almacen.delete(n),
  }
}

type Modulo = {
  CACHES: string[]; MENSAJE_GUARDAR: string; PLAZO_RED_MS: number; MAX_ESTATICOS: number; RENOVAR_COPIA_MS: number
  estrategia: (req: unknown, origin: string) => string | null
  alPedir: (event: unknown, deps: unknown) => void
  guardarParaSinSenal: (datos: unknown, deps: unknown) => Promise<void>
  estaticosDelHtml: (html: string) => string[]
}
function cargarModulo(): Modulo {
  const self: Record<string, unknown> = {}
  vm.runInNewContext(readFileSync(path.resolve(process.cwd(), 'public/sw-sin-senal.js'), 'utf8'), { self, URL, Promise })
  return self.GolfersSinSenal as Modulo
}

const req = (url: string, o: Partial<{ method: string; mode: string }> = {}) => ({ url, method: o.method ?? 'GET', mode: o.mode ?? 'navigate' })

let sw: Modulo
let caches: ReturnType<typeof fakeCaches>
let fetch: ReturnType<typeof vi.fn>
const [CACHE_PAGINAS, CACHE_ESTATICOS] = (() => cargarModulo().CACHES)()

/** Despacha un `fetch` al handler: devuelve la promesa de respondWith (o null si el SW no se mete) y lo de waitUntil. */
function pedir(r: ReturnType<typeof req>) {
  let respuesta: Promise<FakeRes> | null = null
  const esperas: Promise<unknown>[] = []
  sw.alPedir(
    { request: r, respondWith: (p: Promise<FakeRes>) => { respuesta = p }, waitUntil: (p: Promise<unknown>) => esperas.push(p) },
    { origin: ORIGIN, caches, fetch, setTimeout, clearTimeout },
  )
  return { respuesta: respuesta as Promise<FakeRes> | null, esperas: () => Promise.all(esperas) }
}
async function guardada(nombre: string, url: string) { return (await caches.open(nombre)).match(url) }

beforeEach(() => {
  sw = cargarModulo()
  caches = fakeCaches()
  fetch = vi.fn()
})
afterEach(() => { vi.useRealTimers() })

describe('estrategia: el SW solo se mete con los scorers y los estáticos', () => {
  it.each([
    [SCORER, {}, 'pagina'],
    [`${ORIGIN}/ronda-libre/ABC123/score`, {}, 'pagina'],
    [`${SCORER}?hoyo=3`, {}, 'pagina'],
    [`${ORIGIN}/_next/static/chunks/app-abc.js`, { mode: 'no-cors' }, 'estatico'],
    [`${ORIGIN}/dashboard`, {}, null],
    [`${ORIGIN}/ronda-libre/ABC123`, {}, null],
    [`${ORIGIN}/torneo/lb-open/score`, {}, null],
    [`${ORIGIN}/api/ronda-libre/ABC123`, { mode: 'cors' }, null],
    [`${ORIGIN}/api/ronda-libre/ABC123/score-grupo`, {}, null],
    [SCORER, { mode: 'cors' }, null], // RSC / fetch de datos: va a la red como siempre
    [SCORER, { method: 'POST' }, null],
    [`https://hoswfwhvcgqlqdmzpnce.supabase.co/rest/v1/rondas_libres`, { mode: 'cors' }, null],
    [`https://otro.dominio/_next/static/x.js`, { mode: 'no-cors' }, null],
  ])('%s %o → %s', (url, o, esperado) => {
    expect(sw.estrategia(req(url, o), ORIGIN)).toBe(esperado)
  })

  it('lo que no le toca: no llama a respondWith (el navegador sigue como sin SW)', () => {
    expect(pedir(req(`${ORIGIN}/api/x`, { mode: 'cors' })).respuesta).toBeNull()
    expect(pedir(req(`${ORIGIN}/dashboard`)).respuesta).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('página del scorer: red primero, copia solo sin red', () => {
  it('con red responde la red y guarda la copia (por ruta, sin query)', async () => {
    fetch.mockResolvedValue(res('v1'))
    const p = pedir(req(`${SCORER}?x=1`))
    expect((await p.respuesta!).cuerpo).toBe('v1')
    await p.esperas()
    expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe('v1')
  })

  it('un deploy nuevo con red se sirve nuevo (la copia vieja no gana) y reemplaza la copia', async () => {
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('viejo'))
    fetch.mockResolvedValue(res('nuevo'))
    const p = pedir(req(SCORER))
    expect((await p.respuesta!).cuerpo).toBe('nuevo')
    await p.esperas()
    expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe('nuevo')
  })

  it('sin red y con copia: la copia', async () => {
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('copia'))
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    expect((await pedir(req(SCORER)).respuesta!).cuerpo).toBe('copia')
  })

  it('sin red y sin copia: el error de la red (como sin SW)', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(pedir(req(SCORER)).respuesta!).rejects.toThrow('Failed to fetch')
  })

  it('5xx: la copia si hay; si no, el 5xx', async () => {
    fetch.mockResolvedValue(res('caído', { status: 503 }))
    expect((await pedir(req(SCORER)).respuesta!).status).toBe(503)
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('copia'))
    expect((await pedir(req(SCORER)).respuesta!).cuerpo).toBe('copia')
  })

  it.each([
    ['redirigida al login', res('login', { redirected: true })],
    ['opaqueredirect', res('', { type: 'opaqueredirect', status: 0 })],
    ['404', res('no', { status: 404 })],
    ['500', res('error', { status: 500 })],
    ['no HTML', res('{}', { tipo: 'application/json' })],
  ])('no guarda una respuesta %s', async (_n, r) => {
    fetch.mockResolvedValue(r)
    const p = pedir(req(SCORER))
    await p.respuesta
    await p.esperas()
    expect(await guardada(CACHE_PAGINAS, SCORER)).toBeUndefined()
  })

  it('señal que no alcanza: pasado el plazo abre la copia; la respuesta tardía igual reemplaza la copia', async () => {
    vi.useFakeTimers()
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('copia'))
    let llegar!: (r: FakeRes) => void
    fetch.mockReturnValue(new Promise<FakeRes>(r => { llegar = r }))
    const p = pedir(req(SCORER))
    await vi.advanceTimersByTimeAsync(sw.PLAZO_RED_MS - 1)
    let entregada: FakeRes | null = null
    void p.respuesta!.then(r => { entregada = r })
    await vi.advanceTimersByTimeAsync(0)
    expect(entregada).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(entregada!.cuerpo).toBe('copia')
    llegar(res('tarde'))
    await vi.advanceTimersByTimeAsync(0)
    await p.esperas()
    expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe('tarde')
  })

  it('pasado el plazo sin copia, sigue esperando a la red', async () => {
    vi.useFakeTimers()
    let llegar!: (r: FakeRes) => void
    fetch.mockReturnValue(new Promise<FakeRes>(r => { llegar = r }))
    const p = pedir(req(SCORER))
    await vi.advanceTimersByTimeAsync(sw.PLAZO_RED_MS * 3)
    llegar(res('lenta'))
    expect((await p.respuesta!).cuerpo).toBe('lenta')
  })
})

describe('estáticos: caché primero', () => {
  const JS = `${ORIGIN}/_next/static/chunks/app-abc.js`
  it('en caché: no va a la red', async () => {
    await (await caches.open(CACHE_ESTATICOS)).put(JS, res('js', { tipo: 'application/javascript' }))
    expect((await pedir(req(JS, { mode: 'no-cors' })).respuesta!).cuerpo).toBe('js')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('sin caché: la red, y guarda solo un 200', async () => {
    fetch.mockResolvedValueOnce(res('js', { tipo: 'application/javascript' }))
    const p = pedir(req(JS, { mode: 'no-cors' }))
    expect((await p.respuesta!).cuerpo).toBe('js')
    await p.esperas()
    expect(await guardada(CACHE_ESTATICOS, JS)).toBeDefined()
    const OTRO = `${ORIGIN}/_next/static/chunks/no-existe.js`
    fetch.mockResolvedValueOnce(res('404', { status: 404 }))
    const q = pedir(req(OTRO, { mode: 'no-cors' }))
    await q.respuesta
    await q.esperas()
    expect(await guardada(CACHE_ESTATICOS, OTRO)).toBeUndefined()
  })
})

describe('mensaje de la página: guardar el scorer para sin señal', () => {
  const AHORA = Date.parse('2026-12-10T12:00:00Z')
  const deps = () => ({ origin: ORIGIN, caches, fetch, ahora: () => AHORA })

  it('el contrato del mensaje es el mismo en la página y en el SW', () => {
    expect(sw.MENSAJE_GUARDAR).toBe(MENSAJE_GUARDAR_PARA_SIN_SENAL)
  })

  it('guarda la página y solo los /_next/static del mismo origen', async () => {
    fetch.mockImplementation(async (u: string) => res(u.includes('_next') ? 'js' : 'html', { tipo: u.includes('_next') ? 'text/javascript' : 'text/html' }))
    await sw.guardarParaSinSenal({
      url: '/ronda-libre/ABC123/score-grupo', pagina: true,
      recursos: [`${ORIGIN}/_next/static/a.js`, '/_next/static/b.css', `${ORIGIN}/api/x`, 'https://cdn.otro/_next/static/c.js', `${ORIGIN}/icon.svg`],
    }, deps())
    expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe('html')
    const est = [...caches.almacen.get(CACHE_ESTATICOS)!.keys()].sort()
    expect(est).toEqual([`${ORIGIN}/_next/static/a.js`, `${ORIGIN}/_next/static/b.css`])
  })

  it('sin `pagina` no vuelve a pedir el HTML; lo ya guardado no se vuelve a pedir', async () => {
    await (await caches.open(CACHE_ESTATICOS)).put(`${ORIGIN}/_next/static/a.js`, res('js'))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: false, recursos: ['/_next/static/a.js'] }, deps())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('una ruta que no es scorer (u otro origen) no guarda nada', async () => {
    await sw.guardarParaSinSenal({ url: '/perfil', pagina: true, recursos: ['/_next/static/a.js'] }, deps())
    await sw.guardarParaSinSenal({ url: 'https://otro.cl/ronda-libre/ABC123/score-grupo', pagina: true, recursos: [] }, deps())
    await sw.guardarParaSinSenal(null, deps())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('sin red no rechaza', async () => {
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score', pagina: true, recursos: ['/_next/static/a.js'] }, deps())).resolves.toBeUndefined()
  })

  it('con demasiados archivos, poda los de deploys viejos y deja los que usa la página', async () => {
    const c = await caches.open(CACHE_ESTATICOS)
    for (let i = 0; i < sw.MAX_ESTATICOS; i++) await c.put(`${ORIGIN}/_next/static/viejo-${i}.js`, res('v'))
    fetch.mockResolvedValue(res('js'))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: false, recursos: ['/_next/static/viejo-0.js', '/_next/static/nuevo.js'] }, deps())
    const quedan = [...caches.almacen.get(CACHE_ESTATICOS)!.keys()].sort()
    expect(quedan).toEqual([`${ORIGIN}/_next/static/nuevo.js`, `${ORIGIN}/_next/static/viejo-0.js`])
  })

  /** HTML de un scorer que pide estos archivos (con la query de deploy que agrega Vercel). */
  const htmlCon = (...js: string[]) => js.map(j => `<script src="/_next/static/chunks/${j}?dpl=dpl_1" async=""></script>`).join('')
  async function llenarConViejos() {
    const c = await caches.open(CACHE_ESTATICOS)
    for (let i = 0; i < sw.MAX_ESTATICOS; i++) await c.put(`${ORIGIN}/_next/static/viejo-${i}.js`, res('v'))
    return c
  }

  it('al podar, la copia de OTRO scorer con todos sus archivos se queda (Ryder y Padre-Hijo el mismo día)', async () => {
    const otro = `${ORIGIN}/ronda-libre/XYZ789/score-grupo`
    const p = await caches.open(CACHE_PAGINAS)
    await p.put(otro, res(htmlCon('comun.js')))
    await llenarConViejos()
    fetch.mockImplementation(async (u: string) => res(u.includes('_next') ? 'js' : htmlCon('comun.js'), { tipo: u.includes('_next') ? 'text/javascript' : 'text/html' }))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: false, recursos: ['/_next/static/chunks/comun.js?dpl=dpl_1'] }, deps())
    expect([...caches.almacen.get(CACHE_PAGINAS)!.keys()].sort()).toEqual([SCORER, otro].sort())
  })

  it('al podar, borra la copia que quedó sin un archivo y renueva la de esta página', async () => {
    const p = await caches.open(CACHE_PAGINAS)
    await p.put(`${ORIGIN}/ronda-libre/ABC123/score`, res(htmlCon('viejo-1.js')))
    await p.put(SCORER, res('vieja', { fecha: new Date(AHORA).toUTCString() }))
    await llenarConViejos()
    fetch.mockImplementation(async (u: string) => res(u.includes('_next') ? 'js' : htmlCon('nuevo.js'), { tipo: u.includes('_next') ? 'text/javascript' : 'text/html' }))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: false, recursos: ['/_next/static/chunks/nuevo.js'] }, deps())
    expect([...caches.almacen.get(CACHE_PAGINAS)!.keys()]).toEqual([SCORER])
    expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe(htmlCon('nuevo.js'))
  })

  it('al podar sin señal, la copia de esta página de un deploy anterior (sin sus archivos) se borra', async () => {
    const p = await caches.open(CACHE_PAGINAS)
    await p.put(SCORER, res(htmlCon('viejo-2.js'), { fecha: new Date(AHORA).toUTCString() }))
    const c = await llenarConViejos()
    await c.put(`${ORIGIN}/_next/static/chunks/nuevo.js`, res('js'))
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: false, recursos: ['/_next/static/chunks/nuevo.js'] }, deps())
    expect(await guardada(CACHE_PAGINAS, SCORER)).toBeUndefined()
  })

  it('el HTML se pide en paralelo con los archivos: un archivo que no contesta no deja la página sin copia', async () => {
    fetch.mockImplementation((u: string) => (u.includes('_next') ? new Promise(() => {}) : Promise.resolve(res('html'))))
    void sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: true, recursos: ['/_next/static/chunks/colgado.js'] }, deps())
    await vi.waitFor(async () => expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe('html'))
  })

  it('un estático guardado con otra query de deploy (?dpl=) se sirve igual sin señal', async () => {
    await (await caches.open(CACHE_ESTATICOS)).put(`${ORIGIN}/_next/static/chunks/x.js?dpl=B`, res('js'))
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    const { respuesta } = pedir(req(`${ORIGIN}/_next/static/chunks/x.js?dpl=A`, { mode: 'no-cors' }))
    expect((await respuesta)?.cuerpo).toBe('js')
  })

  it('estaticosDelHtml: scripts y estilos por ruta (sin query), sin repetir; fuentes, imágenes y noModule no', () => {
    const html = '<script src="/_next/static/immutable/chunks/0c0hxoamwjsbw.js" noModule=""></script>' + '<link rel="stylesheet" href="/_next/static/css/a.css?dpl=x" data-precedence="next"/>'
      + '<script src="/_next/static/chunks/b.js?dpl=x" async=""></script><script src="/_next/static/chunks/b.js?dpl=x"></script>'
      + '<link rel="preload" href="/_next/static/media/f.woff2" as="font"/><script src="https://cdn.otro/x.js"></script>'
    expect(sw.estaticosDelHtml(html)).toEqual(['/_next/static/css/a.css', '/_next/static/chunks/b.js'])
  })

  it('una copia reciente no se vuelve a pedir al montar el scorer (cada pedido es un render del servidor)', async () => {
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('reciente', { fecha: new Date(AHORA - 60_000).toUTCString() }))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: true, recursos: [] }, deps())
    expect(fetch).not.toHaveBeenCalled()
  })

  it('una copia vieja o sin fecha sí se renueva', async () => {
    fetch.mockResolvedValue(res('nueva'))
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('vieja', { fecha: new Date(AHORA - sw.RENOVAR_COPIA_MS - 1000).toUTCString() }))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: true, recursos: [] }, deps())
    expect((await guardada(CACHE_PAGINAS, SCORER))?.cuerpo).toBe('nueva')
    await (await caches.open(CACHE_PAGINAS)).put(SCORER, res('sin fecha'))
    await sw.guardarParaSinSenal({ url: '/ronda-libre/ABC123/score-grupo', pagina: true, recursos: [] }, deps())
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('sw.js: activate deja los cachés vigentes de sin señal y borra los viejos', () => {
  it('borra golfers-v4 y un sin-señal de otra versión; deja los vigentes', async () => {
    const listeners = new Map<string, (e: unknown) => void>()
    const self: Record<string, unknown> = {
      addEventListener: (t: string, fn: (e: unknown) => void) => listeners.set(t, fn),
      skipWaiting: vi.fn(), clients: { claim: vi.fn() }, location: { origin: ORIGIN },
    }
    const sandbox: Record<string, unknown> = { self, caches, URL, Promise, Set, Date, JSON, fetch }
    sandbox.importScripts = () => vm.runInContext(readFileSync(path.resolve(process.cwd(), 'public/sw-sin-senal.js'), 'utf8'), sandbox)
    vm.runInNewContext(readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8'), sandbox)
    for (const n of ['golfers-v4', 'golfers-sin-senal-paginas-v0', CACHE_PAGINAS, CACHE_ESTATICOS]) await caches.open(n)
    const esperas: Promise<unknown>[] = []
    listeners.get('activate')!({ waitUntil: (p: Promise<unknown>) => esperas.push(p) })
    await Promise.all(esperas)
    expect((await caches.keys()).sort()).toEqual([CACHE_ESTATICOS, CACHE_PAGINAS].sort())
    expect(listeners.has('fetch')).toBe(true)
  })
})

describe('recursosEstaticosCargados (página)', () => {
  it('junta los /_next/static del mismo origen de performance, scripts y links, sin repetir', () => {
    document.head.innerHTML = '<script src="/_next/static/chunks/a.js"></script><link rel="stylesheet" href="/_next/static/css/b.css"><link rel="icon" href="/icon.svg"><script src="https://otro.cl/_next/static/x.js"></script>'
    const o = location.origin
    const perf = { getEntriesByType: () => [{ name: `${o}/_next/static/chunks/a.js` }, { name: `${o}/_next/static/media/f.woff2` }, { name: `${o}/api/x` }] } as unknown as Performance
    expect(recursosEstaticosCargados(document, perf).sort()).toEqual([
      `${o}/_next/static/chunks/a.js`, `${o}/_next/static/css/b.css`, `${o}/_next/static/media/f.woff2`,
    ])
  })
})

describe('sw.js importa sw-sin-senal.js con su huella al día', () => {
  it('el ?h= de importScripts es el sha256 (12) de sw-sin-senal.js: cambiar uno sin el otro no actualiza el SW en todos los navegadores', async () => {
    const { createHash } = await import('node:crypto')
    const fuente = readFileSync(path.resolve(process.cwd(), 'public/sw-sin-senal.js'), 'utf8').replace(/\r\n/g, '\n')
    const huella = createHash('sha256').update(fuente).digest('hex').slice(0, 12)
    const sw = readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8')
    expect(sw).toContain(`importScripts('/sw-sin-senal.js?h=${huella}')`)
  })
})

import { test, expect, type Browser, type Page } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createEphemeralUser, deleteEphemeralUser } from './helpers/ronda-fixture'
import {
  createIndividualTournamentFixture, createLegacyTournamentFixture, tarjeta,
  type IndividualPlayerSpec, type LegacyPlayerSpec,
} from './helpers/tournament-individual-fixture'

/**
 * Leaderboard individual en vivo (`/torneo/[slug]/en-vivo`): en reposo, sin deslizar, todo cabe en la caja a 390, 375,
 * 360 y 320 px. Con sesión un torneo neto suma HCP y Neto, y la tabla medía más que su caja: THRU quedaba cortada
 * sin ninguna señal de que había que deslizar (medido en el PR #1174). Además: el HCP nunca se pierde (columna o
 * línea bajo el nombre), ningún nombre se parte dentro de una palabra, y en oscuro el encabezado y la fila líder
 * pasan AA con el fondo compositado.
 *
 * Solo contra la app local y la base de pruebas (`scripts/test-db/e2e-local.mjs`). Crea 3 torneos (límite 5/h).
 * Capturas en `.claude/capturas-thru-en-vivo/<ETAPA>-…png` (env `CAPTURA_ETAPA`, default «despues»).
 * `E2E_THRU_FIXTURE=<archivo>`: reutiliza los torneos anotados ahí (o los anota al crearlos) y no los borra; sirve
 * para sacar el «antes» y el «después» sobre los mismos datos sin pasar el límite.
 */
const DIR = join(process.cwd(), '.claude', 'capturas-thru-en-vivo')
const ETAPA = process.env.CAPTURA_ETAPA ?? 'despues'
const FIXTURE = process.env.E2E_THRU_FIXTURE
// 480: tablet o teléfono apaisado, caja entre 420 y 640 (Cat en columna, todo en compacto).
const ANCHOS = [480, 390, 375, 360, 320] as const

// Peor caso realista: nombres largos con apellido que no se parte, empate, HCP de dos cifras y uno plus («+2»), uno
// sobre par, uno a mitad de ronda (THRU 9) y uno sin empezar. «HCP —» (sin hándicap) lo cubre el test unitario: el
// camino legacy del motor lo trae como 0 (`indiceDe` en build-from-legacy.ts), no como nulo.
const NOMBRES = ['Juan José Lamarca Pérez', 'Alberto Chadwick Sr.', 'Cristián Ross', 'María de los Ángeles Soto', 'Pedro de la Maza', 'Tomás Sim Lamarca', 'Jugador 7', 'Jugador 8']
const TARJETAS = [tarjeta(18, 4, 0), tarjeta(18, 4, 6), tarjeta(18, 4, 6), tarjeta(18, 5, 3), tarjeta(18, 6, 0), tarjeta(9, 4, 2), {}, {}]
// Dos sin empezar (7.º y 8.º): una fila impar y una par, para medir el contraste en las dos.
const INDICES = [4, 12.4, 12.4, 20.5, 23.6, -2, 30, 15.2]
const CATEGORIAS = ['Primera', 'Segunda', 'Damas']
const RONDA_LIBRE: IndividualPlayerSpec[] = NOMBRES.map((nombre, i) => ({ nombre, handicap: INDICES[i], scores: TARJETAS[i] }))
const LEGACY: LegacyPlayerSpec[] = NOMBRES.map((nombre, i) => ({ nombre, indice: INDICES[i], scores: TARJETAS[i], categoria: CATEGORIAS[i % 3] }))

type Torneo = 'neto' | 'strokeCategorias' | 'stablefordCategorias'
let datos: { org: string; slugs: Record<Torneo, string> } = { org: '', slugs: { neto: '', strokeCategorias: '', stablefordCategorias: '' } }
test.beforeAll(async () => {
  test.setTimeout(120_000)
  if (FIXTURE && existsSync(FIXTURE)) { datos = JSON.parse(readFileSync(FIXTURE, 'utf8')); return }
  const org = await createEphemeralUser('e2e-thru-cabe')
  datos = {
    org,
    slugs: {
      neto: await createIndividualTournamentFixture({ organizerUserId: org, name: 'THRU cabe neto', status: 'in_progress', modo: 'neto', players: RONDA_LIBRE }),
      strokeCategorias: await createLegacyTournamentFixture({ organizerUserId: org, name: 'THRU cabe categorías', format: 'stroke_play', categorias: CATEGORIAS, players: LEGACY }),
      stablefordCategorias: await createLegacyTournamentFixture({ organizerUserId: org, name: 'THRU cabe Stableford', format: 'stableford', categorias: CATEGORIAS, players: LEGACY }),
    },
  }
  if (FIXTURE) writeFileSync(FIXTURE, JSON.stringify(datos))
})
test.afterAll(async () => { if (datos.org && !FIXTURE) await deleteEphemeralUser(datos.org) })

type Vista = { nombre: string; torneo: Torneo; conSesion: boolean; conHcp: boolean; oscuro: boolean }
const VISTAS: Vista[] = [
  { nombre: 'neto-con-sesion', torneo: 'neto', conSesion: true, conHcp: true, oscuro: true },
  { nombre: 'neto-sin-sesion-gross', torneo: 'neto', conSesion: false, conHcp: false, oscuro: false },
  { nombre: 'stroke-categorias-con-sesion', torneo: 'strokeCategorias', conSesion: true, conHcp: true, oscuro: false },
  { nombre: 'stableford-categorias-con-sesion', torneo: 'stablefordCategorias', conSesion: true, conHcp: true, oscuro: true },
]

async function telefono(browser: Browser, baseURL: string | undefined, ancho: number, conSesion: boolean, tema: 'claro' | 'oscuro'): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light',
    storageState: conSesion ? 'e2e/.auth/user.json' : { cookies: [], origins: [] },
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

async function abrirEnReposo(page: Page, slug: string) {
  await page.goto(`/torneo/${slug}/en-vivo`, { waitUntil: 'domcontentloaded' })
  await page.locator('th', { hasText: /^THRU$/ }).first().waitFor({ timeout: 30_000 })
  await page.waitForTimeout(1200)
  await page.evaluate(() => window.scrollTo(0, 0))
}

/** Todo lo que se mide en reposo, sin tocar nada. */
async function medir(page: Page) {
  return page.locator('th', { hasText: /^THRU$/ }).first().evaluate((th) => {
    const table = th.closest('table')!
    const caja = table.parentElement!
    const c = caja.getBoundingClientRect()
    const visible = (el: Element | null) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0
    const thHcp = Array.from(table.querySelectorAll('thead th')).find((x) => /^HCP/i.test((x as HTMLElement).innerText.trim()))
    const filas = Array.from(table.querySelectorAll('tbody tr'))
    const hcpEnLinea = filas.filter((tr) => visible(tr.querySelector('.lb-hcp-inline'))).length
    const thCat = Array.from(table.querySelectorAll('thead th')).find((x) => /^Cat$/i.test((x as HTMLElement).innerText.trim()))
    const catEnLinea = filas.filter((tr) => visible(tr.querySelector('.lb-cat-inline'))).length
    // Bajo 320 px de caja el HCP va en su propia línea y sin «·».
    const sepVisibles = filas.filter((tr) => visible(tr.querySelector('.lb-sep'))).length
    const hcpEnBloque = filas.filter((tr) => { const e = tr.querySelector('.lb-hcp-inline'); return !!e && getComputedStyle(e).display === 'block' }).length
    const lineas = filas.map((tr) => (tr.querySelector('.lb-linea') as HTMLElement | null)?.innerText.trim() ?? '')
    // Una palabra partida = el rango que la cubre ocupa más de un rectángulo (dos líneas).
    const partidas: string[] = []
    for (const tr of filas) {
      const nombre = Array.from(tr.querySelectorAll('td:nth-child(2) span')).find((s) => visible(s) && !s.classList.contains('lb-hcp-inline'))
      const texto = nombre?.firstChild
      if (!nombre || !texto || texto.nodeType !== Node.TEXT_NODE) continue
      const s = texto.textContent ?? ''
      for (const m of s.matchAll(/[^\s ]+/g)) {
        const r = document.createRange()
        r.setStart(texto, m.index!); r.setEnd(texto, m.index! + m[0].length)
        const lineas = new Set(Array.from(r.getClientRects()).map((x) => Math.round(x.top)))
        if (lineas.size > 1) partidas.push(m[0])
      }
    }
    return {
      thruDer: th.getBoundingClientRect().right, posIzq: table.querySelector('th')!.getBoundingClientRect().left,
      cajaIzq: c.left, cajaDer: c.right, scrollWidth: caja.scrollWidth, clientWidth: caja.clientWidth,
      columnas: Array.from(table.querySelectorAll('thead th')).filter(visible).map((x) => (x as HTMLElement).innerText.trim()),
      hcpColumna: visible(thHcp ?? null), hcpEnLinea, filas: filas.length, partidas,
      catColumna: visible(thCat ?? null), catEnLinea, lineas, sepVisibles, hcpEnBloque,
    }
  })
}

/** Contraste WCAG del texto contra su fondo compositado (capas con alfa, de la página hacia arriba). */
async function contraste(page: Page) {
  return page.locator('table').first().evaluate((table) => {
    const rgba = (s: string) => { const n = s.match(/[\d.]+/g)!.map(Number); return [n[0], n[1], n[2], n[3] ?? 1] }
    // Composición «over» capa por capa hasta la raíz: el fondo de cada ancestro y su `opacity` (que atenúa el
    // grupo entero: texto y fondos de adentro). Sin la opacity, una fila a 0.5 mediría como si no estuviera atenuada.
    const over = (arriba: number[], abajo: number[]) => {
      const a = arriba[3] + abajo[3] * (1 - arriba[3])
      if (a === 0) return [0, 0, 0, 0]
      return [0, 1, 2].map((k) => (arriba[k] * arriba[3] + abajo[k] * abajo[3] * (1 - arriba[3])) / a).concat(a)
    }
    const enPantalla = (el: Element, pintado: number[]) => {
      let c = pintado
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e)
        c = over(c, rgba(cs.backgroundColor))
        c = [c[0], c[1], c[2], c[3] * Number(cs.opacity)]
      }
      return over(c, [255, 255, 255, 1]).slice(0, 3)
    }
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (el: Element) => {
      const fg = enPantalla(el, rgba(getComputedStyle(el).color))
      const bg = enPantalla(el, [0, 0, 0, 0])
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
      return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100
    }
    const filas = Array.from(table.querySelectorAll('tbody tr'))
    const lider = filas[0]
    const sinEmpezarTodas = filas.filter((tr) => (tr.lastElementChild as HTMLElement).innerText.trim() === '—')
    const normal = filas.find((tr) => tr !== lider && !sinEmpezarTodas.includes(tr) && !tr.getAttribute('style')?.includes('leader'))!
    const visible = (el: Element | null) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0
    const hcpLinea = (tr: Element) => { const e = tr.querySelector('.lb-hcp-inline'); return visible(e) ? ratio(e!) : null }
    // Todo texto visible de la fila sin empezar: cada celda y cada trozo de la segunda línea.
    const minDeFila = (tr: Element) => Math.min(...[...Array.from(tr.querySelectorAll('td')), ...Array.from(tr.querySelectorAll('.lb-linea > span'))]
      .filter((e) => visible(e) && (e as HTMLElement).innerText.trim() !== '').map(ratio))
    return {
      encabezado: ratio(table.querySelector('thead th')!),
      liderNombre: ratio(lider.querySelector('td:nth-child(2)')!),
      liderPos: ratio(lider.querySelector('td')!),
      hcpLineaLider: hcpLinea(lider), hcpLineaNormal: hcpLinea(normal),
      // Posición (1-based) y mínimo de cada fila sin empezar: tiene que haber una impar y una par.
      sinEmpezarFilas: sinEmpezarTodas.map((tr) => ({ fila: filas.indexOf(tr) + 1, min: minDeFila(tr), hcp: hcpLinea(tr) })),
      sinEmpezarMin: Math.min(...sinEmpezarTodas.map(minDeFila)),
    }
  })
}

for (const vista of VISTAS) {
  test(`en reposo todo cabe y nada se pierde · ${vista.nombre}`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000)
    mkdirSync(DIR, { recursive: true })
    for (const tema of vista.oscuro ? (['claro', 'oscuro'] as const) : (['claro'] as const)) {
      for (const ancho of ANCHOS) {
        const page = await telefono(browser, baseURL, ancho, vista.conSesion, tema)
        await abrirEnReposo(page, datos.slugs[vista.torneo])
        const m = await medir(page)
        // La tabla arriba de la pantalla para la captura (después de medir en reposo).
        await page.locator('table').first().evaluate((t) => window.scrollTo(0, t.getBoundingClientRect().top + window.scrollY - 120))
        await page.waitForTimeout(300)
        await page.screenshot({ path: join(DIR, `${ETAPA}-${vista.nombre}-${ancho}-${tema}.png`) })
        const donde = `${vista.nombre} ${tema} a ${ancho} px: ${JSON.stringify(m)}`
        expect.soft(m.columnas, donde).toContain('THRU')
        expect.soft(m.scrollWidth, `sin scroll horizontal en reposo · ${donde}`).toBeLessThanOrEqual(m.clientWidth)
        expect.soft(m.thruDer, `borde derecho de THRU dentro de la caja · ${donde}`).toBeLessThanOrEqual(m.cajaDer + 0.5)
        expect.soft(m.posIzq, `POS entera · ${donde}`).toBeGreaterThanOrEqual(m.cajaIzq - 0.5)
        expect.soft(m.partidas, `ningún nombre partido dentro de una palabra · ${donde}`).toEqual([])
        if (vista.conHcp) {
          expect.soft(m.hcpColumna || m.hcpEnLinea === m.filas, `el HCP se ve, en columna o bajo el nombre · ${donde}`).toBe(true)
          expect.soft(m.hcpColumna && m.hcpEnLinea > 0, `HCP una sola vez · ${donde}`).toBe(false)
        }
        if (vista.torneo !== 'neto') {
          // Todos los jugadores de estos torneos tienen categoría, y sale exactamente una vez en cada fila: en su
          // columna, o (sin columna) en la línea bajo el nombre.
          expect.soft(m.catColumna ? m.catEnLinea : m.filas - m.catEnLinea, `categoría una sola vez · ${donde}`).toBe(0)
          expect.soft(m.catColumna, `Cat en columna desde 420 px de caja · ${donde}`).toBe(m.clientWidth >= 420)
        }
        if (vista.conHcp && m.clientWidth < 320) {
          expect.soft(m.hcpEnBloque, `bajo 320 px el HCP en su propia línea · ${donde}`).toBe(m.filas)
          expect.soft(m.sepVisibles, `bajo 320 px sin «·» · ${donde}`).toBe(0)
        }
        if (vista.conHcp) {
          // HCP plus con «+», donde se vea la línea.
          const conHcp = m.lineas.filter((l) => l.includes('HCP'))
          if (conHcp.length) expect.soft(conHcp.some((l) => /HCP \+\d/.test(l)), `HCP plus «+» · ${donde}`).toBe(true)
        }
        const AA = 4.5
        const k = await contraste(page)
        const kk = `${donde} ${JSON.stringify(k)}`
        expect.soft(k.encabezado, `contraste encabezado · ${kk}`).toBeGreaterThanOrEqual(AA)
        expect.soft(k.liderNombre, `contraste fila líder · ${kk}`).toBeGreaterThanOrEqual(AA)
        expect.soft(k.liderPos, `contraste posición líder · ${kk}`).toBeGreaterThanOrEqual(AA)
        expect.soft(k.sinEmpezarFilas.map((f) => f.fila % 2).sort(), `filas sin empezar: una impar y una par · ${kk}`).toEqual([0, 1])
        expect.soft(k.sinEmpezarMin, `todo texto de las filas sin empezar en AA · ${kk}`).toBeGreaterThanOrEqual(AA)
        console.log(`contraste-sin-empezar ${donde}: mín ${k.sinEmpezarMin} · ${k.sinEmpezarFilas.map((f) => `fila ${f.fila} ${f.min}`).join(' · ')}`)
        for (const x of [k.hcpLineaLider, k.hcpLineaNormal, ...k.sinEmpezarFilas.map((f) => f.hcp)]) {
          if (x != null) expect.soft(x, `contraste HCP en la línea · ${kk}`).toBeGreaterThanOrEqual(AA)
        }
        await page.context().close()
      }
    }
  })
}

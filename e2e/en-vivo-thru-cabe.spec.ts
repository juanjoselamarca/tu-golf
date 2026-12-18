import { test, expect, type Browser, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createEphemeralUser, deleteEphemeralUser } from './helpers/ronda-fixture'
import { createIndividualTournamentFixture, tarjeta, type IndividualPlayerSpec } from './helpers/tournament-individual-fixture'

/**
 * Leaderboard en vivo del torneo (`/torneo/[slug]/en-vivo`), Stroke Play: en reposo, sin deslizar, todas las columnas
 * caben en la caja a 390, 360 y 320 px. Con sesión un torneo neto suma HCP y Neto, y a 390 px la tabla medía 388 px
 * en una caja de 358: THRU quedaba con 30 de sus 49 px fuera, sin ninguna señal de que había que deslizar
 * (medido en el PR #1174). Se mide neto con sesión, el mismo torneo sin sesión (Gross) y un torneo gross con sesión.
 *
 * Solo contra la app local y la base de pruebas (`scripts/test-db/e2e-local.mjs`). Crea 2 torneos (límite 5/h).
 * Deja capturas en `.claude/capturas-thru-en-vivo/<ETAPA>-…png` (ETAPA = env `CAPTURA_ETAPA`, default «despues»).
 */
const DIR = join(process.cwd(), '.claude', 'capturas-thru-en-vivo')
const ETAPA = process.env.CAPTURA_ETAPA ?? 'despues'
const ANCHOS = [390, 360, 320] as const

// Peor caso realista: nombres largos con apellido que no se parte, empate (T2), un HCP de dos cifras, uno sobre par
// (+), uno a mitad de ronda (THRU 9) y uno sin empezar.
const JUGADORES: IndividualPlayerSpec[] = [
  { nombre: 'Juan José Lamarca Pérez', handicap: 4, scores: tarjeta(18, 4, 0) },
  { nombre: 'Alberto Chadwick Sr.', handicap: 12.4, scores: tarjeta(18, 4, 6) },
  { nombre: 'Cristián Ross', handicap: 12.4, scores: tarjeta(18, 4, 6) },
  { nombre: 'María de los Ángeles Soto', handicap: 20.5, scores: tarjeta(18, 5, 3) },
  { nombre: 'Pedro de la Maza', handicap: 23.6, scores: tarjeta(18, 6, 0) },
  { nombre: 'Tomás Sim Lamarca', handicap: 8.1, scores: tarjeta(9, 4, 2) },
  { nombre: 'Jugador 7', handicap: 30, scores: {} },
]

let org = ''
const slugs: Record<'neto' | 'gross', string> = { neto: '', gross: '' }
test.beforeAll(async () => {
  org = await createEphemeralUser('e2e-thru-cabe')
  slugs.neto = await createIndividualTournamentFixture({ organizerUserId: org, name: 'THRU cabe neto', status: 'in_progress', modo: 'neto', players: JUGADORES })
  slugs.gross = await createIndividualTournamentFixture({ organizerUserId: org, name: 'THRU cabe gross', status: 'in_progress', modo: 'gross', players: JUGADORES })
})
test.afterAll(async () => { if (org) await deleteEphemeralUser(org) })

type Vista = { nombre: string; torneo: 'neto' | 'gross'; conSesion: boolean }
const VISTAS: Vista[] = [
  { nombre: 'neto-con-sesion', torneo: 'neto', conSesion: true },
  { nombre: 'neto-sin-sesion-gross', torneo: 'neto', conSesion: false },
  { nombre: 'gross-con-sesion', torneo: 'gross', conSesion: true },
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

/** Bordes de la tabla y de su caja con scroll, sin tocar nada. */
async function medir(page: Page) {
  return page.locator('th', { hasText: /^THRU$/ }).first().evaluate((th) => {
    const table = th.closest('table')!
    const caja = table.parentElement!
    const c = caja.getBoundingClientRect()
    const pos = table.querySelector('th')!.getBoundingClientRect()
    const tamNumeros = Array.from(table.querySelectorAll('tbody td'))
      .filter((td) => /^[-+−T\dEF—]+$/.test((td.textContent ?? '').trim()))
      .map((td) => parseFloat(getComputedStyle(td).fontSize))
    return {
      thruDer: th.getBoundingClientRect().right, posIzq: pos.left, cajaIzq: c.left, cajaDer: c.right,
      scrollWidth: caja.scrollWidth, clientWidth: caja.clientWidth, scrollLeft: caja.scrollLeft,
      columnas: Array.from(table.querySelectorAll('thead th')).map((x) => (x as HTMLElement).innerText.trim()),
      fuenteMinNumeros: Math.min(...tamNumeros),
    }
  })
}

for (const vista of VISTAS) {
  test(`THRU y POS caben enteras en reposo · ${vista.nombre}`, async ({ browser, baseURL }) => {
    mkdirSync(DIR, { recursive: true })
    for (const ancho of ANCHOS) {
      const page = await telefono(browser, baseURL, ancho, vista.conSesion, 'claro')
      await abrirEnReposo(page, slugs[vista.torneo])
      const m = await medir(page)
      if (ancho !== 360) await page.screenshot({ path: join(DIR, `${ETAPA}-${vista.nombre}-${ancho}-claro.png`) })
      const donde = `${vista.nombre} a ${ancho} px: ${JSON.stringify(m)}`
      expect.soft(m.columnas, donde).toContain('THRU')
      expect.soft(m.scrollWidth, `sin scroll horizontal en reposo · ${donde}`).toBeLessThanOrEqual(m.clientWidth)
      expect.soft(m.thruDer, `borde derecho de THRU dentro de la caja · ${donde}`).toBeLessThanOrEqual(m.cajaDer + 0.5)
      expect.soft(m.posIzq, `POS entera · ${donde}`).toBeGreaterThanOrEqual(m.cajaIzq - 0.5)
      expect.soft(m.fuenteMinNumeros, `números legibles · ${donde}`).toBeGreaterThanOrEqual(13)
      await page.context().close()
    }
  })
}

test('capturas en oscuro del neto con sesión a 390 y 320 px', async ({ browser, baseURL }) => {
  mkdirSync(DIR, { recursive: true })
  for (const ancho of [390, 320]) {
    const page = await telefono(browser, baseURL, ancho, true, 'oscuro')
    await abrirEnReposo(page, slugs.neto)
    const m = await medir(page)
    await page.screenshot({ path: join(DIR, `${ETAPA}-neto-con-sesion-${ancho}-oscuro.png`) })
    expect.soft(m.thruDer, `oscuro a ${ancho}: ${JSON.stringify(m)}`).toBeLessThanOrEqual(m.cajaDer + 0.5)
    await page.context().close()
  }
})

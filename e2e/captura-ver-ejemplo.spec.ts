import { test, expect, type Browser, type CDPSession, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient } from './helpers/ronda-fixture'
import { elegirCanchaEnElPaso, elegirHoyos, esperarEditorDeBorrador } from './helpers/organizador-editor'

/**
 * Capturas del paso 3 con sus variantes y de la hoja «Ver ejemplo» (Match Play copa, Stableford, Stroke Play) a 390 px,
 * claro y oscuro, al lado del mockup `ver-ejemplo`. Solo contra la app local y la base de pruebas
 * (`scripts/test-db/e2e-local.mjs`). Borra los borradores que abre. Comprueba además que la hoja pinta el leaderboard
 * real con los «Jugador N» y que «Listo» la cierra.
 */
const DIR = join(process.cwd(), '.claude', 'capturas-ver-ejemplo')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4')
const borradores: string[] = []
test.afterAll(async () => {
  if (borradores.length) await adminClient().from('tournament_drafts').delete().in('id', borradores)
})

const TEMAS = ['claro', 'oscuro'] as const
type Tema = typeof TEMAS[number]

async function telefono(browser: Browser, baseURL: string | undefined, tema: Tema): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

async function quieto(page: Page) {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur() })
  await page.waitForTimeout(700)
}

/** Un dedo que parte cerca del borde derecho de `zona` y se mueve (dx, dy) en pasos, como en un teléfono. */
async function deslizarConElDedo(cdp: CDPSession, zona: { x: number; y: number; width: number; height: number }, dx: number, dy: number) {
  const x0 = zona.x + zona.width - 30
  const y0 = zona.y + Math.min(60, zona.height / 3)
  const punto = (x: number, y: number) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punto(x0, y0) })
  const pasos = 12
  for (let k = 1; k <= pasos; k++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punto(x0 + (dx * k) / pasos, y0 + (dy * k) / pasos) })
    await new Promise((r) => setTimeout(r, 16))
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await new Promise((r) => setTimeout(r, 400))
}

async function hoja(page: Page, nombre: string, linea: string | RegExp, ultimaColumna?: string) {
  const ver = page.getByRole('button', { name: 'Ver ejemplo' }).first()
  await expect(ver).toBeVisible()
  expect((await ver.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await ver.click()
  const dialogo = page.getByRole('dialog', { name: 'Así lo verán los jugadores' })
  await expect(dialogo).toBeVisible()
  await expect(dialogo.getByText(linea, { exact: true })).toBeVisible()
  await expect(dialogo.getByTestId('ejemplo-leaderboard')).toContainText('Jugador 1')
  await page.waitForTimeout(700)
  await page.screenshot({ path: join(DIR, `${nombre}.png`) })
  if (ultimaColumna) {
    // La tabla no queda cortada: en reposo, sin deslizar, la última columna cabe entera en la caja (medio píxel de
    // redondeo del navegador; una columna cortada son decenas) y no hay nada que deslizar a lo ancho.
    const caja = dialogo.getByTestId('ejemplo-leaderboard').locator('..')
    const ultimaEntera = async () => {
      const th = (await dialogo.locator('th', { hasText: new RegExp(`^${ultimaColumna}$`) }).boundingBox())!
      const marco = (await caja.boundingBox())!
      expect(th.x).toBeGreaterThanOrEqual(marco.x)
      expect(th.x + th.width).toBeLessThanOrEqual(marco.x + marco.width + 0.5)
    }
    await ultimaEntera()
    expect(await caja.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    // El HCP se ve, como en el en vivo: en su columna o en la línea bajo el nombre (una de las dos).
    const hcpColumna = await dialogo.locator('th', { hasText: /^HCP/ }).isVisible()
    const hcpEnLinea = await dialogo.locator('.lb-hcp-inline').first().isVisible()
    expect(hcpColumna !== hcpEnLinea, `HCP en columna (${hcpColumna}) o bajo el nombre (${hcpEnLinea})`).toBe(true)
    // Un dedo de verdad sobre la tabla (eventos táctiles, no scrollLeft), de lado y con caída de 90 px, más que el
    // umbral de cierre por arrastre: la hoja no se mueve ni se cierra, y la tabla sigue entera.
    const cdp = await page.context().newCDPSession(page)
    await deslizarConElDedo(cdp, (await caja.boundingBox())!, -220, 90)
    await cdp.detach()
    await expect(dialogo).toBeVisible()
    expect(await dialogo.evaluate((el) => getComputedStyle(el).transform)).toBe('none')
    await ultimaEntera()
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(DIR, `${nombre}-deslizada.png`) })
  }
  // «Listo» siempre a la vista, sin scrollear la hoja (pegado abajo), aunque el leaderboard sea largo.
  await expect(dialogo.getByRole('button', { name: 'Listo' })).toBeInViewport({ ratio: 1 })
  await dialogo.getByRole('button', { name: 'Listo' }).click()
  await expect(dialogo).toHaveCount(0)
}

test('ver ejemplo: paso 3 y hoja, 390 px claro y oscuro', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  mkdirSync(DIR, { recursive: true })
  copyFileSync(join(MOCKUP, 'ver-ejemplo.png'), join(DIR, 'mockup-ver-ejemplo.png'))
  copyFileSync(join(MOCKUP, 'ver-ejemplo-copa.png'), join(DIR, 'mockup-ver-ejemplo-copa.png'))

  for (const tema of TEMAS) {
    const page = await telefono(browser, baseURL, tema)
    await page.goto('/organizador/nuevo')
    await esperarEditorDeBorrador(page)
    await expect(page).toHaveURL(/draft=/)
    borradores.push(new URL(page.url()).searchParams.get('draft')!)
    await page.locator('#t-name').fill('LB Ryder Cup 2026')
    await page.locator('#t-date').fill('2027-01-09')
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
    await elegirCanchaEnElPaso(page, 'Leones', /Los Leones/)
    await elegirHoyos(page, 18)
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click()

    // Match Play · Dos equipos
    await page.getByRole('radio', { name: 'Match Play', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Cambiar formato' })).toBeVisible()
    await page.getByRole('radio', { name: 'Dos equipos', exact: true }).click()
    await page.getByRole('textbox', { name: 'Equipo 1', exact: true }).fill('Team Jr.')
    await page.getByRole('textbox', { name: 'Equipo 2', exact: true }).fill('Team Sr.')
    await page.evaluate(() => window.scrollTo(0, 0))
    await quieto(page)
    await page.screenshot({ path: join(DIR, `paso3-match-play-${tema}.png`) })
    await hoja(page, `hoja-copa-${tema}`, 'Match Play · Dos equipos')

    // Match Play · Uno contra uno (lo que parte el formato sin equipos; las llaves están apagadas)
    await page.getByRole('radio', { name: 'Uno contra uno', exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Llaves' })).toHaveCount(0)
    await quieto(page)
    await hoja(page, `hoja-uno-contra-uno-${tema}`, 'Match Play · Uno contra uno')

    // Vuelve a «Dos equipos» para que el Stableford herede dos categorías nombradas y pregunte antes de borrarlas.
    await page.getByRole('radio', { name: 'Dos equipos', exact: true }).click()
    await page.getByRole('textbox', { name: 'Equipo 1', exact: true }).fill('Team Jr.')
    await page.getByRole('textbox', { name: 'Equipo 2', exact: true }).fill('Team Sr.')

    // Stableford
    await page.getByRole('button', { name: 'Cambiar formato' }).click()
    await page.getByRole('radio', { name: 'Stableford', exact: true }).click()
    // Los dos equipos de la copa quedan como dos categorías: «Individual» deja una (el mockup es individual).
    await expect(page.getByRole('button', { name: 'Por categorías', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Individual', exact: true }).click()
    const confirmar = page.getByRole('alertdialog')
    await expect(confirmar).toContainText('Se borra la categoría «Team Sr.»')
    await confirmar.scrollIntoViewIfNeeded()
    await quieto(page)
    await page.screenshot({ path: join(DIR, `paso3-confirmar-individual-${tema}.png`) })
    await confirmar.getByRole('button', { name: 'Borrar' }).click()
    await expect(page.getByRole('button', { name: 'Individual', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: 'Neto', exact: true }).click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await quieto(page)
    await page.screenshot({ path: join(DIR, `paso3-stableford-${tema}.png`) })
    await hoja(page, `hoja-stableford-${tema}`, /^Stableford · (Neto|Gross) · puntos oficiales$/, 'THRU')

    // Scramble: «Ver ejemplo» junto a «Hándicap»
    await page.getByRole('button', { name: 'Cambiar formato' }).click()
    await page.getByRole('radio', { name: 'Scramble', exact: true }).click()
    await quieto(page)
    await page.screenshot({ path: join(DIR, `paso3-scramble-${tema}.png`) })
    await hoja(page, `hoja-scramble-${tema}`, /^Scramble · (Neto|Gross)$/)

    // Best Ball y Stroke Play
    await page.getByRole('button', { name: 'Cambiar formato' }).click()
    await page.getByRole('radio', { name: 'Best Ball', exact: true }).click()
    await quieto(page)
    await hoja(page, `hoja-best-ball-${tema}`, /^Best Ball · (Neto|Gross)$/)
    await page.getByRole('button', { name: 'Cambiar formato' }).click()
    await page.getByRole('radio', { name: 'Stroke Play', exact: true }).click()
    await quieto(page)
    await hoja(page, `hoja-stroke-play-${tema}`, /^Stroke Play · (Neto|Gross)$/, 'THRU')
    await page.context().close()
  }
})

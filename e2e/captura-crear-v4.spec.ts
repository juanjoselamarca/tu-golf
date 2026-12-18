import { test, expect, type Browser, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient } from './helpers/ronda-fixture'
import { abrirMasOpciones, elegirCanchaEnElPaso, elegirHoyos, esperarEditorDeBorrador } from './helpers/organizador-editor'

/**
 * Capturas de «Nuevo torneo» en tres pasos (pantallas 1, 2 y 3 del diseño del 17-dic) a 390 px, claro y oscuro, al
 * lado del mockup. No prueba nada que no pruebe otro spec: deja la evidencia para la revisión visual. Solo contra la app
 * local y la base de pruebas (`scripts/test-db/e2e-local.mjs`). Borra los borradores que abre.
 */
const DIR = join(process.cwd(), '.claude', 'capturas-crear-3-pasos')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4')
const borradores: string[] = []
test.afterAll(async () => {
  if (borradores.length) await adminClient().from('tournament_drafts').delete().in('id', borradores)
})

const TEMAS = ['claro', 'oscuro'] as const
type Tema = typeof TEMAS[number]

async function telefono(browser: Browser, baseURL: string | undefined, tema: Tema): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

/** El próximo sábado (AAAA-MM-DD, hora de Chile): el torneo de los mockups se juega un sábado. */
function proximoSabado(): string {
  const hoy = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }) + 'T12:00:00Z')
  hoy.setUTCDate(hoy.getUTCDate() + (((6 - hoy.getUTCDay()) + 7) % 7 || 7))
  return hoy.toISOString().slice(0, 10)
}

test('crear v4: fotos 390 px claro y oscuro de los pasos 1, 2 y 3', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  mkdirSync(DIR, { recursive: true })
  for (const n of ['01', '02', '03']) copyFileSync(join(MOCKUP, `v4-${n}.png`), join(DIR, `${n}-mockup.png`))

  for (const tema of TEMAS) {
    const page = await telefono(browser, baseURL, tema)
    await page.goto('/organizador/nuevo')
    await esperarEditorDeBorrador(page)
    await expect(page).toHaveURL(/draft=/)
    borradores.push(new URL(page.url()).searchParams.get('draft')!)

    await page.locator('#t-name').fill('LB Ryder Cup 2026')
    await page.locator('#t-date').fill(proximoSabado())
    await page.locator('#t-primera-salida').fill('08:30')
    await page.locator('#t-name').focus()
    await page.waitForTimeout(600)
    // El campo enfocado lleva el borde de oro (antes perdía en especificidad contra el borde gris del campo).
    const borde = await page.locator('#t-name').evaluate((e) => getComputedStyle(e).borderTopColor)
    const oro = await page.evaluate(() => {
      const d = document.createElement('div')
      d.style.color = 'var(--brand-on-bg)'
      document.body.appendChild(d)
      const c = getComputedStyle(d).color
      d.remove()
      return c
    })
    expect(borde).toBe(oro)
    await page.screenshot({ path: join(DIR, `01-${tema}.png`) })

    await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
    await elegirCanchaEnElPaso(page, 'Leones', /Los Leones/)
    await elegirHoyos(page, 9, 'Front 9 · Out')
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(DIR, `02-${tema}.png`) })

    await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
    await page.getByRole('radio', { name: 'Match Play', exact: true }).click()
    await page.getByRole('button', { name: 'Dos equipos', exact: true }).click()
    await page.getByRole('textbox', { name: 'Equipo 1', exact: true }).fill('Team Jr.')
    await page.getByRole('textbox', { name: 'Equipo 2', exact: true }).fill('Team Sr.')
    await page.getByRole('button', { name: 'Neto', exact: true }).click()
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0) })
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(DIR, `03-${tema}.png`) })
    await page.screenshot({ path: join(DIR, `03-${tema}-entera.png`), fullPage: true })

    const mas = await abrirMasOpciones(page)
    // «Más opciones» arriba de la pantalla, bajo la barra del sitio: se ve lo que abre, no solo el título.
    await mas.locator('summary').evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -72) })
    await page.waitForTimeout(600)
    await page.screenshot({ path: join(DIR, `04-${tema}-mas-opciones.png`) })
    await page.context().close()
  }
})

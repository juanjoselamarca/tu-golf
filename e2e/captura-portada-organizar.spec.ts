import { test, expect, type Browser, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { elegirCanchaEnElPaso, esperarEditorDeBorrador } from './helpers/organizador-editor'
import { limpiarTorneos, sembrarTorneoAbierto } from './helpers/torneo-por-grupos'

/**
 * Las pantallas del organizador que muestra la portada (`/`, sección «Organiza»): elegir el formato y el panel con la
 * inscripción llenándose, tomadas de la app real a 390 × 844 con densidad 2. Son el ORIGEN de
 * `public/home/organizar/*.webp`: si cambia el diseño del organizador, se corre esto y después
 * `node scripts/home/pantallas-de-organizar.mjs`. Solo contra la app local y la base de pruebas
 * (`scripts/test-db/e2e-local.mjs`). Borra lo que siembra.
 */
const DIR = join(process.cwd(), '.claude', 'capturas-portada')
const NOMBRE = 'Copa de Verano'
const FECHA = '2027-01-23'
const torneos: string[] = []
const borradores: string[] = []
test.afterAll(async () => {
  await limpiarTorneos(torneos)
  if (borradores.length) await adminClient().from('tournament_drafts').delete().in('id', borradores)
})

async function telefono(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript(() => { try { localStorage.setItem('golfers-theme', 'light') } catch { /* sin storage */ } })
  return ctx.newPage()
}

test('portada: elegir el formato del torneo', async ({ browser, baseURL }) => {
  test.setTimeout(120_000)
  mkdirSync(DIR, { recursive: true })
  const page = await telefono(browser, baseURL)
  await page.goto('/organizador/nuevo')
  await esperarEditorDeBorrador(page)
  await expect(page).toHaveURL(/draft=/)
  borradores.push(new URL(page.url()).searchParams.get('draft')!)
  await page.locator('#t-name').fill(NOMBRE)
  await page.locator('#t-date').fill(FECHA)
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await elegirCanchaEnElPaso(page, 'Leones', /Los Leones/)
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Match Play', exact: true })).toBeVisible()
  await page.waitForTimeout(800)
  await page.screenshot({ path: join(DIR, 'formato-0.png') })
  await page.getByRole('radio', { name: 'Match Play', exact: true }).click()
  await page.getByRole('radio', { name: 'Dos equipos' }).click()
  await page.getByLabel('Equipo 1', { exact: true }).fill('Team Jr.')
  await page.getByLabel('Equipo 2', { exact: true }).fill('Team Sr.')
  await page.getByRole('radio', { name: 'Gross', exact: true }).or(page.getByRole('button', { name: 'Gross', exact: true })).first().click()
  await expect(page.getByText('Sincronizando…')).toHaveCount(0, { timeout: 15_000 })
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0) })
  await page.waitForTimeout(800)
  await page.screenshot({ path: join(DIR, 'formato-1.png') })
  await page.context().close()
})

test('portada: el panel con la inscripción llenándose, de 4 a 8', async ({ browser, baseURL }) => {
  test.setTimeout(240_000)
  mkdirSync(DIR, { recursive: true })
  const admin = adminClient()
  const org = await getTestUserId()
  const pares = [
    [['Rory Sepúlveda', 4], ['Tiger Muñoz', 3]], [['Scottie Pérez', 2], ['Seve Fernández', 4]],
    [['Bryson Soto', 10], ['Jack González', 7]], [['Jordan Tapia', 5], ['Phil Rojas', 6]],
  ] as const
  const s = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-portada', nombre: NOMBRE, formato: 'match_play', lados: ['Team Jr.', 'Team Sr.'],
    grupos: pares.map((p, i) => ({
      nombre: `Match ${i + 1}`,
      jugadores: p.map(([nombre, indice], k) => ({ nombre, indice, lado: k as 0 | 1 })),
    })),
  })
  await sinError('fecha y cupo', admin.from('tournaments').update({ date_start: FECHA, max_players: 8, modo_juego: 'gross' }).eq('id', s.tournamentId).select('id'))
  await sinError('sin matches', admin.from('tournament_groups').delete().eq('tournament_id', s.tournamentId).select('id'))

  const seVan = ['Phil Rojas', 'Jordan Tapia', 'Jack González', 'Bryson Soto']
  for (let n = 8; n >= 4; n--) {
    const p = await telefono(browser, baseURL)
    await p.goto(`/organizador/${s.slug}/jugadores`)
    await expect(p.getByRole('main').getByText(`${n} de 8`).first()).toBeVisible({ timeout: 30_000 })
    await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await p.waitForTimeout(900)
    await p.screenshot({ path: join(DIR, `panel-${n}.png`) })
    await p.context().close()
    if (n > 4) await sinError('baja', admin.from('players').delete().eq('tournament_id', s.tournamentId).eq('player_name', seVan[8 - n]).select('id'))
  }
})

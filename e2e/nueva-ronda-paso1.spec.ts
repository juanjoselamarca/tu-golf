import { test, expect, type Page } from '@playwright/test'
import { simulacionHabilitada } from './helpers/simulacion-lb/base'

/**
 * Paso 1 de «Nueva ronda» en dos pasos (docs/plans/2027-01-01-nueva-ronda-dos-pasos.md): todo lo que se elige ahí, el
 * «atrás» del navegador desde cada vista y la llegada al paso 2 con cualquier formato. No crea rondas: todo pedido que
 * escriba una se corta y hace fallar el test.
 *
 * El interruptor y el permiso de los juegos se contestan acá (la base de pruebas puede no tener la tabla `interruptores`).
 */
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.setTimeout(2 * 60_000)

let escrituras: string[] = []

const vista = (page: Page, v: string) => expect(page.locator('[data-vista]')).toHaveAttribute('data-vista', v)
const boton = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const marcado = (page: Page, name: string | RegExp) => expect(boton(page, name)).toHaveAttribute('aria-pressed', 'true')
const hoja = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name })

/** Busca y elige una cancha; si el club despliega varias, la primera. */
async function elegirCancha(page: Page, buscar: string, nombre: RegExp) {
  await boton(page, /^(Buscar cancha|Cambiar la cancha)/).click()
  await vista(page, 'cancha')
  await page.getByLabel('Buscar cancha').fill(buscar)
  await expect(page.getByText('Resultados')).toBeVisible({ timeout: 20_000 })
  // La primera mención es el club; abierto, la segunda es su primera cancha.
  const menciones = page.locator('[data-vista="cancha"]').getByText(nombre)
  await expect(menciones.first()).toBeVisible({ timeout: 20_000 })
  await menciones.first().click()
  await expect(async () => {
    if (await page.locator('[data-vista="cancha"]').count()) {
      await menciones.nth(1).click({ timeout: 1_000 })
    }
    await expect(page.locator('[data-vista]')).toHaveAttribute('data-vista', 'paso1', { timeout: 1_000 })
  }).toPass({ timeout: 15_000 })
  await expect(boton(page, /^Cambiar la cancha/)).toContainText(nombre)
}

/** Las pruebas entran sin última ronda (paso 1); si ya creó alguna o nunca, que es lo que prende las ayudas, lo dice cada una. */
const RONDAS = /rest\/v1\/rondas_libres\?select=/
const yaCreo = (page: Page, si: boolean) =>
  page.route(RONDAS, r => r.fulfill({ json: si && /select=id&/.test(r.request().url()) ? [{ id: 'previa' }] : [] }))

test.beforeEach(async ({ page }) => {
  escrituras = []
  await page.route('**/api/ronda-libre/pantalla', r => r.fulfill({ json: { pantalla: 'a_pedido' } }))
  await page.route('**/api/ronda-libre/permiso-timba', r => r.fulfill({ json: { puedeCrear: true } }))
  await page.route(/\/(api\/ronda-libre\/(?!pantalla|permiso-timba)|rest\/v1\/(rondas_libres|ronda_libre_jugadores))/, r => {
    const metodo = r.request().method()
    if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS') return r.fallback()
    escrituras.push(`${metodo} ${r.request().url()}`)
    return r.abort()
  })
  await yaCreo(page, true)
  await page.goto('/ronda-libre/nueva?pantalla=dos-pasos')
  await vista(page, 'paso1')
  await expect(page.getByRole('group', { name: 'Hoyos' }).first()).toBeVisible({ timeout: 30_000 })
  await elegirCancha(page, 'Leones', /leones/i)
})
test.afterEach(() => { expect(escrituras, 'el paso 1 no escribe nada').toEqual([]) })

test('hoyos, fecha y salida', async ({ page }) => {
  await boton(page, '18 hoyos').click()
  await boton(page, /^Hoyo de salida/).click()
  await boton(page, 'Hoyo 10').click()
  await expect(hoja(page, 'Hoyo de salida')).toBeHidden()
  await expect(boton(page, 'Hoyo de salida 10')).toBeVisible()

  await boton(page, /^Fecha/).click()
  await hoja(page, 'Fecha').getByRole('button', { name: /^Ayer/ }).click()
  await expect(hoja(page, 'Fecha')).toBeHidden()
  await expect(boton(page, 'Fecha Ayer')).toBeVisible()

  await boton(page, '9 hoyos').click()
  await boton(page, '10 al 18').click()
  await marcado(page, '10 al 18')
  await expect(boton(page, /^Hoyo de salida/)).toHaveCount(0)
})

test('cancha de recorridos: los nueves, su orden y su salida', async ({ page }) => {
  await elegirCancha(page, 'Club de Golf Rocas', /Club de Golf Rocas|C\.G\. Rocas/i)
  await boton(page, '18 hoyos').click()
  const nueves = page.getByRole('group', { name: 'Hoyos' }).nth(1)
  await expect(nueves.getByRole('button')).toHaveCount(3)
  await expect(nueves.locator('[aria-pressed="true"]')).toHaveCount(2)
  const primero = nueves.getByRole('button', { name: /1°$/ })
  await expect(primero).toContainText('1 al 9')
  await expect(nueves.getByRole('button', { name: /2°$/ })).toContainText('10 al 18')
  const nombre = ((await primero.innerText()).split('\n')[0] ?? '').trim()
  await boton(page, /^Hoyo de salida/).click()
  await expect(hoja(page, 'Hoyo de salida').getByRole('group', { name: `${nombre}, 1 al 9` })).toBeVisible()
})

for (const [nombre, cta] of [['Stroke Play', 'Elegir jugadores'], ['Match Play', 'Elegir jugadores'], ['Scramble', 'Elegir equipos']] as const) {
  test(`${nombre} llega al paso 2`, async ({ page }) => {
    await boton(page, nombre).click()
    await marcado(page, nombre)
    await boton(page, cta).click()
    await vista(page, 'paso2')
    await page.goBack()
    await vista(page, 'paso1')
    await marcado(page, nombre)
  })
}

for (const [nombre, cta] of [['Stableford', 'Elegir jugadores'], ['Best Ball', 'Elegir equipos'], ['Foursome', 'Elegir equipos']] as const) {
  test(`${nombre}, desde «Más», llega al paso 2`, async ({ page }) => {
    await boton(page, 'Más').click()
    await vista(page, 'mas')
    await boton(page, new RegExp(`^${nombre}`)).click()
    await vista(page, 'paso1')
    await marcado(page, nombre)
    await boton(page, cta).click()
    await vista(page, 'paso2')
  })
}

for (const [clave, nombre] of [['timba', 'Timba libre'], ['skins', 'Skins']] as const) {
  test(`${nombre}: se arma, «Cómo se juega», «Listo» y paso 2`, async ({ page }) => {
    await boton(page, '18 hoyos').click()
    await boton(page, 'Más').click()
    await boton(page, new RegExp(`^${nombre}`)).click()
    await vista(page, clave)
    await boton(page, 'Cómo se juega').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    // Con una hoja abierta, «atrás» cierra la hoja y deja la vista.
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await vista(page, clave)
    await boton(page, 'Listo').click()
    await vista(page, 'paso1')
    await marcado(page, new RegExp(`^${nombre}`))
    await boton(page, 'Elegir jugadores').click()
    await vista(page, 'paso2')
  })
}

test('«atrás» del navegador, desde cada vista y con cada hoja, sin perder lo elegido', async ({ page }) => {
  await boton(page, '18 hoyos').click()
  await boton(page, 'Match Play').click()

  for (const [abrir, nombre] of [[/^Fecha/, 'Fecha'], [/^Hoyo de salida/, 'Hoyo de salida']] as const) {
    await boton(page, abrir).click()
    await expect(hoja(page, nombre)).toBeVisible()
    await page.goBack()
    await expect(hoja(page, nombre)).toBeHidden()
    await vista(page, 'paso1')
  }

  await boton(page, /^Cambiar la cancha/).click()
  await vista(page, 'cancha')
  await page.goBack()
  await vista(page, 'paso1')
  await marcado(page, 'Match Play')

  await boton(page, 'Más').click()
  await boton(page, /^Skins/).click()
  await vista(page, 'skins')
  await page.goBack()
  await vista(page, 'mas')
  await page.goBack()
  await vista(page, 'paso1')
  await marcado(page, /^Skins/)
  expect(page.url()).toContain('pantalla=dos-pasos')
})

test('«adelante» hacia una hoja que ya no corresponde no traba el paso 1', async ({ page }) => {
  const sigueVivo = async () => {
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await boton(page, /^Fecha/).click()
    await expect(hoja(page, 'Fecha')).toBeVisible()
    await page.goBack()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await boton(page, 'Elegir jugadores').click()
    await vista(page, 'paso2')
    await page.goBack()
    await vista(page, 'paso1')
  }
  await boton(page, '18 hoyos').click()
  await boton(page, /^Hoyo de salida/).click()
  await expect(hoja(page, 'Hoyo de salida')).toBeVisible()
  await page.goBack()
  await expect(hoja(page, 'Hoyo de salida')).toBeHidden()
  await boton(page, '9 hoyos').click()
  await page.evaluate(() => window.history.forward())
  await sigueVivo()

  await boton(page, 'Más').click()
  await boton(page, /^Timba libre/).click()
  await boton(page, 'Listo').click()
  await vista(page, 'paso1')
  await boton(page, 'Cómo se juega').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await boton(page, 'Stroke Play').click()
  await page.evaluate(() => window.history.forward())
  await sigueVivo()
})

test('solo quien nunca creó una ronda ve las ayudas', async ({ page }) => {
  const ayuda = page.getByText('cuenta cada golpe', { exact: true })
  await expect(ayuda).toHaveCount(0)
  await page.unroute(RONDAS)
  await yaCreo(page, false)
  await page.reload()
  await expect(ayuda).toBeVisible({ timeout: 30_000 })
})

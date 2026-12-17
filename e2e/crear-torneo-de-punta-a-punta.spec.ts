import { test, expect, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { getTestUserId } from './helpers/ronda-fixture'
import { tapNav } from './helpers/tap-nav'
import { TAP_COOLDOWN_MS } from '../src/hooks/useTapGuard'
import { borrarTorneosDePrueba, capturar, fechaEn, listaParaPegar, ponerTema, PREFIJO_TOQUES } from './helpers/crear-torneo-toques'

/**
 * Crear un torneo de punta a punta, como un organizador apurado (misión del 16-dic-2026, etapa 4): recargar a mitad
 * del editor, doble toque en «Crear torneo», perder la señal al agregar la lista, volver atrás desde el panel, editar
 * el torneo ya creado, iniciarlo, anotar un hoyo y verlo en el leaderboard público. Lo que cuenta toques es
 * `crear-torneo-toques.spec.ts`; este spec comprueba que nada de lo de después se rompió.
 *
 * Solo contra la app local y la base de pruebas (`scripts/test-db/e2e-local.mjs`). Corre en su propio proyecto
 * (`--project=crear-torneo-punta`) y en su propio proceso: la app deja crear cinco torneos por hora y
 * `crear-torneo-toques` ya los usa.
 */
test.describe.configure({ mode: 'serial' })
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.setTimeout(8 * 60_000)

const NOMBRE = `${PREFIJO_TOQUES} Punta a punta`
const RENOMBRADO = `${NOMBRE} editado`
let slug = ''

test.beforeAll(async () => { await borrarTorneosDePrueba(adminDePruebas()) })
test.afterAll(async () => { await borrarTorneosDePrueba(adminDePruebas()) })

async function torneosConNombre(nombre: string) {
  const { data, error } = await adminDePruebas().from('tournaments').select('id, slug, status')
    .eq('organizer_id', await getTestUserId()).eq('name', nombre)
  expect(error).toBeNull()
  return data ?? []
}

async function elegirCancha(page: Page) {
  await page.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  await page.locator('div[style*="cursor: pointer"]').filter({ hasText: /Leones/ }).first().click()
}

test('recargar a mitad del editor no pierde lo escrito; el doble toque en crear y volver atrás dejan un solo torneo', async ({ page }) => {
  await page.goto('/organizador/nuevo')
  await expect(page.locator('#t-name')).toBeFocused({ timeout: 30_000 })
  await page.locator('#t-name').fill(NOMBRE)
  await page.locator('#t-date').fill(fechaEn(9))
  await page.getByRole('button', { name: 'Neto', exact: true }).click()
  await elegirCancha(page)
  await expect(page).toHaveURL(/draft=/)

  // El borrador se guarda solo: se espera a que lo escrito llegue a la base antes de recargar, como haría el teléfono
  // al bloquearse. Recargar no puede devolver un editor en blanco.
  const draft = new URL(page.url()).searchParams.get('draft')!
  await expect.poll(async () => {
    const { data } = await adminDePruebas().from('tournament_drafts').select('config').eq('id', draft).single()
    const c = (data?.config ?? {}) as { name?: string; modo?: string; rounds?: Array<{ course_id: string | null }> }
    return `${c.name}|${c.modo}|${Boolean(c.rounds?.[0]?.course_id)}`
  }, { timeout: 20_000 }).toBe(`${NOMBRE}|neto|true`)
  await page.reload()
  await expect(page.locator('#t-name')).toHaveValue(NOMBRE, { timeout: 30_000 })
  await expect(page.locator('#t-date')).toHaveValue(fechaEn(9))
  await expect(page.getByRole('button', { name: 'Neto', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await capturar(page, 'punta-editor-tras-recargar')

  // Doble toque con apuro: dos clicks seguidos sobre «Crear torneo».
  const crear = page.getByRole('button', { name: /Crear torneo/ })
  await expect(crear).toBeEnabled({ timeout: 20_000 })
  await crear.dblclick()
  await page.waitForURL(/\/organizador\/[^/]+\/jugadores/, { timeout: 60_000 })
  await page.waitForTimeout(3000)
  const creados = await torneosConNombre(NOMBRE)
  expect(creados, 'el doble toque crea un solo torneo').toHaveLength(1)
  slug = creados[0].slug

  // «Atrás» del teléfono justo después de crear: vuelve al editor del borrador ya publicado. Tocar otra vez «Crear
  // torneo» no puede dejar un segundo torneo con el mismo nombre.
  await page.locator('#alta-lista').waitFor({ timeout: 30_000 })
  await page.goBack()
  await page.waitForTimeout(3000)
  await capturar(page, 'punta-volver-atras')
  // El editor vuelve con «Crear torneo» habilitado; tocarlo lleva al MISMO torneo (16-dic: «Torneo creado» y su panel).
  const otraVez = page.getByRole('button', { name: /Crear torneo/ })
  await expect(otraVez).toBeEnabled({ timeout: 20_000 })
  await otraVez.click()
  await page.waitForURL(new RegExp(`/organizador/${slug}/jugadores`), { timeout: 60_000 })
  await capturar(page, 'punta-volver-atras-y-crear')
  // Sostenido unos segundos: un segundo torneo que naciera tarde también se vería.
  for (let i = 0; i < 3; i++) {
    expect(await torneosConNombre(NOMBRE), 'volver atrás y crear otra vez no duplica el torneo').toHaveLength(1)
    await page.waitForTimeout(1500)
  }
})

test('sin señal, agregar la lista avisa y no pierde lo pegado; con señal se agrega', async ({ page, context }) => {
  await page.goto(`/organizador/${slug}/jugadores?paso=inscritos`)
  await page.locator('#alta-lista').waitFor({ timeout: 30_000 })
  await page.locator('#alta-lista').fill(listaParaPegar(0, 24))
  await expect(page.getByText('Leyendo los tees de la cancha…')).toHaveCount(0, { timeout: 30_000 })
  const tees = page.getByRole('radiogroup', { name: 'Tee de salida' })
  if (await tees.count() && !(await tees.locator('[aria-checked="true"], :checked').count())) await tees.getByRole('radio').first().click()

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Agregar 24 jugadores' }).click()
  // Sin respuesta no se sabe si alguno entró: lo dice, y la lista queda escrita para reintentar.
  await expect(page.getByText('No se agregó ninguno')).toBeVisible({ timeout: 20_000 })
  await capturar(page, 'punta-sin-senal')
  await expect(page.getByRole('heading', { name: '24 inscritos' })).toHaveCount(0)
  // Lo pegado sigue ahí para reintentar.
  await expect(page.locator('#alta-lista')).toHaveValue(/Andrés Prueba/)
  await context.setOffline(false)

  const agregar = page.getByRole('button', { name: 'Agregar 24 jugadores' })
  await expect(agregar).toBeEnabled({ timeout: 30_000 })
  // Una persona no vuelve a tocar en el mismo instante en que el botón se rehabilita; un toque dentro del enfriamiento
  // anti doble toque se descarta a propósito (useTapGuard).
  await page.waitForTimeout(TAP_COOLDOWN_MS + 300)
  await agregar.click()
  await expect(page.getByRole('heading', { name: '24 inscritos' })).toBeVisible({ timeout: 180_000 })
  const { count } = await adminDePruebas().from('players').select('id', { count: 'exact', head: true })
    .eq('tournament_id', (await torneosConNombre(NOMBRE))[0].id)
  expect(count, 'ni un jugador de más ni de menos tras el corte').toBe(24)

  await page.getByRole('button', { name: 'Armar 6 grupos', exact: true }).click()
  await expect(page.getByText('6 grupos armados, con hora de salida.').first()).toBeVisible({ timeout: 60_000 })
})

test('editar el torneo ya creado guarda el cambio', async ({ page }) => {
  await page.goto(`/organizador/${slug}/editar`)
  await expect(page.locator('#editar-nombre')).toHaveValue(NOMBRE, { timeout: 30_000 })
  await capturar(page, 'punta-editar')
  await page.locator('#editar-nombre').fill(RENOMBRADO)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect.poll(async () => (await torneosConNombre(RENOMBRADO)).length, { timeout: 20_000 }).toBe(1)
})

test('iniciar, anotar un hoyo y verlo en el leaderboard', async ({ page }) => {
  await page.goto(`/organizador/${slug}/jugadores`)
  await page.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const hoja = page.getByRole('dialog', { name: 'Iniciar torneo' })
  const confirmar = hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })
  await expect(confirmar).toBeEnabled({ timeout: 20_000 })
  await capturar(page, 'punta-revisar-e-iniciar')
  await confirmar.click()
  await page.getByRole('button', { name: 'Iniciar torneo', exact: true }).click({ timeout: 3000 }).catch(() => {})
  await expect.poll(async () => (await torneosConNombre(RENOMBRADO))[0]?.status, { timeout: 90_000 }).toBe('in_progress')

  // Los 24 son invitados sin cuenta: el grupo nace con «Anota cada jugador» y nadie tiene la tarjeta. El organizador
  // la toma desde la pestaña de tarjetas (Cambiar → Tomar la tarjeta) y anota el hoyo 1 del grupo.
  await page.goto(`/organizador/${slug}/scoring`)
  await page.locator('button[aria-label^="Cambiar anotador de"], button[aria-label^="Elegir anotador de"]').first().click()
  await page.getByRole('button', { name: /Tomar la tarjeta/ }).first().click()
  await page.getByRole('button', { name: 'Tomar la tarjeta', exact: true }).last().click()
  await page.getByRole('button', { name: 'Cerrar' }).first().click({ timeout: 10_000 }).catch(() => {})
  await page.getByRole('link', { name: 'Anotar', exact: true }).first().click({ timeout: 20_000 })
  await page.waitForURL(/\/ronda-libre\/[^/]+\/score-grupo/, { timeout: 20_000 })
  await expect(page.getByText(/^Par \d+, sin anotar$/).first()).toBeAttached({ timeout: 20_000 })
  await page.getByRole('button', { name: '+', exact: true }).first().click()
  await page.getByRole('button', { name: '−', exact: true }).first().click()
  await capturar(page, 'punta-anotar')
  await tapNav(page.getByRole('button', { name: /^Siguiente/ }))
  // El en vivo arma con hasta 30 s de caché: se espera a que algún jugador figure con un hoyo jugado.
  await expect.poll(async () => {
    const res = await page.request.get(`/api/torneo/${slug}/live`)
    return res.ok() && /"thru":1\b/.test(await res.text())
  }, { timeout: 90_000, intervals: [3000], message: 'el hoyo anotado llega al leaderboard' }).toBe(true)

  await page.goto(`/torneo/${slug}`)
  await expect(page.getByText('Andrés Prueba').first()).toBeVisible({ timeout: 30_000 })
  await capturar(page, 'punta-leaderboard')
})

// Las capturas de la entrega cambian el tema con `ponerTema`. Hasta el 17-dic ponían `data-theme` a mano y la barra
// superior, que lee el tema del contexto de React, quedaba clara sobre un cuerpo oscuro en todas las capturas oscuras.
test('el tema oscuro de las capturas oscurece también la barra superior', async ({ page }) => {
  await page.goto('/organizador')
  await ponerTema(page, 'dark')
  const fondo = await page.getByRole('button', { name: 'Menú', exact: true }).evaluate((boton) => {
    let el = boton.parentElement
    while (el && getComputedStyle(el).position !== 'sticky') el = el.parentElement
    return el ? getComputedStyle(el).backgroundColor : ''
  })
  const [r, g, b] = (fondo.match(/\d+/g) ?? ['255', '255', '255']).map(Number)
  expect(r + g + b, `fondo de la barra en oscuro: ${fondo}`).toBeLessThan(150)
  await ponerTema(page, 'light')
})

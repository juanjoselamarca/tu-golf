import { test, expect, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { getTestUserId } from './helpers/ronda-fixture'
import { tapNav } from './helpers/tap-nav'
import { TAP_COOLDOWN_MS } from '../src/hooks/useTapGuard'
import { borrarTorneosDePrueba, capturar, fechaEn, listaParaPegar, ponerTema, PREFIJO_TOQUES } from './helpers/crear-torneo-toques'
import { elegirCanchaEnElPaso, elegirHoyos, irAlPaso } from './helpers/organizador-editor'

/**
 * Crear un torneo de punta a punta, como un organizador apurado (misión del 16-dic-2026, etapa 4): recargar a mitad
 * del editor, doble toque en «Crear torneo», perder la señal al agregar la lista, volver atrás desde el panel, editar
 * el torneo ya creado (y su hándicap de juego, desde la fila del panel), iniciarlo, anotar un hoyo y verlo en el leaderboard público. Lo que cuenta toques es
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


test('recargar a mitad del editor no pierde lo escrito; el doble toque en crear y volver atrás dejan un solo torneo', async ({ page }) => {
  await page.goto('/organizador/nuevo')
  await expect(page.locator('#t-name')).toBeFocused({ timeout: 30_000 })
  await page.locator('#t-name').fill(NOMBRE)
  await page.locator('#t-date').fill(fechaEn(9))
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await elegirCanchaEnElPaso(page, 'Leones')
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await page.getByRole('button', { name: 'Neto', exact: true }).click()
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
  await irAlPaso(page, 'como')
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

/**
 * Hoja de cambios y lo que queda tras guardar, a 390 y 320 px, en claro y oscuro. El tema va por el menú (`ponerTema`):
 * poner `data-theme` a mano dejaba el Navbar en claro (no se entera del cambio) y la captura mentía.
 */
async function capturarHoja(page: Page, nombre: string, anchos: readonly number[] = [390, 320], alto = 844) {
  const carpeta = process.env.TOQUES_CAPTURAS
  if (!carpeta) return
  const telefono = page.viewportSize()
  for (const ancho of anchos) {
    await page.setViewportSize({ width: ancho, height: alto })
    for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
      await ponerTema(page, t)
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${carpeta}/${nombre}-${ancho}-${sufijo}.png` })
    }
  }
  await ponerTema(page, 'light')
  if (telefono) await page.setViewportSize(telefono)
}

/** «Editar torneo» cargado: la barra de pasos de la edición y el nombre guardado en «Lo básico». */
async function abrirEditarTorneo(page: Page, nombre: string) {
  await page.goto(`/organizador/${slug}/editar`)
  await expect(page.getByRole('tablist', { name: 'Pasos para editar el torneo' })).toBeVisible({ timeout: 30_000 })
  await expect(page.locator('#t-name')).toHaveValue(nombre)
}

/** Cambia la cancha por otra del buscador (no la actual): la hoja de cambios la nombra. */
async function cambiarLaCancha(page: Page) {
  await irAlPaso(page, 'cancha')
  await elegirCanchaEnElPaso(page, 'Club', /^(?![\s\S]*Leones)/)
}

/**
 * Evidencia del PR 11b: cada paso de «Editar torneo» con inscritos, a 390 y 320 px, claro y oscuro (página entera).
 * Solo con `TOQUES_CAPTURAS`.
 */
async function capturarPasosDeEditar(page: Page) {
  const carpeta = process.env.TOQUES_CAPTURAS
  if (!carpeta) return
  const telefono = page.viewportSize()
  await abrirEditarTorneo(page, RENOMBRADO)
  for (const paso of ['basico', 'cancha', 'como'] as const) {
    await irAlPaso(page, paso)
    for (const ancho of [390, 320]) {
      await page.setViewportSize({ width: ancho, height: 844 })
      for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
        await ponerTema(page, t)
        await page.waitForTimeout(400)
        await page.screenshot({ path: `${carpeta}/editar-paso-${paso}-${ancho}-${sufijo}.png`, fullPage: true })
      }
    }
  }
  // El foco por teclado en las pestañas: la flecha mueve y enfoca la vecina; el anillo tiene que verse.
  await irAlPaso(page, 'basico')
  await page.getByRole('tab', { name: 'Lo básico' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Cancha' })).toBeFocused()
  for (const ancho of [390, 320]) {
    await page.setViewportSize({ width: ancho, height: 844 })
    for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
      await ponerTema(page, t)
      await page.waitForTimeout(400)
      await page.getByRole('tablist').screenshot({ path: `${carpeta}/editar-pestanas-foco-${ancho}-${sufijo}.png` })
    }
  }

  // Un error de validación (nombre vacío): el aviso bajo el campo y el punto en la pestaña «Lo básico», que se ve
  // también desde otro paso. No se guarda: se sale recargando.
  await irAlPaso(page, 'basico')
  await page.getByLabel('Nombre del torneo').fill('')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('El nombre es obligatorio.')).toBeVisible()
  for (const [vista, paso] of [['error', 'basico'], ['error-desde-cancha', 'cancha']] as const) {
    await irAlPaso(page, paso)
    await expect(page.getByTestId('paso-basico-error')).toBeVisible()
    for (const ancho of [390, 320]) {
      await page.setViewportSize({ width: ancho, height: 844 })
      for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
        await ponerTema(page, t)
        await page.waitForTimeout(400)
        await page.screenshot({ path: `${carpeta}/editar-${vista}-${ancho}-${sufijo}.png` })
      }
    }
  }
  await page.reload()
  await ponerTema(page, 'light')
  if (telefono) await page.setViewportSize(telefono)
}

/**
 * «Si lo necesitas» queda bajo el pliegue a 390 px (y tras la barra fija de «Revisar e iniciar»): con
 * `TOQUES_CAPTURAS`, la sección sola en claro y oscuro, para ver la fila «Hándicap de juego» (evidencia del PR).
 */
/**
 * Evidencia de la hoja cuando no se pudieron contar los inscritos (`inscritos: null`): la cuenta falla de verdad solo
 * si la base falla, así que para la captura se reescribe ese número en la página que llega. Solo con `TOQUES_CAPTURAS`.
 */
async function capturarHojaSinCuentaDeInscritos(page: Page) {
  if (!process.env.TOQUES_CAPTURAS) return
  const ruta = `**/organizador/${slug}/editar`
  await page.route(ruta, async (route) => {
    const res = await route.fetch()
    const html = (await res.text()).replace(/(\\?"inscritos\\?":)\d+/g, '$1null')
    await route.fulfill({ response: res, body: html })
  })
  await abrirEditarTorneo(page, RENOMBRADO)
  await irAlPaso(page, 'como')
  await page.getByRole('button', { name: 'Gross', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  const hoja = page.getByRole('dialog').filter({ has: page.getByTestId('hoja-de-cambios') })
  await expect(hoja).toContainText('No pudimos contar los inscritos.', { timeout: 10_000 })
  await capturarHoja(page, 'punta-hoja-inscritos-null')
  await hoja.getByRole('button', { name: 'Cancelar' }).click()
  await page.unroute(ruta)
}

/**
 * A 320 px: la hoja con solo la fecha, el peor caso (5 cambios, 6 líneas: los botones siguen a la vista) y los
 * estados tras guardar (aviso de tees + WhatsApp; editando otra vez). El guardado se responde en el navegador
 * (`page.route`): el torneo no cambia para los tests que siguen.
 */
async function hojaPeorCasoYEstadosTrasGuardar(page: Page) {
  const hoja = page.getByRole('dialog').filter({ has: page.getByTestId('hoja-de-cambios') })
  const abrirEditar = () => abrirEditarTorneo(page, RENOMBRADO)
  await page.setViewportSize({ width: 320, height: 640 })

  // Solo la fecha: la hoja dice la fecha nueva.
  await abrirEditar()
  await page.locator('#t-date').fill(fechaEn(12))
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(hoja.getByRole('heading', { name: '¿Cambiar la fecha?' })).toBeVisible({ timeout: 10_000 })
  await expect(hoja).toContainText(/Se juega el /)
  await capturarHoja(page, 'punta-hoja-solo-fecha', [320], 640)
  await hoja.getByRole('button', { name: 'Cancelar' }).click()

  // Peor caso: fecha, cancha, hoyos, formato y modalidad → 6 líneas. Queda en gross: ninguna anuncia recálculo de HCP.
  await abrirEditar()
  await page.locator('#t-date').fill(fechaEn(12))
  await cambiarLaCancha(page)
  await elegirHoyos(page, 9, 'Front 9 · Out')
  await irAlPaso(page, 'como')
  await page.getByRole('radio', { name: 'Stableford' }).click()
  await page.getByRole('button', { name: 'Gross', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(hoja.getByRole('heading', { name: '¿Guardar 5 cambios?' })).toBeVisible({ timeout: 10_000 })
  await expect(hoja.locator('li')).toHaveCount(6)
  await expect(hoja).not.toContainText('se recalculan')
  // En un teléfono bajo los botones van pegados al pie de la hoja: a la vista sin desplazar; la lista pasa por debajo.
  for (const alto of [640, 568]) {
    await page.setViewportSize({ width: 320, height: alto })
    await hoja.evaluate((el) => { el.scrollTop = 0 })
    await expect(hoja.getByRole('button', { name: 'Guardar cambios' })).toBeInViewport({ ratio: 1 })
    await expect(hoja.getByRole('button', { name: 'Cancelar' })).toBeInViewport({ ratio: 1 })
    await capturarHoja(page, `punta-hoja-peor-caso-${alto}`, [320], alto)
    await hoja.evaluate((el) => { el.scrollTop = el.scrollHeight })
    await capturarHoja(page, `punta-hoja-peor-caso-${alto}-abajo`, [320], alto)
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await hoja.getByRole('button', { name: 'Cancelar' }).click()

  // Tras guardar con tees sin equivalente y aviso: los dos avisos y WhatsApp a la vista. Luego, editando otra vez.
  const edicion = `**/api/torneos/${slug}/edicion`
  await page.route(edicion, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, teesSinEquivalente: 2 }) }))
  await abrirEditar()
  await page.locator('#t-date').fill(fechaEn(12))
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await hoja.getByRole('button', { name: 'Cambiar la fecha' }).click()
  await expect(page.getByText(/Vuelve a elegir el tee de 2 jugadores/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('link', { name: 'Avisar por WhatsApp' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0)
  await capturarHoja(page, 'punta-tras-guardar-tees-y-whatsapp', [320], 640)
  await page.locator('#t-name').fill(`${RENOMBRADO} 2`)
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Avisar por WhatsApp' })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar cambios' }).scrollIntoViewIfNeeded()
  await capturarHoja(page, 'punta-tras-guardar-editando', [320], 640)
  await page.unroute(edicion)
  await page.setViewportSize({ width: 390, height: 844 })
}

async function capturarSiLoNecesitas(page: Page, nombre: string) {
  const carpeta = process.env.TOQUES_CAPTURAS
  if (!carpeta) return
  for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
    await ponerTema(page, t)
    await page.waitForTimeout(400)
    // Arriba de la pantalla, como la deja el organizador al bajar: el recorte del elemento lo dejaba bajo la barra fija.
    await page.getByTestId('panel-si-lo-necesitas').evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await page.waitForTimeout(200)
    await page.screenshot({ path: `${carpeta}/${nombre}-${sufijo}.png` })
  }
  await ponerTema(page, 'light')
}

async function hcpPctDelTorneo(): Promise<number | null> {
  const { data, error } = await adminDePruebas().from('tournaments').select('hcp_pct').eq('slug', slug).single()
  expect(error).toBeNull()
  return (data as { hcp_pct: number | null } | null)?.hcp_pct ?? null
}

test('editar el torneo ya creado guarda el cambio, y el hándicap de juego se cambia antes de iniciar', async ({ page }) => {
  // Desde el panel: la fila «Hándicap de juego» (neto, 100 sugerido) lleva directo al control de Editar torneo.
  await page.goto(`/organizador/${slug}/jugadores`)
  const filaHcp = page.getByTestId('fila-hcp')
  await expect(filaHcp).toContainText('100 % del HCP', { timeout: 30_000 })
  await expect(filaHcp).toContainText('sugerido')
  await capturarSiLoNecesitas(page, 'punta-panel-hcp-sugerido')
  await tapNav(filaHcp)
  await page.waitForURL(new RegExp(`/organizador/${slug}/editar#editar-hcp-pct$`), { timeout: 30_000 })
  // El ancla abre el paso «Cómo se juega» con el selector a la vista.
  await expect(page.getByRole('tab', { name: 'Cómo se juega' })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 })
  const cien = page.getByRole('button', { name: '100 %, sugerido' })
  await expect(cien).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#editar-hcp-pct')).toBeInViewport()
  await capturar(page, 'punta-editar-hcp')

  await page.getByRole('button', { name: '85 %', exact: true }).click()
  await expect(page.getByRole('button', { name: '85 %', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await irAlPaso(page, 'basico')
  await expect(page.locator('#t-name')).toHaveValue(NOMBRE)
  await page.locator('#t-name').fill(RENOMBRADO)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  // Ya hay inscritos (la lista pegada): cambiar el % los afecta y abre la hoja de cambios (pantalla 13) antes de guardar.
  const hojaDeCambios = page.getByRole('dialog').filter({ has: page.getByTestId('hoja-de-cambios') })
  await expect(hojaDeCambios.getByRole('heading', { name: '¿Cambiar al 85 %?' })).toBeVisible({ timeout: 10_000 })
  await expect(hojaDeCambios).toContainText(/Hay \d+ inscritos/)
  await expect(hojaDeCambios).toContainText(/HCP de juego pasan al 85 %/)
  expect(await hcpPctDelTorneo()).not.toBe(85)
  await capturarHoja(page, 'punta-hoja-de-cambios')
  const avisar = hojaDeCambios.getByRole('switch', { name: /^Avisar a los \d+ por WhatsApp$/ })
  await expect(avisar).toHaveAttribute('aria-checked', 'true')
  // Con guante: el switch se toca en 44 px de alto (el riel de 28 va adentro).
  expect((await avisar.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
  await hojaDeCambios.getByRole('button', { name: 'Cambiar al 85 %' }).click()
  await expect.poll(async () => (await torneosConNombre(RENOMBRADO)).length, { timeout: 20_000 }).toBe(1)
  expect(await hcpPctDelTorneo()).toBe(85)
  // Con «Avisar» se queda: el aviso por WhatsApp con el cambio y la ficha del torneo.
  const whatsapp = page.getByRole('link', { name: 'Avisar por WhatsApp' })
  await expect(whatsapp).toBeVisible({ timeout: 10_000 })
  await expect(whatsapp).toBeInViewport()
  const href = decodeURIComponent((await whatsapp.getAttribute('href')) ?? '')
  expect(href).toContain(`Cambio en ${RENOMBRADO}: el HCP de juego es el 85 %.`)
  expect(href).toContain(`/torneo/${slug}`)
  // Guardado y sin tocar nada más: avisar o volver; «Guardar cambios» no está hasta que se vuelva a editar.
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Volver al torneo' })).toBeVisible()
  await capturarHoja(page, 'punta-editar-avisar-whatsapp')

  // Varios cambios a la vez (fecha y modalidad): una hoja que los junta. Se cancela: nada se guarda.
  await page.locator('#t-date').fill(fechaEn(12))
  await irAlPaso(page, 'como')
  await page.getByRole('button', { name: 'Gross', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(hojaDeCambios.getByRole('heading', { name: '¿Guardar 2 cambios?' })).toBeVisible({ timeout: 10_000 })
  await capturarHoja(page, 'punta-hoja-varios-cambios')
  await hojaDeCambios.getByRole('button', { name: 'Cancelar' }).click()
  await expect(hojaDeCambios).toHaveCount(0)

  // Cambio de cancha (otra de la lista real): la hoja dice que los HCP se recalculan. Se cancela.
  await abrirEditarTorneo(page, RENOMBRADO)
  await cambiarLaCancha(page)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(hojaDeCambios.getByRole('heading', { name: '¿Cambiar la cancha?' })).toBeVisible({ timeout: 10_000 })
  await expect(hojaDeCambios).toContainText(/HCP se recalculan para la nueva cancha/)
  await capturarHoja(page, 'punta-hoja-cambio-de-cancha')
  await hojaDeCambios.getByRole('button', { name: 'Cancelar' }).click()

  // La primera salida (PR 11b, revisión Fable P1): con las salidas ya armadas queda fija con su motivo (la hora se
  // cambia grupo a grupo) y no viaja. La hoja con la primera salida la cubren los tests de la pantalla.
  await abrirEditarTorneo(page, RENOMBRADO)
  await expect(page.locator('#t-primera-salida')).toHaveCount(0)
  await expect(page.getByText('Las salidas ya están armadas: la hora se cambia en Grupos.')).toBeVisible()

  await capturarPasosDeEditar(page)
  await capturarHojaSinCuentaDeInscritos(page)
  await hojaPeorCasoYEstadosTrasGuardar(page)

  // De vuelta en el panel: 85 % sin «sugerido» (lo eligió el organizador).
  await page.goto(`/organizador/${slug}/jugadores`)
  await expect(filaHcp).toContainText('85 % del HCP', { timeout: 30_000 })
  await expect(filaHcp).not.toContainText('sugerido')
  await capturarSiLoNecesitas(page, 'punta-panel-hcp-85')
})

test('iniciar, anotar un hoyo y verlo en el leaderboard', async ({ page }) => {
  await page.goto(`/organizador/${slug}/jugadores`)
  await page.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const hoja = page.getByRole('dialog', { name: 'Revisar' })
  const confirmar = hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })
  await expect(confirmar).toBeEnabled({ timeout: 20_000 })
  await capturar(page, 'punta-revisar-e-iniciar')
  await confirmar.click()
  await page.getByRole('button', { name: 'Iniciar torneo', exact: true }).click({ timeout: 3000 }).catch(() => {})
  await expect.poll(async () => (await torneosConNombre(RENOMBRADO))[0]?.status, { timeout: 90_000 }).toBe('in_progress')

  // Las tarjetas heredaron el 85 elegido en Editar; y ya iniciado, Editar lo muestra fijo, sin opciones.
  const { data: grupos } = await adminDePruebas().from('tournament_groups').select('ronda_libre_id')
    .eq('tournament_id', (await torneosConNombre(RENOMBRADO))[0].id)
  const idsDeTarjetas = (grupos ?? []).map((g) => (g as { ronda_libre_id: string | null }).ronda_libre_id).filter((id): id is string => !!id)
  const { data: tarjetas } = await adminDePruebas().from('rondas_libres').select('hcp_pct').in('id', idsDeTarjetas)
  expect((tarjetas ?? []).length).toBeGreaterThan(0)
  expect(new Set((tarjetas ?? []).map((r) => (r as { hcp_pct: number }).hcp_pct))).toEqual(new Set([85]))
  await abrirEditarTorneo(page, RENOMBRADO)
  // Ya empezó: la primera salida queda fija con su motivo.
  await expect(page.locator('#t-primera-salida')).toHaveCount(0)
  await expect(page.getByText('La primera salida ya no se puede cambiar: el torneo empezó.')).toBeVisible()
  await irAlPaso(page, 'como')
  await expect(page.getByText('85 % del HCP')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: '85 %', exact: true })).toHaveCount(0)
  await page.locator('#editar-hcp-pct').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await capturar(page, 'punta-editar-hcp-fijo')

  // Un inicio que falló a medias (o un «Volver a borrador») deja tarjetas armadas con el torneo en borrador: lo que
  // heredaron queda fijo, con UN motivo arriba, y el servidor rechaza pasar a 9 hoyos. Se simula volviendo el estado
  // a borrador con las tarjetas reales de este inicio; después se repone para seguir.
  const torneoId = (await torneosConNombre(RENOMBRADO))[0].id
  const ponerEstado = async (status: string) => {
    const { error } = await adminDePruebas().from('tournaments').update({ status }).eq('id', torneoId)
    expect(error).toBeNull()
  }
  await ponerEstado('draft')
  try {
    await abrirEditarTorneo(page, RENOMBRADO)
    const motivo = 'Formato, modalidad, hoyos, cancha y hándicap de juego quedaron fijos: las tarjetas se armaron al intentar iniciar. Inicia el torneo.'
    await expect(page.getByText(motivo)).toHaveCount(1, { timeout: 30_000 })
    await expect(page.getByText(/empezó/)).toHaveCount(0)
    await irAlPaso(page, 'como')
    await expect(page.getByText(motivo)).toHaveCount(1)
    await expect(page.getByText(/empezó/)).toHaveCount(0)
    await expect(page.getByRole('button', { name: '85 %', exact: true })).toHaveCount(0)
    await capturar(page, 'punta-editar-borrador-con-tarjetas')
    await irAlPaso(page, 'cancha')
    await expect(page.getByRole('button', { name: /^Cambiar la cancha/ })).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'Buscar cancha' })).toHaveCount(0)
    // El servidor tampoco lo deja: 18 → 9 con tarjetas armadas responde el motivo real.
    const { data: fila } = await adminDePruebas().from('tournaments').select('course_id, format, date_start').eq('id', torneoId).single()
    const t = fila as { course_id: string; format: string; date_start: string }
    const res = await page.request.patch(`/api/torneos/${slug}/edicion`, { data: {
      name: RENOMBRADO, courseId: t.course_id, format: t.format, modo: 'neto', holeCount: 9, hoyoInicio: 1, coverImageUrl: null,
      dateStart: t.date_start.slice(0, 10), candados: { estructuraBloqueada: false, canchaBloqueada: false },
    } })
    expect(res.status()).toBe(409)
    expect((await res.json()).message).toBe(`${motivo} Recarga la página.`)
  } finally {
    await ponerEstado('in_progress')
  }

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

test('un club de varios recorridos: crear el torneo en Rocas combinando el Roja de ida y el Azul de vuelta', async ({ page }) => {
  // Pantalla 11 de crear torneo v4: se elige el club, después «Combinar» y el recorrido de cada nueve. El torneo queda en
  // la ficha FedeGolf de esa combinación («Roja - Azul»), con sus 18 hoyos y sus tees.
  await page.setViewportSize({ width: 390, height: 844 })
  const { data: ficha, error } = await adminDePruebas().from('courses').select('id')
    .eq('nombre', 'C.G. Rocas De Santo Domingo - Roja - Azul (VARONES)').single()
  expect(error).toBeNull()
  const nombre = `${PREFIJO_TOQUES} Rocas combinado`

  await page.goto('/organizador/nuevo')
  await expect(page.locator('#t-name')).toBeFocused({ timeout: 30_000 })
  await page.locator('#t-name').fill(nombre)
  await page.locator('#t-date').fill(fechaEn(10))
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await elegirCanchaEnElPaso(page, 'Rocas', /^C\.G\. Rocas De Santo Domingo/)
  await expect(page.getByTestId('paso-cancha-club')).toContainText('5 recorridos')

  const cancha = page.getByRole('group', { name: 'Cancha' })
  await cancha.getByRole('button', { name: 'Combinar', exact: true }).click()
  const ida = page.getByRole('group', { name: /^Front 9 · Out/ })
  const vuelta = page.getByRole('group', { name: /^Back 9 · In/ })
  await expect(ida.getByRole('button', { name: 'Azul', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(vuelta.getByRole('button', { name: 'Blanca', exact: true })).toHaveAttribute('aria-pressed', 'true')
  // El nueve que no se puede de vuelta dice por qué en pantalla.
  await expect(vuelta.getByText('Azul ya es el Front 9: no se repite.')).toBeVisible()
  await capturar(page, '11-paso-cancha-combinar')
  // La nota del mockup y el aviso del tee, bajo los nueves: a 390 px quedan detrás del pie pegajoso de «Siguiente» (Playwright la da por
  // visible sin hacer scroll, y la captura de página completa tampoco la muestra). Se baja al final, como haría el
  // organizador, y ahí tienen que quedar enteros sobre el pie.
  const nota = page.getByText('Azul, Blanca y Roja son nombres de recorrido, no de tee.')
  const tee = page.getByText('El tee no va acá: sale de la categoría de cada jugador o del que le asignes al inscribirlo.')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(nota).toBeInViewport({ ratio: 1 })
  await expect(tee).toBeInViewport({ ratio: 1 })
  const barra = await page.getByRole('button', { name: 'Siguiente', exact: true }).boundingBox()
  const caja = await tee.boundingBox()
  expect(caja!.y + caja!.height, 'el aviso del tee no queda tapado por la barra de «Siguiente»').toBeLessThanOrEqual(barra!.y)
  await capturar(page, '11-paso-cancha-combinar-nota')

  await ida.getByRole('button', { name: 'Roja', exact: true }).click()
  await expect(vuelta.getByRole('button', { name: /Roja/ })).toHaveAttribute('aria-disabled', 'true')
  await vuelta.getByRole('button', { name: 'Azul', exact: true }).click()
  await expect(vuelta.getByRole('button', { name: 'Azul', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await capturar(page, '11-paso-cancha-roja-azul')

  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await page.getByRole('button', { name: 'Neto', exact: true }).click()
  const crear = page.getByRole('button', { name: /Crear torneo/ })
  await expect(crear).toBeEnabled({ timeout: 20_000 })
  await crear.click()
  await page.waitForURL(/\/organizador\/[^/]+\/jugadores/, { timeout: 60_000 })
  const { data: creado } = await adminDePruebas().from('tournaments').select('course_id, hole_count')
    .eq('organizer_id', await getTestUserId()).eq('name', nombre).single()
  expect(creado).toMatchObject({ course_id: ficha!.id, hole_count: 18 })

  // «Editar torneo» de un torneo combinado a 9 hoyos por el 10 (uno de antes de esta pantalla: crear lo pasa al 1).
  // Se arma en la base de pruebas (`formato_juego` es la columna que manda: van las dos). «Recorrido» marca la vuelta
  // que se juega (Azul); elegir otro nueve y guardar deja la ficha de esa vuelta con `hoyo_inicio` en 10.
  const slug = new URL(page.url()).pathname.split('/')[2]
  const { data: porElDiez, error: errPorElDiez } = await adminDePruebas().from('tournaments')
    .update({ hole_count: 9, hoyo_inicio: 10, format: 'scramble', formato_juego: 'scramble' }).eq('slug', slug)
    .select('hole_count, hoyo_inicio, format')
  expect(errPorElDiez).toBeNull()
  expect(porElDiez).toEqual([{ hole_count: 9, hoyo_inicio: 10, format: 'scramble' }])
  await page.goto(`/organizador/${slug}/editar`)
  await irAlPaso(page, 'cancha')
  const recorrido = page.getByRole('group', { name: 'Recorrido' })
  await expect(recorrido.getByRole('button', { name: 'Azul', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(recorrido.getByRole('button', { name: 'Roja', exact: true })).toHaveAttribute('aria-pressed', 'false')
  const carpeta = process.env.TOQUES_CAPTURAS
  if (carpeta) {
    for (const ancho of [390, 320]) {
      await page.setViewportSize({ width: ancho, height: 844 })
      for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
        await ponerTema(page, t)
        await page.waitForTimeout(400)
        await page.screenshot({ path: `${carpeta}/editar-recorrido-por-el-10-${ancho}-${sufijo}.png`, fullPage: true })
      }
    }
    await ponerTema(page, 'light')
  }
  await expect(page.getByText('Se sale por el 10 (Back 9).')).toBeVisible()
  await recorrido.getByRole('button', { name: 'Blanca', exact: true }).click()
  await expect(recorrido.getByRole('button', { name: 'Blanca', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  // Roja - Azul pasa a Roja - Blanca (se conserva la ida): Blanca de vuelta, saliendo por el 10.
  await expect.poll(async () => {
    const { data } = await adminDePruebas().from('tournaments').select('hole_count, hoyo_inicio, courses(nombre)').eq('slug', slug).single()
    return data
  }, { timeout: 15_000 }).toMatchObject({ hole_count: 9, hoyo_inicio: 10, courses: { nombre: expect.stringMatching(/Roja - Blanca/) } })
})

test('paso «Cancha» de otros clubes: 9 hoyos combinando, Marbella, Las Brisas y la ficha manual de Rocas', async ({ page }) => {
  // Solo recorre el paso (no crea torneos): capturas de pantalla 11 para la revisión visual, y que cada club se ofrezca.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/organizador/nuevo')
  await expect(page.locator('#t-name')).toBeFocused({ timeout: 30_000 })
  await page.locator('#t-name').fill(`${PREFIJO_TOQUES} Otros clubes`)
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()

  await elegirCanchaEnElPaso(page, 'Rocas', /^C\.G\. Rocas De Santo Domingo/)
  await page.getByRole('group', { name: 'Cancha' }).getByRole('button', { name: 'Combinar', exact: true }).click()
  await page.getByRole('group', { name: 'Hoyos' }).getByRole('button', { name: '9 hoyos', exact: true }).click()
  const recorrido = page.getByRole('group', { name: 'Recorrido' })
  await expect(recorrido.getByRole('button', { name: 'Azul', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('group', { name: /^Back 9 · In/ })).toHaveCount(0)
  await capturar(page, '11-paso-cancha-9-hoyos-combinando')

  await elegirCanchaEnElPaso(page, 'Marbella', /^Marbella C\.C\./)
  await expect(page.getByTestId('paso-cancha-club')).toContainText('recorridos')
  await capturar(page, '11-paso-cancha-marbella')

  await elegirCanchaEnElPaso(page, 'Brisas De Santo', /^C\.G\. Las Brisas De Santo Domingo/)
  await expect(page.getByTestId('paso-cancha-club')).toContainText('recorridos')
  await capturar(page, '11-paso-cancha-brisas')

  // En 18 hoyos: Las Brisas combina con Front 9 y Back 9; Marbella, sin juego limpio de nueves, solo ofrece sus fichas.
  await page.getByRole('group', { name: 'Hoyos' }).getByRole('button', { name: '18 hoyos', exact: true }).click()
  await expect(page.getByRole('group', { name: /^Back 9 · In/ })).toBeVisible()
  await capturar(page, '11-paso-cancha-brisas-18-hoyos')
  await elegirCanchaEnElPaso(page, 'Marbella', /^Marbella C\.C\./)
  await expect(page.getByRole('group', { name: /^Back 9 · In/ })).toHaveCount(0)
  await capturar(page, '11-paso-cancha-marbella-18-hoyos')

  // La ficha manual (no FedeGolf) no se combina: se elige entera y el paso avisa lo que le falta.
  await elegirCanchaEnElPaso(page, 'Rocas de Santo', /^Club de Golf Rocas de Santo Domingo/)
  await expect(page.getByRole('group', { name: 'Cancha' })).toHaveCount(0)
  await capturar(page, '11-paso-cancha-rocas-manual')
})

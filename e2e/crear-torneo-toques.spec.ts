import { test, expect, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { getTestUserId } from './helpers/ronda-fixture'
import { ContadorDeToques, esperarListoParaIniciar } from './helpers/contador-de-toques'
import { borrarTorneosDePrueba, capturar, EQUIPOS, fechaEn, listaParaPegar, ponerTema, PREFIJO_TOQUES, sembrarCanchaDeSiempre } from './helpers/crear-torneo-toques'

/**
 * Cuántos toques cuesta dejar un torneo listo para iniciar (misión del 16-dic-2026,
 * docs/superpowers/specs/2026-12-16-mision-crear-torneo.md). Cada escenario recorre el camino más corto que ofrece la
 * app y falla si supera su TECHO. El techo solo baja: si un cambio lo sube, sobra un paso.
 *
 * Metas de la misión: A ≤ 12, B ≤ 30, C ≤ 6.
 */
// B sube de 26 a 27 por un toque intencional: «Traer jugadores de otro torneo» va plegado al final (decisión de Juanjo
// del 18-dic: traer de otro torneo es la alternativa última; d3fba391d) y abrirlo es un toque del organizador.
// C sigue en 6: «Repetir trae siempre» (decisión de Juanjo del 18-dic): el torneo que se repite se ofrece aunque esté en
// borrador, y el bloque parte abierto con solo ese torneo.
const TECHO = { A: 11, B: 27, C: 6 }

test.describe.configure({ mode: 'serial' })
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.setTimeout(6 * 60_000)

const NOMBRE_A = `${PREFIJO_TOQUES} Individual`

test.beforeAll(async () => {
  await borrarTorneosDePrueba(adminDePruebas())
  // El organizador de verdad ya jugó en su club: el paso «Cancha» le propone la de su último torneo.
  await sembrarCanchaDeSiempre(adminDePruebas())
})
test.afterAll(async () => { await borrarTorneosDePrueba(adminDePruebas()) })

function revisarTecho(escenario: keyof typeof TECHO, t: ContadorDeToques, avisos: string[]) {
  process.stdout.write(`\n[toques] Escenario ${escenario}: ${t.n} (techo ${TECHO[escenario]})\n${t.resumen()}\n${avisos.map((a) => `  aviso: ${a}\n`).join('')}\n`)
  expect(t.n, `toques del escenario ${escenario}:\n${t.resumen()}`).toBeLessThanOrEqual(TECHO[escenario])
}

async function abrirNuevoTorneo(page: Page, t: ContadorDeToques) {
  await page.goto('/organizador')
  await t.tocar(page.getByRole('main').getByRole('link', { name: /Crear torneo/ }).first(), 'Crear torneo (Mis torneos)')
}

/** El editor abre solo, con el cursor en el nombre. `paso`: el aviso del evento que tiene que mostrar. */
async function editorAbierto(page: Page, paso?: string) {
  if (paso) await expect(page.getByTestId('nuevo-evento-aviso')).toContainText(paso, { timeout: 60_000 })
  await expect(page.locator('#t-name')).toBeFocused({ timeout: 30_000 })
  await capturar(page, `editor-recien-abierto${paso ? '-segundo' : ''}`)
}

/** Paso «Cancha»: la de su último torneo ya viene propuesta; si no, el buscador abre con el cursor. */
async function elegirCancha(page: Page, t: ContadorDeToques) {
  await expect(page.getByTestId('paso-cancha-club').or(page.getByRole('textbox', { name: 'Buscar cancha' }))).toBeVisible({ timeout: 15_000 })
  if (await page.getByTestId('paso-cancha-club').isVisible()) {
    await expect(page.getByTestId('paso-cancha-club')).toContainText('Leones')
    return
  }
  await t.escribir(page.getByRole('textbox', { name: 'Buscar cancha' }), 'Leones', 'Buscar cancha')
  await t.tocar(page.locator('div[style*="cursor: pointer"]').filter({ hasText: /Leones/ }).first(), 'Elegir la cancha')
}

async function siguiente(page: Page, t: ContadorDeToques) {
  await t.tocar(page.getByRole('button', { name: 'Siguiente', exact: true }), 'Siguiente')
}

async function crear(page: Page, t: ContadorDeToques) {
  const boton = page.getByRole('button', { name: /Crear torneo/ })
  await expect(boton).toBeEnabled({ timeout: 20_000 })
  await t.tocar(boton, 'Crear torneo')
}

/** Sin inscritos, la lista se pega en la misma pestaña; el segundo equipo de una copa entra por «Agregar jugador». */
async function pegarLista(page: Page, t: ContadorDeToques, lista: string, n: number) {
  // Sin rodeos: si la pantalla no abre en Inscritos, cambiar de pestaña es un toque y tiene que contarse.
  await page.locator('#alta-lista').waitFor({ timeout: 30_000 })
  await t.escribir(page.locator('#alta-lista'), lista, 'Pegar la lista')
  // Antes de leer los tees de la cancha no se puede agregar: sin esta espera el paso del tee no se contaba.
  await expect(page.getByText('Leyendo los tees de la cancha…')).toHaveCount(0, { timeout: 30_000 })
  const tees = page.getByRole('radiogroup', { name: 'Tee de salida' })
  if (await tees.count() && !(await tees.locator('[aria-checked="true"], :checked').count())) {
    await capturar(page, `lista-${n}`)
    await t.tocar(tees.getByRole('radio').first(), 'Tee de toda la lista')
  }
  await t.tocar(page.getByRole('button', { name: `Agregar ${n} jugadores` }), 'Agregar los jugadores')
  await expect(page.getByRole('heading', { name: `${n} inscritos` })).toBeVisible({ timeout: 180_000 })
}

/**
 * Los jugadores de otro torneo, con su índice y su tee. `plegado`: «Traer de otro torneo» va al final y plegado
 * (d3fba391d) y abrirlo es un toque más; con «Repetir» parte abierto (Juanjo, 18-dic) y no cuesta nada.
 */
async function traer(page: Page, t: ContadorDeToques, n: number, torneo: string, plegado = true) {
  const resumen = page.locator('summary', { hasText: 'Traer jugadores de otro torneo' })
  await resumen.waitFor({ timeout: 30_000 })
  const bloque = page.locator('details', { has: resumen })
  if (plegado) {
    await expect(bloque).not.toHaveAttribute('open', /.*/)
    await resumen.scrollIntoViewIfNeeded()
    await t.tocar(resumen, 'Abrir «Traer jugadores de otro torneo»')
  } else {
    await expect(bloque, 'con «Repetir» el bloque parte abierto').toHaveAttribute('open', /.*/)
    await expect(bloque.getByRole('button', { name: /^Traer / }), 'y ofrece solo el torneo que se repite').toHaveCount(1)
  }
  const boton = page.getByRole('button', { name: `Traer los ${n} de «${torneo}»` })
  await boton.waitFor({ timeout: 30_000 })
  await boton.scrollIntoViewIfNeeded()
  await capturar(page, `traer-${n}`)
  await t.tocar(boton, 'Traer los jugadores del otro torneo')
  await expect(page.getByRole('heading', { name: `${n} inscritos` })).toBeVisible({ timeout: 180_000 })
}

/** El paso que sigue a la lista está en la misma pestaña: un toque arma todo, con horas. */
async function armarTodo(page: Page, t: ContadorDeToques, boton: string, hecho: string | RegExp) {
  await expect(page.getByRole('button', { name: boton, exact: true })).toBeInViewport({ timeout: 30_000 })
  await capturar(page, `armar-antes-${boton.replace(/[^a-z0-9]+/gi, '-')}`)
  await t.tocar(page.getByRole('button', { name: boton, exact: true }), 'Armar los grupos')
  await expect(page.getByText(hecho).first()).toBeVisible({ timeout: 60_000 })
  await capturar(page, `armar-despues-${boton.replace(/[^a-z0-9]+/gi, '-')}`)
}

async function torneoIndividual(page: Page, t: ContadorDeToques, nombre: string) {
  await abrirNuevoTorneo(page, t)
  await editorAbierto(page)
  await t.escribir(page.locator('#t-name'), nombre, 'Nombre')
  await t.fecha(page.locator('#t-date'), fechaEn(7), 'Fecha')
  await siguiente(page, t)
  await elegirCancha(page, t)
  await siguiente(page, t)
  await t.tocar(page.getByRole('button', { name: 'Neto', exact: true }), 'Neto')
  await crear(page, t)
}

test('A · torneo individual con 24 jugadores pegados y grupos armados', async ({ page }) => {
  const t = new ContadorDeToques()
  await torneoIndividual(page, t, NOMBRE_A)
  await pegarLista(page, t, listaParaPegar(0, 24), 24)
  await armarTodo(page, t, 'Armar 6 grupos', '6 grupos armados, con hora de salida.')
  revisarTecho('A', t, await esperarListoParaIniciar(page))
})

test('A con 100 · cuesta los mismos toques que con 24', async ({ page }) => {
  const t = new ContadorDeToques()
  await torneoIndividual(page, t, `${PREFIJO_TOQUES} Cien`)
  await pegarLista(page, t, listaParaPegar(0, 100), 100)
  await armarTodo(page, t, 'Armar 25 grupos', '25 grupos armados, con hora de salida.')
  revisarTecho('A', t, await esperarListoParaIniciar(page))
})

test('B · evento de dos torneos: Ryder y parejas', async ({ page }) => {
  const t = new ContadorDeToques()
  await abrirNuevoTorneo(page, t)
  await t.tocar(page.getByTestId('nuevo-otras-formas'), 'Otras formas de empezar')
  await t.tocar(page.getByTestId('nuevo-evento-dos-formatos'), 'Evento de dos torneos')
  await t.escribir(page.getByTestId('nuevo-evento-nombre'), `${PREFIJO_TOQUES} Evento`, 'Nombre del evento')
  await t.tocar(page.getByTestId('nuevo-evento-empezar'), 'Crear el torneo 1')

  await editorAbierto(page)
  await t.escribir(page.locator('#t-name'), `${PREFIJO_TOQUES} Ryder`, 'Nombre')
  await t.fecha(page.locator('#t-date'), fechaEn(14), 'Fecha')
  await siguiente(page, t)
  await elegirCancha(page, t)
  await siguiente(page, t)
  await t.tocar(page.getByRole('radio', { name: 'Match Play', exact: true }), 'Formato')
  await t.tocar(page.getByRole('radio', { name: 'Dos equipos', exact: true }), 'Dos equipos')
  // «Dos equipos» deja el cursor en el primero: escribirlo no cuesta un toque.
  await expect(page.getByRole('textbox', { name: 'Equipo 1', exact: true })).toBeFocused()
  await t.escribir(page.getByRole('textbox', { name: 'Equipo 1', exact: true }), EQUIPOS[0], 'Nombre de un equipo')
  await t.escribir(page.getByRole('textbox', { name: 'Equipo 2', exact: true }), EQUIPOS[1], 'Nombre de un equipo')
  await t.tocar(page.getByRole('button', { name: 'Neto', exact: true }), 'Neto')
  await crear(page, t)

  await editorAbierto(page, 'Torneo 2 de 2')
  await t.escribir(page.locator('#t-name'), `${PREFIJO_TOQUES} Parejas`, 'Nombre')
  // Fecha y cancha vienen del torneo 1: se salta directo a «Cómo se juega».
  await t.tocar(page.getByTestId('paso-como'), 'Paso «Cómo se juega»')
  await t.tocar(page.getByRole('radio', { name: 'Scramble', exact: true }), 'Formato')
  await t.tocar(page.getByRole('button', { name: 'Neto', exact: true }), 'Neto')
  await crear(page, t)

  await page.waitForURL(/\/organizador\/evento\//, { timeout: 60_000 })
  await t.tocar(page.getByRole('link', { name: 'Preparar', exact: true }).nth(0), 'Entrar a preparar un torneo')
  // Ningún equipo viene marcado: pegar una lista sin equipos no puede mandar a todos al primero.
  await expect(page.getByRole('radio', { name: EQUIPOS[0], exact: true })).not.toBeChecked({ timeout: 30_000 })
  await pegarLista(page, t, `${EQUIPOS[0]}:\n${listaParaPegar(0, 8)}\n\n${EQUIPOS[1]}:\n${listaParaPegar(8, 16)}`, 16)
  await armarTodo(page, t, 'Armar matches (16 jugadores)', 'Matches armados')
  const avisosDelRyder = await esperarListoParaIniciar(page)

  await t.tocar(page.locator('a[href^="/organizador/evento/"]').first(), 'Volver al evento')
  await t.tocar(page.getByRole('link', { name: 'Preparar', exact: true }).nth(1), 'Entrar a preparar un torneo')
  await traer(page, t, 16, `${PREFIJO_TOQUES} Ryder`)
  await armarTodo(page, t, 'Armar 8 parejas', '8 parejas armadas, con hora de salida.')
  revisarTecho('B', t, [...avisosDelRyder, ...(await esperarListoParaIniciar(page))])
})

/**
 * La lista de WhatsApp tal como llega: se ve lo entendido y cada duda se arregla en un toque. No cuenta toques ni agrega a
 * nadie; va dentro de un escenario porque la app deja crear cinco torneos por hora y los escenarios ya los usan.
 */
async function revisarListaSucia(page: Page) {
  await page.locator('#alta-lista').waitFor({ timeout: 30_000 })
  await page.locator('#alta-lista').fill([
    'Domingo 20/12', '1. Andrés Prueba 18,5', '2) Benjamín Ensayo - 12 - azul', '- Carlos Muestra +56 9 8765 4321', '✅ Diego Ejemplo +1,2',
    'Eduardo\tSimulado\t185', 'andres prueba', 'Modelo Soto, Felipe, 9.4',
  ].join('\n'))
  const entendido = page.getByRole('list', { name: 'Se agregan' })
  await expect(entendido).toContainText('fuera de rango')
  await expect(entendido).not.toContainText('Domingo')
  await page.getByRole('button', { name: 'Sí, son sus nombres' }).scrollIntoViewIfNeeded()
  await capturar(page, 'lista-dudas')
  await page.getByRole('button', { name: 'Usar 18.5' }).click()
  await page.getByRole('button', { name: 'Dejar uno de cada uno' }).click()
  await page.getByRole('button', { name: 'Sí, son sus nombres' }).click()
  await expect(entendido).not.toContainText('fuera de rango')
  await expect(entendido).toContainText('Felipe Modelo Soto')
  await entendido.scrollIntoViewIfNeeded()
  await capturar(page, 'lista-entendida')
}

test('C · repetir un torneo anterior con otra fecha y los mismos jugadores', async ({ page }) => {
  const t = new ContadorDeToques()
  await page.goto('/organizador')
  await page.getByRole('link', { name: `Repetir ${NOMBRE_A}`, exact: true }).scrollIntoViewIfNeeded()
  await capturar(page, 'mis-torneos-repetir')
  await t.tocar(page.getByRole('link', { name: `Repetir ${NOMBRE_A}`, exact: true }), 'Repetir (Mis torneos)')
  await expect(page.locator('#t-name')).toHaveValue(NOMBRE_A, { timeout: 30_000 })
  await capturar(page, 'repetido')
  await t.fecha(page.locator('#t-date'), fechaEn(21), 'Fecha')
  await crear(page, t)
  await revisarListaSucia(page)
  await page.locator('#alta-lista').fill('')
  // El torneo A quedó en borrador: «Repetir trae siempre» (Juanjo, 18-dic) igual lo ofrece, abierto y solo.
  const carpeta = process.env.TOQUES_CAPTURAS
  if (carpeta) {
    const telefono = page.viewportSize()
    const tema = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
    await page.setViewportSize({ width: 390, height: telefono?.height ?? 844 })
    // Sin el aviso «Torneo creado» y con el botón al centro: ni el aviso ni la barra fija tapan el bloque abierto. Se
    // centra en cada tema (capturar() cambia el ancho y pierde el scroll).
    await expect(page.getByText('Torneo creado')).toBeHidden({ timeout: 15_000 })
    for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
      await ponerTema(page, t)
      await page.getByRole('button', { name: `Traer los 24 de «${NOMBRE_A}»` })
        .evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${carpeta}/traer-repetir-390-${sufijo}.png` })
    }
    if (tema === 'light' || tema === 'dark') await ponerTema(page, tema)
    if (telefono) await page.setViewportSize(telefono)
  }
  await traer(page, t, 24, NOMBRE_A, false)
  await armarTodo(page, t, 'Armar 6 grupos', '6 grupos armados, con hora de salida.')
  revisarTecho('C', t, await esperarListoParaIniciar(page))
})

/** No cuenta toques: lo que ya existía tiene que seguir abriendo con el arranque directo. */
test('un borrador viejo se abre con lo suyo, y asomarse a «Crear torneo» no deja borradores en blanco', async ({ page }) => {
  const admin = adminDePruebas()
  const dueno = await getTestUserId()
  const viejo = `${PREFIJO_TOQUES} Borrador viejo`
  const { error } = await admin.from('tournament_drafts').insert({
    owner_id: dueno, status: 'draft', version: 4,
    // Como los guardaba el editor anterior: formato y fecha elegidos, cancha sin elegir.
    config: {
      schema_version: 1, name: viejo, date_start: fechaEn(30), cover_image_url: null, format: 'stableford', modo: 'neto', use_handicap: true,
      categories: [{ id: crypto.randomUUID(), name: 'General', handicap_min: 0, handicap_max: 54, gender: null }],
      rounds: [{ round_number: 1, date: fechaEn(30), course_id: null, hole_count: 18, tee_assignment_mode: 'per_player' }],
      registration: { mode: 'open_with_code' }, prizes: [], is_practice: false, pending_confirmations: [],
    },
  })
  expect(error).toBeNull()
  const cuantos = async () => (await admin.from('tournament_drafts').select('id', { count: 'exact', head: true }).eq('owner_id', dueno).eq('status', 'draft')).count

  await page.goto('/organizador/nuevo')
  await editorAbierto(page)
  const antes = await cuantos()
  await expect(page).toHaveURL(/draft=/)
  const enBlanco = new URL(page.url()).searchParams.get('draft')
  await page.goto('/organizador')
  await expect(page.getByRole('link', { name: new RegExp(viejo) })).toBeVisible()
  // Por id: otros specs dejan borradores sin nombre con algo elegido, y esos sí se listan.
  await expect(page.locator(`a[href*="${enBlanco}"]`)).toHaveCount(0)
  await page.goto('/organizador/nuevo')
  await editorAbierto(page)
  expect(await cuantos()).toBe(antes)

  // «Otras formas de empezar» abre todas las otras formas de empezar, el evento de dos torneos incluido.
  await page.getByTestId('nuevo-otras-formas').click()
  await expect(page.getByRole('heading', { name: 'Empezar con plantilla' })).toBeVisible()
  await capturar(page, 'otras-formas')
  await page.getByTestId('nuevo-evento-dos-formatos').click()
  await expect(page.getByTestId('nuevo-evento-nombre')).toBeFocused()
  await capturar(page, 'evento-en-el-editor')
  await page.getByRole('button', { name: 'Volver al torneo' }).click()
  await expect(page.locator('#t-name')).toHaveValue('')

  // Lo que ya escribió entra con él al evento; y dentro del evento se puede seguir otro borrador.
  await page.locator('#t-name').fill(`${PREFIJO_TOQUES} Escrito antes`)
  await page.getByTestId('nuevo-otras-formas').click()
  await page.getByTestId('nuevo-evento-dos-formatos').click()
  await page.getByTestId('nuevo-evento-nombre').fill(`${PREFIJO_TOQUES} Evento tardío`)
  await page.getByTestId('nuevo-evento-empezar').click()
  await expect(page.getByTestId('nuevo-evento-aviso')).toContainText('Torneo 1 de 2', { timeout: 30_000 })
  await expect(page.locator('#t-name')).toHaveValue(`${PREFIJO_TOQUES} Escrito antes`, { timeout: 30_000 })

  await page.goto(`/organizador/nuevo?evento=${encodeURIComponent(`${PREFIJO_TOQUES} Otro evento`)}`)
  await expect(page.locator('#t-name')).toBeFocused({ timeout: 30_000 })
  await expect(page.locator('#t-name')).toBeInViewport({ ratio: 1 })
  await capturar(page, 'evento-otras-formas')
  await page.getByTestId('nuevo-otras-formas').click()
  await expect(page.getByRole('button', { name: new RegExp(viejo) })).toBeVisible()
  await page.getByRole('button', { name: 'Volver al torneo' }).click()

  await page.goto('/organizador')
  await page.getByRole('link', { name: new RegExp(viejo) }).click()
  await expect(page.locator('#t-name')).toHaveValue(viejo, { timeout: 30_000 })
  await expect(page.locator('#t-date')).toHaveValue(fechaEn(30))
  await page.getByTestId('paso-como').click()
  await expect(page.getByRole('button', { name: 'Neto', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('nuevo-otras-formas')).toHaveCount(0)
})

import { test, expect, type Locator, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { alPaso1 } from './helpers/nueva-ronda'
import { cleanupRondaFixture, createEphemeralUser, createRondaFixture, deleteEphemeralUser, getTestUserId } from './helpers/ronda-fixture'

/**
 * Paso 2 de «Nueva ronda» en dos pasos (docs/plans/2027-01-01-nueva-ronda-dos-pasos.md): la ronda se crea de verdad en la base
 * de pruebas y el cuerpo del `POST` es idéntico al que manda la pantalla clásica con los mismos datos. Más los casos borde:
 * cuenta sin índice, varón sin Rojo, tees que no cargan y «atrás»/«adelante».
 *
 * La pantalla clásica se llena igual, pero su `POST` se corta: solo se compara.
 */
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.describe.configure({ mode: 'default' })
test.setTimeout(90_000)

const CREAR = '**/api/ronda-libre/create'
let userId = ''
let desde = ''
let previa = ''

const vista = (page: Page, v: string) => expect(page.locator('[data-vista]')).toHaveAttribute('data-vista', v)
const boton = (en: Page | Locator, name: string | RegExp) => en.getByRole('button', { name, exact: typeof name === 'string' })
const cta = (page: Page) => page.locator('#nueva-ronda-cta')
const lista = (page: Page) => page.getByRole('list', { name: 'Jugadores' }).getByRole('listitem')
const hoja = (page: Page) => page.getByRole('dialog')
/** Su fila, que pide el índice en el cuadro del HCP y abre su ficha. */
const filaDe = (page: Page, n: number) => boton(lista(page).nth(n), /Índice/)

test.beforeAll(async () => {
  userId = await getTestUserId()
  // Su última ronda: trae la cancha (Los Leones, blanco) y a los de «Has jugado con».
  previa = (await createRondaFixture({ creadorUserId: userId, invitados: ['Andrés Prueba', 'Benjamín Ensayo'] })).id
  const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', previa)
  if (error) throw new Error(`no se pudo finalizar la ronda previa: ${error.message}`)
  desde = new Date().toISOString()
})
test.afterAll(async () => {
  if (desde) {
    const { data } = await adminDePruebas().from('rondas_libres').select('id').eq('creador_id', userId).gte('created_at', desde)
    for (const { id } of data ?? []) await cleanupRondaFixture(id)
  }
  if (previa) await cleanupRondaFixture(previa)
})

async function abrir(page: Page, pantalla: 'dos-pasos' | 'clasica', formato: 'Stroke Play' | 'Match Play', modo: 'Neto' | 'Gross' = 'Neto') {
  await page.route('**/api/ronda-libre/pantalla', r => r.fulfill({ json: { pantalla: 'a_pedido' } }))
  await page.goto(`/ronda-libre/nueva?pantalla=${pantalla}`)
  if (pantalla === 'dos-pasos') await alPaso1(page)
  await expect(boton(page, /^Cambiar la cancha/)).toBeVisible({ timeout: 30_000 })
  await boton(page, new RegExp(`^${formato}`)).click()
  await boton(page, new RegExp(`^${modo}`)).click()
  if (pantalla === 'dos-pasos') {
    await boton(page, 'Elegir jugadores').click()
    await vista(page, 'paso2')
  }
}

/** Llena la hoja abierta de un jugador, en cualquiera de las dos pantallas. */
async function llenar(page: Page, { indice, hcp, tee }: { indice?: string; hcp?: string; tee?: string }) {
  if (hcp) {
    await boton(hoja(page), 'HCP a mano').click()
    await hoja(page).getByRole('textbox', { name: /^HCP/ }).fill(hcp)
  }
  if (indice) await hoja(page).getByLabel('Índice', { exact: true }).fill(indice)
  if (tee) await boton(hoja(page), new RegExp(`^${tee}`)).click()
  await boton(hoja(page), 'Listo').click()
  await expect(hoja(page)).toHaveCount(0)
}

/** Toca «Ir al hoyo» y devuelve el cuerpo del `POST`. En la clásica se corta; en la nueva la ronda se crea. */
async function crear(page: Page, deVerdad: boolean) {
  const cuerpos: Record<string, unknown>[] = []
  await page.unroute(CREAR)
  await page.route(CREAR, r => {
    cuerpos.push(r.request().postDataJSON())
    return deVerdad ? r.fallback() : r.abort()
  })
  await expect(cta(page)).toHaveText(/^Ir al hoyo 1$/, { timeout: 20_000 })
  // Doble toque con guante: una sola ronda.
  await cta(page).dblclick()
  if (deVerdad) await page.waitForURL(/\/ronda-libre\/[^/]+\/score(-grupo)?(\?|$)/, { timeout: 30_000 })
  await expect.poll(() => cuerpos.length).toBeGreaterThan(0)
  if (deVerdad) expect(cuerpos).toHaveLength(1)
  return cuerpos[0]
}

async function enLaBase() {
  const { data } = await adminDePruebas().from('rondas_libres')
    .select('formato_juego, modo_juego, ronda_libre_jugadores(nombre)').eq('creador_id', userId).neq('id', previa).gte('created_at', desde).order('created_at', { ascending: false })
  return data ?? []
}

test('Stroke Play Neto con 3: la crea, con el mismo cuerpo que la clásica', async ({ page }) => {
  await abrir(page, 'clasica', 'Stroke Play')
  await boton(page, /^Agregar el índice de/).first().click()
  await llenar(page, { indice: '12.4' })
  await page.getByLabel('Nombre del jugador 2').fill('Andrés Prueba')
  await page.getByLabel('Nombre del jugador 3').fill('Lalo Invitado')
  await boton(page, 'Agregar el índice de Andrés Prueba').click()
  await llenar(page, { indice: '+2.1', tee: 'Azul' })
  await boton(page, 'Agregar el índice de Lalo Invitado').click()
  await llenar(page, { hcp: '14' })
  const clasica = await crear(page, false)

  await abrir(page, 'dos-pasos', 'Stroke Play')
  await filaDe(page, 0).click()
  await llenar(page, { indice: '12.4' })
  await boton(page, 'Agregar jugador').click()
  await vista(page, 'agregar')
  await boton(page, /^Andrés Prueba/).click()
  await page.getByLabel('Nombre').fill('Lalo Invitado')
  await boton(page, 'Agregar a Lalo Invitado sin cuenta').click()
  await vista(page, 'ficha')
  await boton(page, 'HCP a mano').click()
  await page.getByLabel('HCP', { exact: true }).fill('14')
  await boton(page, 'Agregar 2 jugadores').click()
  await vista(page, 'paso2')
  await expect(lista(page)).toHaveCount(3)
  await boton(lista(page), /Andrés Prueba/).click()
  await hoja(page).getByLabel('Índice', { exact: true }).fill('2.1')
  await boton(hoja(page), 'Índice plus').click()
  await llenar(page, { tee: 'Azul' })
  await expect(lista(page).filter({ hasText: 'Andrés' })).toContainText('Índice +2.1')
  await expect(page.getByRole('note')).toHaveCount(0)
  const nueva = await crear(page, true)

  expect(nueva).toEqual(clasica)
  expect((nueva.jugadores as { nombre: string }[]).map(j => j.nombre).slice(1)).toEqual(['Andrés Prueba', 'Lalo Invitado'])
  const rondas = await enLaBase()
  expect(rondas).toHaveLength(1)
  expect(rondas[0]).toMatchObject({ formato_juego: 'stroke_play', modo_juego: 'neto' })
  expect(rondas[0].ronda_libre_jugadores).toHaveLength(3)
})

/** El género del usuario de pruebas, solo para esta página: su perfil es de todas las corridas. */
const conGenero = (page: Page, genero: 'M' | 'F') => page.route(/\/rest\/v1\/profiles/, async r => {
  const respuesta = await r.fetch()
  const perfil = await respuesta.json().catch(() => null)
  const poner = (p: object) => ({ ...p, genero })
  await r.fulfill({ response: respuesta, json: Array.isArray(perfil) ? perfil.map(poner) : perfil && poner(perfil) })
})
const DAMAS = '348ce623-f548-4605-b050-5f8d1e02981b'

test('la última ronda fue en la carta de damas y juega un varón: se crea con la ficha de varones, igual en las dos pantallas', async ({ page }) => {
  const deDamas = await createRondaFixture({ creadorUserId: userId, invitados: [] })
  try {
    const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada', course_id: DAMAS, tees: 'rojo' }).eq('id', deDamas.id)
    expect(error).toBeNull()
    await conGenero(page, 'M')
    await abrir(page, 'clasica', 'Stroke Play')
    await boton(page, /^Agregar el índice de/).first().click()
    await llenar(page, { indice: '12.4' })
    const clasica = await crear(page, false)
    expect(clasica).toMatchObject({ course_id: deDamas.course_id, modo_juego: 'neto', jugadores: [{ handicap: 12.4, tees: 'blanco' }] })
    expect(clasica.course_name).not.toContain('DAMAS')

    await abrir(page, 'dos-pasos', 'Stroke Play')
    await lista(page).first().click()
    await llenar(page, { indice: '12.4' })
    await expect(lista(page).first()).toContainText('Blanco')
    expect(await crear(page, true)).toEqual(clasica)
  } finally {
    await cleanupRondaFixture(deDamas.id)
  }
})

test('una dama en su carta suma a un varón: ella sigue en Rojo con su HCP, él elige entre los suyos y la ronda va con la ficha de varones', async ({ page }) => {
  const deDamas = await createRondaFixture({ creadorUserId: userId, invitados: [] })
  // Una cuenta de verdad: el servidor verifica que exista y lee su género antes de grabar.
  const rival = await createEphemeralUser('paso2-rival')
  try {
    const admin = adminDePruebas()
    const { error } = await admin.from('rondas_libres').update({ estado: 'finalizada', course_id: DAMAS, tees: 'rojo' }).eq('id', deDamas.id)
    expect(error).toBeNull()
    expect((await admin.from('profiles').update({ name: 'Cristián Cuenta', indice: 9, genero: 'M' }).eq('id', rival)).error).toBeNull()
    await conGenero(page, 'F')
    await page.route('**/api/profiles/search*', r => r.fulfill({
      json: { results: [{ id: rival, name: 'Cristián Cuenta', indice: 9, genero: 'M' }] },
    }))
    await abrir(page, 'dos-pasos', 'Stroke Play')
    await filaDe(page, 0).click()
    await llenar(page, { indice: '20' })
    const ella = lista(page).first()
    await expect(ella).toContainText(/Índice 20\.0\d+Rojo/)
    const sola = await ella.textContent()
    // Sola juega en su carta.
    expect(await crear(page, false)).toMatchObject({ course_id: DAMAS, jugadores: [{ handicap: 20, tees: 'rojo' }] })

    await boton(page, 'Agregar jugador').click()
    await page.getByLabel('Nombre').fill('Cristián')
    await boton(page, /^Cristián Cuenta/).click()
    await boton(page, 'Agregar 1 jugador').click()
    await vista(page, 'paso2')
    // El Rojo de la ronda no es de él: elige, y están los de varones.
    const el = lista(page).nth(1)
    await expect(el).toContainText('Elige tee')
    await boton(el, /Cristián Cuenta/).click()
    await expect(boton(hoja(page), /^Rojo/)).toHaveCount(0)
    await llenar(page, { tee: 'Blanco' })
    await expect(el).toContainText(/Índice 9\.0\d+Blanco/)
    await expect(ella).toContainText('Rojo')
    const hcp = (t: string | null) => t?.match(/Índice 20\.0(\d+)Rojo/)?.[1]
    const deElla = hcp(await ella.textContent())
    expect(deElla).toBe(hcp(sola))
    const deEl = (await el.textContent())?.match(/Índice 9\.0(\d+)Blanco/)?.[1]
    const respuesta = page.waitForResponse(CREAR)
    const cuerpo = await crear(page, true)
    expect((await respuesta).status()).toBe(200)
    expect(cuerpo).toMatchObject({ course_id: deDamas.course_id, modo_juego: 'neto', jugadores: [{ handicap: 20, tees: 'rojo' }, { handicap: 9, tees: 'blanco' }] })
    expect(cuerpo.course_name).not.toContain('DAMAS')
    const { data: guardada } = await admin.from('rondas_libres')
      .select('course_id, modo_juego, ronda_libre_jugadores(nombre, tees, handicap, user_id, perfil_sugerido_id)')
      .eq('creador_id', userId).gte('created_at', desde).order('created_at', { ascending: false }).limit(1).single()
    expect(guardada).toMatchObject({ course_id: deDamas.course_id, modo_juego: 'neto' })
    expect(guardada?.ronda_libre_jugadores).toHaveLength(2)
    expect(guardada?.ronda_libre_jugadores).toEqual(expect.arrayContaining([
      expect.objectContaining({ tees: 'rojo', handicap: 20, user_id: userId, perfil_sugerido_id: null }),
      { nombre: 'Cristián Cuenta', tees: 'blanco', handicap: 9, user_id: null, perfil_sugerido_id: rival },
    ]))
    // Y el marcador les da el mismo HCP que les mostró «Nueva ronda».
    expect([deElla, deEl]).toEqual([expect.any(String), expect.any(String)])
    const marcador = page.locator('body')
    await expect(marcador).toContainText(new RegExp(`HCP ${deElla}\\b[\\s\\S]*Cristián Cuenta\\W*HCP ${deEl}\\b`), { useInnerText: true, timeout: 20_000 })
  } finally {
    await cleanupRondaFixture(deDamas.id)
    expect(await deleteEphemeralUser(rival)).toEqual([])
  }
})

test('Match Play con 2: la crea, con el mismo cuerpo que la clásica', async ({ page }) => {
  await abrir(page, 'clasica', 'Match Play')
  await boton(page, /^Agregar el índice de/).first().click()
  await llenar(page, { indice: '12.4' })
  await page.getByLabel('Nombre del jugador 2').fill('Andrés Prueba')
  await page.keyboard.press('Tab') // Cierra las sugerencias: abiertas, se llevan el primer toque.
  await boton(page, 'Agregar el índice de Andrés Prueba').click()
  await llenar(page, { indice: '20' })
  const clasica = await crear(page, false)

  await abrir(page, 'dos-pasos', 'Match Play')
  await boton(page, 'Agregar jugador').click()
  await boton(page, /^Andrés Prueba/).click()
  await boton(page, 'Agregar 1 jugador').click()
  await vista(page, 'paso2')
  await expect(boton(page, 'Agregar jugador')).toHaveCount(0)
  // Sin índice no se crea: lo piden el cuadro de cada fila y el botón, sin un aviso que lo repita.
  await expect(page.getByRole('note')).toHaveCount(0)
  await expect(cta(page)).toHaveText('Índice requerido')
  await cta(page).click() // Abre la ficha del primero que no lo tiene: el creador y después Andrés.
  await llenar(page, { indice: '12.4' })
  await cta(page).click()
  await llenar(page, { indice: '20' })
  await expect(page.getByText(/recibe/).first()).toBeVisible()
  const nueva = await crear(page, true)

  expect(nueva).toEqual(clasica)
  const [ronda] = await enLaBase()
  expect(ronda).toMatchObject({ formato_juego: 'match_play', modo_juego: 'neto' })
  expect(ronda.ronda_libre_jugadores).toHaveLength(2)
})

for (const recarga of [false, true]) test(`«atrás» desde el anotador sale de «Nueva ronda», como en la clásica: no queda un formulario listo para crear otra${recarga ? ' (recargó en el paso 2)' : ''}`, async ({ page }) => {
  await page.goto('/dashboard')
  await abrir(page, 'dos-pasos', 'Stroke Play', 'Gross')
  if (recarga) {
    await page.reload()
    await alPaso1(page)
    await expect(boton(page, /^Cambiar la cancha/)).toBeVisible({ timeout: 30_000 })
    await boton(page, /^Gross/).click()
    await boton(page, 'Elegir jugadores').click()
    await vista(page, 'paso2')
  }
  const antes = (await enLaBase()).length
  await crear(page, true)
  await page.goBack()
  await page.waitForURL(/\/dashboard/)
  await expect(page.locator('[data-vista]')).toHaveCount(0)
  // Y no se vuelve solo: lo que quedaba del «atrás» pedido por la pantalla no llega tarde.
  await page.waitForTimeout(1_800)
  expect(new URL(page.url()).pathname).toBe('/dashboard')
  expect(await enLaBase()).toHaveLength(antes + 1)
})

test('en un teléfono bajo el pie ocupa poco y se llega a todo con scroll, sin nada debajo de él', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await abrir(page, 'dos-pasos', 'Stroke Play', 'Neto')
  await filaDe(page, 0).click()
  await llenar(page, { indice: '12.4' })
  await boton(page, 'Agregar jugador').click()
  await vista(page, 'agregar')
  await boton(page, /^Andrés Prueba/).click()
  await boton(page, /^Benjamín Ensayo/).click()
  await boton(page, 'Agregar 2 jugadores').click()
  await vista(page, 'paso2')
  const caja = async (l: Locator) => (await l.boundingBox())!
  const pie = cta(page).locator('..')
  expect((await caja(pie)).height).toBeLessThanOrEqual(84)
  expect((await caja(cta(page))).height).toBeGreaterThanOrEqual(44)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.getByRole('note')).toHaveCount(1)
  await expect(page.getByRole('note')).toContainText('2 juegan gross.')
  const ultimo = await caja(boton(page, 'Cada uno la suya'))
  expect(ultimo.y + ultimo.height).toBeLessThanOrEqual((await caja(pie)).y)
})

test('una cuenta sin índice se avisa y se le puede poner; a un varón no se le ofrece el Rojo', async ({ page }) => {
  await page.route('**/api/profiles/search*', r => r.fulfill({
    json: { results: [{ id: '00000000-0000-4000-8000-000000000001', name: 'Cristián Cuenta', indice: null, genero: 'M' }] },
  }))
  await abrir(page, 'dos-pasos', 'Stroke Play')
  await boton(page, 'Agregar jugador').click()
  await page.getByLabel('Nombre').fill('Cristián')
  await boton(page, /^Cristián Cuenta/).click()
  await boton(page, 'Agregar 1 jugador').click()
  await vista(page, 'paso2')
  await expect(cta(page)).not.toHaveText(/^Ir al hoyo/) // Nadie tiene índice: en neto no se crea.
  await boton(lista(page), /Cristián Cuenta/).click()
  await expect(boton(hoja(page), /^Blanco/)).toBeVisible()
  await expect(boton(hoja(page), /^Rojo/)).toHaveCount(0)
  await llenar(page, { indice: '9' })
  await expect(cta(page)).toHaveText('Ir al hoyo 1')
  await expect(page.getByRole('note')).toContainText('Juegas gross')
})

for (const modo of ['Neto', 'Gross'] as const) {
  test(`si los tees no cargan no se crea, aunque no falte nada más, y «Reintentar» los trae (${modo})`, async ({ page }) => {
    let caidos = true
    let intentos = 0
    await page.route(/\/rest\/v1\/course_tees/, r => (caidos ? r.abort() : r.fallback()))
    await page.route(CREAR, r => { intentos++; return r.abort() })
    await abrir(page, 'dos-pasos', 'Stroke Play', modo)
    await expect(cta(page)).toHaveText('No cargaron los tees') // Antes que el índice: los tees no los puede poner él.
    if (modo === 'Neto') {
      await filaDe(page, 0).click()
      await llenar(page, { indice: '12.4' })
    }
    await expect(cta(page)).toHaveText('No cargaron los tees')
    await expect(cta(page)).toBeDisabled()
    await cta(page).dispatchEvent('click')
    caidos = false
    await boton(page, 'Reintentar').click()
    await expect(cta(page)).toHaveText('Ir al hoyo 1')
    await expect(boton(page, 'Reintentar')).toHaveCount(0)
    expect(intentos).toBe(0)
  })
}

for (const pantalla of ['dos-pasos', 'clasica'] as const) {
  test(`con la señal lenta no se crea mientras cargan los tees, ni con un segundo toque en «Reintentar»; el botón no se mueve (${pantalla})`, async ({ page }) => {
    let intentos = 0
    // Las lecturas de los tees esperan a que el test las conteste.
    let modo: 'espera' | 'falla' | 'sirve' = 'espera'
    const esperando: (() => void)[] = []
    const contestar = (como: 'falla' | 'sirve') => { modo = como; for (const seguir of esperando.splice(0)) seguir() }
    await page.route(/\/rest\/v1\/course_tees/, async r => {
      if (modo === 'espera') await new Promise<void>(seguir => { esperando.push(seguir) })
      await (modo === 'sirve' ? r.fallback() : r.abort()) // El cliente reintenta solo unos segundos antes de darse por vencido.
    })
    await page.route(CREAR, r => { intentos++; return r.abort() })
    await abrir(page, pantalla, 'Stroke Play', 'Gross')
    const frenado = async (texto: string) => {
      await expect(cta(page)).toHaveText(texto)
      await expect(cta(page)).toBeDisabled()
      await cta(page).dispatchEvent('click')
      return (await cta(page).boundingBox())!
    }
    await frenado('Cargando la cancha…') // La carga inicial.
    await expect.poll(() => esperando.length).toBeGreaterThan(0)
    contestar('falla')
    await expect(cta(page)).toHaveText('No cargaron los tees', { timeout: 20_000 })
    const conError = await frenado('No cargaron los tees')
    modo = 'espera'
    const reintentar = (await boton(cta(page).locator('..'), 'Reintentar').boundingBox())!
    const tocarAhi = () => page.mouse.click(reintentar.x + reintentar.width / 2, reintentar.y + reintentar.height / 2)
    await tocarAhi()
    expect(await frenado('Cargando la cancha…')).toEqual(conError)
    await tocarAhi()
    await expect.poll(() => esperando.length).toBeGreaterThan(0)
    contestar('sirve')
    await expect(cta(page)).toHaveText('Ir al hoyo 1')
    expect(await cta(page).boundingBox()).toEqual(conError)
    expect(intentos).toBe(0)
  })
}

test('320 px con letra al 130 %: con los tees caídos el pie no tapa la fila que pide el índice', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route(/\/rest\/v1\/course_tees/, r => r.abort())
  await abrir(page, 'dos-pasos', 'Stroke Play', 'Neto')
  await page.addStyleTag({ content: 'html,body,body *{-webkit-text-size-adjust:130%!important;text-size-adjust:130%!important}' })
  await expect(cta(page)).toHaveText('No cargaron los tees')
  const caja = async (l: Locator) => (await l.boundingBox())!
  const pie = await caja(cta(page).locator('..'))
  const poner = await caja(filaDe(page, 0))
  expect(pie.height).toBeLessThanOrEqual(135)
  expect(poner.y + poner.height).toBeLessThanOrEqual(pie.y)
})

test('320 px con letra al 150 %: el tee del cuadro del HCP se lee entero', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await abrir(page, 'dos-pasos', 'Stroke Play', 'Neto')
  const tee = lista(page).first().getByText('Blanco', { exact: true })
  await expect(tee).toBeVisible()
  // `text-size-adjust` no mueve la letra en este navegador: se agranda la calculada de cada elemento.
  await page.evaluate(() => {
    const todos = [...document.querySelectorAll<HTMLElement>('[data-vista] *')]
    const letra = todos.map(e => parseFloat(getComputedStyle(e).fontSize))
    todos.forEach((e, i) => { e.style.fontSize = `${letra[i] * 1.5}px` })
  })
  expect(await tee.evaluate(e => {
    const texto = document.createRange()
    texto.selectNodeContents(e)
    const [t, cuadro] = [texto.getBoundingClientRect(), e.parentElement!.parentElement!.getBoundingClientRect()]
    return { entero: e.scrollWidth <= e.clientWidth || getComputedStyle(e).overflow === 'visible', dentro: t.left >= cuadro.left && t.right <= cuadro.right }
  })).toEqual({ entero: true, dentro: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('la pantalla de siempre a 320 px con letra al 130 %: un solo «Reintentar», a la vista y que se puede tocar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route(/\/rest\/v1\/course_tees/, r => r.abort())
  await abrir(page, 'clasica', 'Stroke Play', 'Neto')
  await page.addStyleTag({ content: 'html,body,body *{-webkit-text-size-adjust:130%!important;text-size-adjust:130%!important}' })
  await expect(cta(page)).toHaveText('No cargaron los tees')
  // A la vista una sola vez (el botón); la otra es del aviso para el lector de pantalla.
  await expect(page.locator(':not(.sr-only)').filter({ hasText: /^No cargaron los tees$/ })).toHaveCount(1)
  await expect(page.getByRole('status').filter({ hasText: 'No cargaron los tees. Reintenta' })).toHaveCount(1)
  await expect(boton(page, 'Reintentar')).toHaveCount(1)
  for (const y of [0, 100_000]) {
    await page.evaluate(alto => window.scrollTo(0, alto), y)
    await expect(boton(page, 'Reintentar')).toBeInViewport({ ratio: 1 })
    await boton(page, 'Reintentar').click({ trial: true })
  }
})

test('«atrás» y «adelante» del navegador: nada se agrega dos veces ni queda trabado', async ({ page }) => {
  await abrir(page, 'dos-pasos', 'Match Play')
  await boton(page, 'Agregar jugador').click()
  await vista(page, 'agregar')
  await page.goBack()
  await vista(page, 'paso2')
  await page.goForward()
  await vista(page, 'agregar')
  await boton(page, /^Andrés Prueba/).click()
  await boton(page, 'Agregar 1 jugador').click()
  await vista(page, 'paso2')
  await expect(lista(page)).toHaveCount(2)
  // La ronda está completa: «adelante» hacia «Agregar» vuelve sola.
  await page.evaluate(() => window.history.forward())
  await page.waitForTimeout(800)
  await vista(page, 'paso2')
  await expect(lista(page)).toHaveCount(2)
  await boton(lista(page), /Andrés Prueba/).click()
  await page.goBack()
  await expect(hoja(page)).toHaveCount(0)
  await vista(page, 'paso2')
  await boton(lista(page), /Andrés Prueba/).click()
  await boton(hoja(page), 'Quitar').click()
  await expect(lista(page)).toHaveCount(1)
  await page.evaluate(() => window.history.forward())
  await page.waitForTimeout(800)
  await expect(hoja(page)).toHaveCount(0)
  await vista(page, 'paso2')
  await page.goBack()
  await vista(page, 'paso1')
})

test('«adelante» hacia la hoja de salida que ya no corresponde no traba el paso 1 ni el 2', async ({ page }) => {
  await abrir(page, 'dos-pasos', 'Stroke Play')
  await page.goBack()
  await vista(page, 'paso1')
  await boton(page, '18 hoyos').click()
  await boton(page, /^Hoyo de salida/).click()
  await expect(hoja(page)).toBeVisible()
  await page.goBack()
  await expect(hoja(page)).toHaveCount(0)
  await boton(page, '9 hoyos').click()
  await page.goForward().catch(() => null) // La pantalla vuelve sola antes de que Playwright dé por hecho el «adelante».
  await expect(hoja(page)).toHaveCount(0)
  await page.waitForTimeout(800)
  await boton(page, /^Fecha/).click()
  await expect(hoja(page)).toBeVisible()
  await page.goBack()
  await expect(hoja(page)).toHaveCount(0)
  await boton(page, 'Elegir jugadores').click()
  await vista(page, 'paso2')
})

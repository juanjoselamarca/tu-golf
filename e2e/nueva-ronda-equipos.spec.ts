import { test, expect, type Locator, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { alPaso1 } from './helpers/nueva-ronda'
import { cleanupRondaFixture, createRondaFixture, getTestUserId } from './helpers/ronda-fixture'

/**
 * Paso 2 de «Nueva ronda» para equipos, Timba y Skins (docs/plans/2027-01-01-nueva-ronda-dos-pasos.md): cada uno se crea de verdad
 * en la base de pruebas con el mismo cuerpo del `POST` que manda la pantalla clásica, y el HCP del equipo que se mostró es el que
 * quedó guardado. Más los casos de Scramble de la ronda R4794T y los casos borde.
 *
 * La pantalla clásica se llena igual, pero su `POST` se corta: solo se compara.
 */
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.describe.configure({ mode: 'default' })
test.setTimeout(120_000)
test.use({ actionTimeout: 15_000 })

const CREAR = '**/api/ronda-libre/create'
const INVITADOS = ['Andrés Prueba', 'Benjamín Ensayo', 'Carlos Simulado']
const INDICES = ['12.4', '20', '8.1', '15.5']
let userId = ''
let desde = ''
let previa = ''
/** El usuario de pruebas no es probador de la Timba: se agrega en la base de pruebas y se saca al final. */
let eraProbador = true

const vista = (page: Page, v: string) => expect(page.locator('[data-vista]')).toHaveAttribute('data-vista', v)
const boton = (en: Page | Locator, name: string | RegExp) => en.getByRole('button', { name, exact: typeof name === 'string' })
const cta = (page: Page) => page.locator('#nueva-ronda-cta')
const filas = (page: Page, lista: string) => page.getByRole('list', { name: lista, exact: true }).getByRole('listitem')
const hoja = (page: Page) => page.getByRole('dialog')

test.beforeAll(async () => {
  userId = await getTestUserId()
  previa = (await createRondaFixture({ creadorUserId: userId, invitados: INVITADOS })).id
  const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', previa)
  if (error) throw new Error(`no se pudo finalizar la ronda previa: ${error.message}`)
  const { data } = await adminDePruebas().from('timba_probadores').select('user_id').eq('user_id', userId)
  eraProbador = (data ?? []).length > 0
  if (!eraProbador) {
    const { error: sinPermiso } = await adminDePruebas().from('timba_probadores').insert({ user_id: userId })
    if (sinPermiso) throw new Error(`no se pudo agregar al probador: ${sinPermiso.message}`)
  }
  desde = new Date().toISOString()
})
test.afterAll(async () => {
  if (desde) {
    const { data } = await adminDePruebas().from('rondas_libres').select('id').eq('creador_id', userId).gte('created_at', desde)
    for (const { id } of data ?? []) await cleanupRondaFixture(id)
  }
  if (previa) await cleanupRondaFixture(previa)
  if (!eraProbador) await adminDePruebas().from('timba_probadores').delete().eq('user_id', userId)
})

const EN_MAS = /^(Stableford|Best Ball|Foursome|Timba|Skins)/

async function abrir(page: Page, pantalla: 'dos-pasos' | 'clasica', juego: string, modo: 'Neto' | 'Gross' = 'Neto', armar?: () => Promise<void>) {
  await page.route('**/api/ronda-libre/pantalla', r => r.fulfill({ json: { pantalla: 'a_pedido' } }))
  await page.goto(`/ronda-libre/nueva?pantalla=${pantalla}`)
  if (pantalla === 'dos-pasos') await alPaso1(page)
  await expect(boton(page, /^Cambiar la cancha/)).toBeVisible({ timeout: 30_000 })
  const deMas = EN_MAS.test(juego)
  if (deMas) await boton(page, /^Más/).click()
  await boton(page, new RegExp(`^${juego}`)).first().click()
  if (pantalla === 'dos-pasos' && /^(Timba|Skins)/.test(juego)) await expect(boton(page, 'Listo')).toBeVisible()
  await armar?.()
  if (pantalla === 'dos-pasos') {
    if (/^(Timba|Skins)/.test(juego)) await boton(page, 'Listo').click()
    await vista(page, 'paso1')
  }
  await boton(page, new RegExp(`^${modo}`)).first().click()
  if (pantalla === 'dos-pasos') {
    await boton(page, /^Elegir (jugadores|equipos)$/).click()
    await vista(page, 'paso2')
  }
}

async function ponerIndice(page: Page, indice: string) {
  await hoja(page).getByLabel('Índice', { exact: true }).fill(indice)
  await boton(hoja(page), 'Listo').click()
  await expect(hoja(page)).toHaveCount(0)
}

/** La clásica con el creador y los invitados, cada uno con su índice. */
async function llenarClasica(page: Page, cuantos: number, { equipos = false, indices = true } = {}) {
  if (equipos && cuantos === 4) {
    await boton(page, 'Cambiar los equipos').click()
    await boton(page, /Agregar equipo rival/).click()
    await boton(hoja(page), 'Listo').click()
    await expect(hoja(page)).toHaveCount(0)
  }
  for (let i = 2; i <= cuantos; i++) {
    await page.getByLabel(`Nombre del jugador ${i}`).fill(INVITADOS[i - 2])
    await page.keyboard.press('Tab') // Cierra las sugerencias: abiertas, se llevan el primer toque.
  }
  if (!indices) return
  await boton(page, /^Agregar el índice de/).first().click()
  await ponerIndice(page, INDICES[0])
  for (let i = 2; i <= cuantos; i++) {
    await boton(page, `Agregar el índice de ${INVITADOS[i - 2]}`).click()
    await ponerIndice(page, INDICES[i - 1])
  }
}

async function agregar(page: Page, nombres: readonly string[]) {
  await boton(page, 'Agregar jugador').first().click()
  await vista(page, 'agregar')
  for (const n of nombres) await boton(page, new RegExp(`^${n}`)).click()
  await boton(page, /^Agregar \d jugador/).click()
  await vista(page, 'paso2')
}

/** La nueva: agrega a todos de una vez y les pone el índice desde su fila. */
async function llenarNueva(page: Page, cuantos: number, { indices = true } = {}) {
  await agregar(page, INVITADOS.slice(0, cuantos - 1))
  if (!indices) return
  for (let i = 0; i < cuantos; i++) {
    await boton(page.getByRole('listitem').filter({ hasText: i === 0 ? '(tú)' : INVITADOS[i - 1] }), /.+/).click()
    await ponerIndice(page, INDICES[i])
  }
}

/** Toca «Ir al hoyo» y devuelve el cuerpo del `POST`. En la clásica se corta; en la nueva la ronda se crea. Con un
 *  celular por equipo no va al hoyo: queda en «Ronda creada», con el link para los otros equipos. */
async function crear(page: Page, deVerdad: boolean, { conLink = false } = {}) {
  const cuerpos: Record<string, unknown>[] = []
  await page.unroute(CREAR)
  await page.route(CREAR, r => {
    cuerpos.push(r.request().postDataJSON())
    return deVerdad ? r.fallback() : r.abort()
  })
  await expect(cta(page)).toHaveText(/^Ir al hoyo (1|10)$/, { timeout: 20_000 })
  await cta(page).dblclick() // Doble toque con guante: una sola ronda.
  if (conLink) {
    await expect(page.getByRole('heading', { name: 'Ronda creada' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Link para anotar')).toBeVisible()
  } else if (deVerdad) await page.waitForURL(/\/ronda-libre\/[^/]+\/score(-[a-z]+)?(\?|$)/, { timeout: 30_000 })
  await expect.poll(() => cuerpos.length).toBeGreaterThan(0)
  if (deVerdad) expect(cuerpos).toHaveLength(1)
  return cuerpos[0]
}

async function ultimaRonda() {
  const { data, error } = await adminDePruebas().from('rondas_libres')
    .select('formato_juego, modo_juego, admin_mode, ronda_libre_jugadores(nombre), ronda_equipos(nombre, handicap_equipo)')
    .eq('creador_id', userId).neq('id', previa).gte('created_at', desde).order('created_at', { ascending: false }).limit(1).single()
  if (error) throw new Error(error.message)
  return data
}

const hcpDeLosEquipos = async (page: Page) =>
  (await boton(page, /^HCP del equipo/).locator('b').allTextContents()).map(t => Number(t.replace('+', '-')))
const guardados = (ronda: Awaited<ReturnType<typeof ultimaRonda>>) =>
  [...ronda.ronda_equipos].sort((a, b) => a.nombre.localeCompare(b.nombre)).map(e => Number(e.handicap_equipo))

/** El tee de alguien, desde su ficha. */
async function ponerTee(page: Page, quien: string, tee: RegExp) {
  await boton(page.getByRole('listitem').filter({ hasText: quien }), /.+/).click()
  await boton(hoja(page), tee).click()
  await boton(hoja(page), 'Listo').click()
  await expect(hoja(page)).toHaveCount(0)
}

test.describe('el HCP de equipo que se ve es el que queda guardado', () => {
  for (const mitad of ['1 al 9', '10 al 18']) test(`Scramble a 9 hoyos, del ${mitad}, con una dama en Rojo`, async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Neto', async () => {
      await boton(page, '9 hoyos').click()
      await boton(page, mitad).click()
    })
    await llenarNueva(page, 4)
    await ponerTee(page, INVITADOS[0], /^Rojo/)
    await expect(boton(page, /^HCP del equipo/)).toHaveCount(2)
    const mostrados = await hcpDeLosEquipos(page)
    await crear(page, true)
    expect(mostrados).toEqual(guardados(await ultimaRonda()))
  })

  for (const cuantos of [3, 4]) for (const hoyos of ['18 hoyos', '9 hoyos']) test(`Scramble con ${cuantos} en un equipo, ${hoyos}`, async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Neto', () => boton(page, hoyos).click())
    await llenarNueva(page, cuantos)
    if (cuantos === 4) {
      await boton(page, 'Cambiar equipos').click()
      await boton(hoja(page), 'Juntar en un equipo').click()
      await boton(hoja(page), 'Listo').click()
      await expect(hoja(page)).toHaveCount(0)
    }
    await expect(filas(page, 'Equipo 1')).toHaveCount(cuantos)
    await ponerTee(page, INVITADOS[1], /^Rojo/)
    const hcp = boton(page, /^HCP del equipo/)
    await expect(hcp).toHaveCount(1)
    const mostrados = await hcpDeLosEquipos(page)
    // A cada nombre su parte, del HCP más bajo al más alto.
    await hcp.click()
    const suParte = hoja(page).getByRole('listitem').filter({ hasText: /% de \+?\d+$/ })
    await expect(suParte).toHaveCount(cuantos)
    const partes = (await suParte.allTextContents()).map(t => {
      const [, parte, suyo] = /(\d+) % de (\+?\d+)$/.exec(t) ?? ['', '', '']
      return { parte: Number(parte), suyo: Number(suyo.replace('+', '-')) }
    })
    expect([...partes].sort((a, b) => a.suyo - b.suyo).map(x => x.parte)).toEqual(cuantos === 3 ? [30, 20, 10] : [25, 20, 15, 10])
    await boton(hoja(page), 'Listo').click()
    await expect(hoja(page)).toHaveCount(0)
    await crear(page, true)
    expect(mostrados).toEqual(guardados(await ultimaRonda()))
  })

  test('Scramble en un solo nueve de una cancha de recorridos', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Neto', async () => {
      await boton(page, /^Cambiar la cancha/).click()
      await page.getByLabel('Buscar cancha').fill('Rocas')
      await page.locator('[data-vista="cancha"]').getByText('Club de Golf Rocas de Santo Domingo', { exact: true }).click()
      await vista(page, 'paso1')
      await boton(page, '9 hoyos').click()
      await boton(page, /^Blanca/).click()
    })
    await llenarNueva(page, 2)
    await expect(boton(page, /^HCP del equipo/)).toHaveCount(1)
    const mostrados = await hcpDeLosEquipos(page)
    await crear(page, true)
    expect(mostrados).toEqual(guardados(await ultimaRonda()))
  })
})

test.describe('el mismo cuerpo que la clásica, y se crea', () => {
  for (const [juego, formato] of [['Scramble', 'scramble'], ['Best Ball', 'best_ball'], ['Foursome', 'foursome']] as const) {
    for (const cuantos of [2, 4]) {
      test(`${juego} Neto con ${cuantos}`, async ({ page }) => {
        await abrir(page, 'clasica', juego)
        await llenarClasica(page, cuantos, { equipos: true })
        const clasica = await crear(page, false)

        await abrir(page, 'dos-pasos', juego)
        await llenarNueva(page, cuantos)
        const total = cuantos / 2
        await expect(filas(page, 'Equipo 1')).toHaveCount(2)
        // El número del equipo se calcula igual que al crear: lo que se vio es lo que queda guardado.
        const hcp = boton(page, /^HCP del equipo/)
        await expect(hcp).toHaveCount(formato === 'best_ball' ? 0 : total)
        const mostrados = await hcpDeLosEquipos(page)
        const nueva = await crear(page, true)

        expect(nueva).toEqual(clasica)
        const ronda = await ultimaRonda()
        expect(ronda).toMatchObject({ formato_juego: formato, modo_juego: 'neto', admin_mode: true })
        expect(ronda.ronda_libre_jugadores).toHaveLength(cuantos)
        expect(ronda.ronda_equipos).toHaveLength(total)
        if (formato !== 'best_ball') expect(mostrados).toEqual(guardados(ronda))
      })
    }
  }

  test('Stableford Neto con 3', async ({ page }) => {
    await abrir(page, 'clasica', 'Stableford')
    await llenarClasica(page, 3)
    const clasica = await crear(page, false)
    await abrir(page, 'dos-pasos', 'Stableford')
    await llenarNueva(page, 3)
    expect(await crear(page, true)).toEqual(clasica)
    expect(await ultimaRonda()).toMatchObject({ formato_juego: 'stableford' })
  })

  test('Scramble, solo equipos, con el HCP del club y cada equipo con su tarjeta', async ({ page }) => {
    await abrir(page, 'clasica', 'Scramble')
    await boton(page, 'Equipos con hándicap del club').click()
    await boton(page, /Agregar equipo/).click()
    await page.getByLabel('Hándicap del equipo Equipo 1').fill('12')
    await page.getByLabel('Hándicap del equipo Equipo 2').fill('9')
    await boton(page, 'Cada equipo en su celular').click()
    const clasica = await crear(page, false)

    await abrir(page, 'dos-pasos', 'Scramble')
    await boton(page, 'Solo equipos').click()
    await boton(page, 'Agregar equipo').click()
    await page.getByLabel('HCP de Equipo 1').fill('12')
    await page.getByLabel('HCP de Equipo 2').fill('9')
    await expect(cta(page)).toBeDisabled() // Quién anota no viene elegido: cambia quién puede entrar a la ronda.
    await boton(page, 'Cada equipo').click()
    expect(await crear(page, true, { conLink: true })).toEqual(clasica)
    const ronda = await ultimaRonda()
    expect(ronda.ronda_equipos.map(e => Number(e.handicap_equipo)).sort((a, b) => a - b)).toEqual([9, 12])
  })

  test('Scramble, solo equipos, anotando drives', async ({ page }) => {
    const nombres = async () => { for (let j = 1; j <= 4; j++) await page.getByLabel(`Jugador ${j} de Equipo 1`).fill(`Golfista ${j}`) }
    await abrir(page, 'clasica', 'Scramble', 'Gross')
    await boton(page, 'Equipos con hándicap del club').click()
    await boton(page, 'Sí').click()
    await nombres()
    const clasica = await crear(page, false)
    await abrir(page, 'dos-pasos', 'Scramble', 'Gross')
    await boton(page, 'Solo equipos').click()
    await boton(page, 'Anotar').click()
    await nombres()
    expect(await crear(page, true)).toEqual(clasica)
  })

  test('Timba con parejas que rotan: se sortean acá y viajan; «Tarjeta» no se ofrece', async ({ page }) => {
    // El mismo azar en las dos pantallas, para comparar el sorteo también.
    const sortearIgual = async () => {
      await page.evaluate(() => { Math.random = () => 0.3 })
      await boton(page, 'Sortear parejas').click()
    }
    await abrir(page, 'clasica', 'Timba')
    await llenarClasica(page, 4)
    await sortearIgual()
    const clasica = await crear(page, false)

    await abrir(page, 'dos-pasos', 'Timba')
    await llenarNueva(page, 4)
    await expect(boton(page, 'Cada uno la suya')).toHaveCount(0)
    await expect(cta(page)).toBeDisabled()
    await sortearIgual()
    await expect(filas(page, 'Parejas')).toHaveCount(3)
    await expect(filas(page, 'Parejas').first()).toContainText('1 al 6')
    // A 320 px y con la letra al 150 %, los nombres tienen el mismo lugar en las tres filas: se miden en una sola.
    await page.setViewportSize({ width: 320, height: 568 })
    await page.evaluate(() => {
      const todos = [...document.querySelectorAll<HTMLElement>('[data-vista] *')]
      const antes = todos.map(e => parseFloat(getComputedStyle(e).fontSize))
      todos.forEach((e, i) => { if (e.style) e.style.fontSize = `${antes[i] * 1.5}px` })
    })
    const anchos = await filas(page, 'Parejas').evaluateAll(fs => fs.map(f => Math.round(f.lastElementChild!.getBoundingClientRect().width)))
    expect(new Set(anchos).size, `anchos ${anchos}`).toBe(1)
    expect(await crear(page, true)).toEqual(clasica)
  })

  test('Timba con parejas fijas: el compañero elegido viaja igual', async ({ page }) => {
    const armar = () => boton(page, /^La Subterránea/).click()
    await abrir(page, 'clasica', 'Timba', 'Neto', armar)
    await llenarClasica(page, 4)
    await page.getByRole('radio', { name: INVITADOS[1] }).click()
    const clasica = await crear(page, false)
    expect(clasica).toMatchObject({ reglas_juego: { unidad: 'parejas_fijas', parejas: [[0, 2], [1, 3]] } })

    await abrir(page, 'dos-pasos', 'Timba', 'Neto', armar)
    await llenarNueva(page, 4)
    await expect(cta(page)).toBeDisabled()
    await boton(page, INVITADOS[1]).click()
    expect(await crear(page, true)).toEqual(clasica)
  })

  for (const modo of ['Neto', 'Gross'] as const) test(`Skins ${modo} con 3`, async ({ page }) => {
    const indices = modo === 'Neto'
    await abrir(page, 'clasica', 'Skins', modo)
    await llenarClasica(page, 3, { indices })
    const clasica = await crear(page, false)
    await abrir(page, 'dos-pasos', 'Skins', modo)
    await llenarNueva(page, 3, { indices })
    expect(await crear(page, true)).toEqual(clasica)
  })
})

test.describe('Scramble (R4794T)', () => {
  test('con un compañero se juega contra el par y el botón se habilita', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Gross')
    await expect(cta(page)).toHaveText('Falta un jugador')
    // Lo que falta se arregla desde el botón: abre «Agregar jugador».
    await cta(page).click()
    await vista(page, 'agregar')
    await boton(page, 'Volver').click()
    await vista(page, 'paso2')
    await agregar(page, [INVITADOS[0]])
    await expect(filas(page, 'Equipo 1')).toContainText(['(tú)', INVITADOS[0]])
    await expect(page.getByText(/contra el par/i)).toBeVisible()
    await expect(page.getByText(/al menos 4 jugadores/i)).toHaveCount(0)
    await expect(boton(page, 'Cada uno la suya')).toHaveCount(0)
    await expect(cta(page)).toHaveText('Ir al hoyo 1')
    await expect(cta(page)).toBeEnabled()
  })

  test('a Stroke Play conserva al compañero y ofrece quién lleva la tarjeta', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Gross')
    await agregar(page, [INVITADOS[0]])
    await page.goBack()
    await vista(page, 'paso1')
    await boton(page, /^Stroke Play/).click()
    await boton(page, 'Elegir jugadores').click()
    await vista(page, 'paso2')
    await expect(filas(page, 'Jugadores')).toContainText(['(tú)', INVITADOS[0]])
    await expect(boton(page, 'Cambiar equipos')).toHaveCount(0)
    await expect(boton(page, 'La llevo yo')).toHaveAttribute('aria-pressed', 'true')
    await boton(page, 'Cada uno la suya').click()
    await expect(page.getByText(/se unen con el enlace/)).toBeVisible()
    await expect(cta(page)).toBeEnabled()
  })

  test('«Agregar equipo rival» abre el segundo equipo con dos lugares; cada uno se llena tocándolo', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Gross')
    await agregar(page, [INVITADOS[0]])
    await boton(page, 'Agregar equipo rival').click()
    await expect(filas(page, 'Equipo 2')).toHaveText(['Agregar jugador', 'Agregar jugador'])
    await expect(page.getByText(/contra el par/i)).toHaveCount(0)
    await expect(cta(page)).toHaveText('Faltan 2 jugadores')
    await agregar(page, [INVITADOS[1]])
    await expect(cta(page)).toHaveText('Falta un jugador')
    await agregar(page, [INVITADOS[2]])
    await expect(cta(page)).toHaveText('Ir al hoyo 1')
  })
})

test.describe('casos borde', () => {
  test('Foursome con tres: falta uno; quitar y volver a agregar no desarma la otra pareja', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Foursome', 'Gross')
    await agregar(page, INVITADOS.slice(0, 2))
    await expect(filas(page, 'Equipo 2')).toHaveText([/^Benjamín/, 'Agregar jugador'])
    await expect(cta(page)).toHaveText('Falta un jugador')
    await boton(filas(page, 'Equipo 1'), /Andrés/).click()
    await boton(hoja(page), 'Quitar').click()
    await expect(hoja(page)).toHaveCount(0)
    await expect(filas(page, 'Equipo 2')).toHaveText([/^Benjamín/, 'Agregar jugador'])
    await expect(cta(page)).toHaveText('Faltan 2 jugadores')
  })

  test('cambiar de formato con los equipos armados los conserva', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble', 'Gross')
    await agregar(page, INVITADOS)
    await expect(filas(page, 'Equipo 2')).toHaveText([/^Benjamín/, /^Carlos/])
    await page.goBack()
    await boton(page, /^Más/).click()
    await boton(page, /^Foursome/).click()
    await vista(page, 'paso1')
    await boton(page, 'Elegir equipos').click()
    await expect(filas(page, 'Equipo 2')).toHaveText([/^Benjamín/, /^Carlos/])
    await expect(cta(page)).toHaveText('Ir al hoyo 1')
  })

  test('las hojas de equipos son entradas del historial: «atrás» las cierra y se queda en el paso 2', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Scramble')
    await llenarNueva(page, 4)
    await boton(page, /^HCP del equipo/).first().click()
    await expect(hoja(page)).toContainText('% de')
    await page.goBack()
    await expect(hoja(page)).toHaveCount(0)
    await vista(page, 'paso2')
    await boton(page, 'Cambiar equipos').click()
    await boton(hoja(page), 'Juntar en un equipo').click()
    await page.goBack()
    await expect(hoja(page)).toHaveCount(0)
    await expect(filas(page, 'Equipo 1')).toHaveCount(4)
    // «Adelante» hacia la hoja de un equipo que ya no está no deja nada trabado.
    await page.goForward()
    await expect(hoja(page)).toBeVisible()
    await page.goBack()
    await expect(cta(page)).toHaveText('Ir al hoyo 1')
  })

  test('Skins Neto sin el índice de uno: se dice una vez, se pone y se crea', async ({ page }) => {
    await abrir(page, 'dos-pasos', 'Skins')
    await agregar(page, [INVITADOS[0]])
    await boton(filas(page, 'Jugadores').first(), /.+/).click()
    await ponerIndice(page, '12.4')
    await expect(page.getByRole('note')).toHaveCount(0)
    await expect(page.getByText(/necesita hándicap/)).toHaveCount(0)
    await expect(cta(page)).toHaveText('Índice requerido')
    await boton(filas(page, 'Jugadores').nth(1), /Andrés Prueba/).click()
    await ponerIndice(page, '20')
    await crear(page, true)
  })
})

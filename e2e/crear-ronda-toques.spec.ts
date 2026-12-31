import { test, expect, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { DEFAULT_COURSE_ID, DEFAULT_COURSE_NAME, cleanupRondaFixture, createRondaFixture, getTestUserId } from './helpers/ronda-fixture'
import { ContadorDeToques } from './helpers/contador-de-toques'
import { capturar } from './helpers/crear-torneo-toques'

/**
 * Cuántos toques cuesta crear una ronda libre (pedido de Juanjo del 25-dic-2026: estandarizar con crear torneo y
 * bajar los toques). Mismo contador que `crear-torneo-toques` (e2e/helpers/contador-de-toques.ts). Cada escenario
 * recorre el camino más corto que ofrece la app hasta «Crear ronda» incluido, y falla si supera su TECHO. El techo
 * solo baja.
 *
 * Escenarios (los más usados en prod, 90 días al 25-dic: 36 de 58 rondas son stroke play, < 2 jugadores promedio):
 *   A. Juego solo, stroke play gross 18 hoyos, en mi cancha (ya jugué ahí antes, teléfono recién abierto).
 *   B. Con tres amigos sin cuenta, stroke play gross 18, yo anoto por todos.
 *   C. Repetir mi última ronda (misma cancha, formato y jugadores).
 */
// Medición de partida del 25-dic-2026, con los cuatro pasos (la cuenta de pruebas no trae índice): A 9, B 15, C 8.
// Con la pantalla única del 30-dic (boceto 16) todo viene elegido desde la última ronda y los toques son lo distinto:
// A 3 (Jugar, Ronda Libre, Ir al hoyo 1), B 6 (más un nombre por amigo), C 5 (Cambiar, Repetir). El techo solo baja.
const TECHO = { A: 3, B: 6, C: 5 }

test.describe.configure({ mode: 'serial' })
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.setTimeout(4 * 60_000)

const AMIGOS = ['Andrés Prueba', 'Benjamín Ensayo', 'Carlos Muestra']
let userId = ''
let desde = ''
const previas: string[] = []
let creadas = 0

test.beforeAll(async () => {
  userId = await getTestUserId()
  // Ya jugó en Los Leones (stroke play gross 18, solo): «Tus últimas rondas» la ofrece y es la que C repite.
  const previa = await createRondaFixture({ creadorUserId: userId, formato_juego: 'stroke_play', modo_juego: 'gross', holes: 18 })
  previas.push(previa.id)
  // «Tus últimas rondas» muestra solo las finalizadas.
  const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', previa.id)
  if (error) throw new Error(`no se pudo finalizar la ronda previa: ${error.message}`)
  // Desde acá, toda ronda del usuario e2e la creó este spec.
  desde = new Date().toISOString()
})

test.afterAll(async () => {
  const { data } = await adminDePruebas().from('rondas_libres').select('id').eq('creador_id', userId).gte('created_at', desde)
  for (const { id } of data ?? []) await cleanupRondaFixture(id)
  for (const id of previas) await cleanupRondaFixture(id)
})

function revisarTecho(escenario: keyof typeof TECHO, t: ContadorDeToques, avisos: string[]) {
  process.stdout.write(`\n[toques] Ronda ${escenario}: ${t.n} (techo ${TECHO[escenario]})\n${t.resumen()}\n${avisos.map((a) => `  aviso: ${a}\n`).join('')}\n`)
  expect(t.n, `toques de la ronda ${escenario}:\n${t.resumen()}`).toBeLessThanOrEqual(TECHO[escenario])
}

const cta = (page: Page) => page.locator('#nueva-ronda-cta')

/** Desde el inicio, como entra el jugador: «Jugar» en la barra de abajo y «Ronda Libre» en la hoja. */
async function abrirNuevaRonda(page: Page, t: ContadorDeToques) {
  await page.goto('/')
  await t.tocar(page.getByRole('button', { name: 'Jugar', exact: true }).first(), 'Jugar (barra)')
  await t.tocar(page.getByRole('link', { name: /Ronda Libre/ }).first(), 'Ronda Libre')
  await page.waitForURL(/ronda-libre\/nueva/, { timeout: 30_000 })
  await expect(cta(page)).toBeVisible({ timeout: 30_000 })
  // La última ronda llega sola: la cancha y lo que se jugó vienen elegidos.
  await expect(page.getByTestId('nueva-ronda-club')).toBeVisible({ timeout: 30_000 })
}

/** «Ir al hoyo N» y la ronda queda en la base (la comprobación no cuenta). */
async function crear(page: Page, t: ContadorDeToques) {
  await expect(cta(page)).toHaveText(/^Ir al hoyo \d+$/, { timeout: 20_000 })
  await expect(cta(page)).toBeEnabled()
  await t.tocar(cta(page), 'Ir al hoyo')
  // «Ir al hoyo N» lleva al hoyo: solo o anotando uno por todos, directo al scorer, sin «Ronda creada» en medio.
  // Esperar la navegación, no solo la fila: si el test termina antes, cierra la página a mitad del pedido.
  await page.waitForURL(/\/ronda-libre\/[^/]+\/score(-grupo)?(\?|$)/, { timeout: 30_000 })
  await expect(async () => {
    const { data } = await adminDePruebas().from('rondas_libres').select('id').eq('creador_id', userId).gte('created_at', desde)
    expect((data ?? []).length).toBeGreaterThan(creadas)
  }).toPass({ timeout: 30_000 })
  creadas++
}

test('A. juego solo, stroke play gross 18, en mi cancha', async ({ page }) => {
  const t = new ContadorDeToques()
  await abrirNuevaRonda(page, t)
  await expect(page.getByRole('button', { name: /^Stroke Play/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /^Gross/ })).toHaveAttribute('aria-pressed', 'true')
  await capturar(page, 'ronda-solo')
  await crear(page, t)
  revisarTecho('A', t, [])
})

test('B. con tres amigos sin cuenta, yo anoto por todos', async ({ page }) => {
  const t = new ContadorDeToques()
  await abrirNuevaRonda(page, t)
  for (const [i, nombre] of AMIGOS.entries()) {
    await t.escribir(page.getByLabel(`Nombre del jugador ${i + 2}`), nombre, 'Nombre del amigo')
  }
  // «Yo, por todos» viene elegido: con amigos sin cuenta es lo que casi todos hacen.
  await expect(page.getByRole('button', { name: /^Yo, por todos/ })).toHaveAttribute('aria-pressed', 'true')
  await capturar(page, 'ronda-grupo')
  await crear(page, t)
  revisarTecho('B', t, [])
})

test('C. repetir mi última ronda', async ({ page }) => {
  const t = new ContadorDeToques()
  await abrirNuevaRonda(page, t)
  await t.tocar(page.getByRole('button', { name: /^Cambiar la cancha/ }), 'Cambiar la cancha')
  const ultima = page.getByText('Tus últimas rondas').locator('..').getByRole('button').first()
  await expect(ultima).toBeVisible({ timeout: 20_000 })
  await t.tocar(ultima, 'Repetir la última ronda')
  await capturar(page, 'ronda-repetir')
  await crear(page, t)
  revisarTecho('C', t, [])
})

test('D. vuelve con la cancha recordada: abre con su última ronda, no solo con la cancha', async ({ page }) => {
  // Regresión del 30-dic: la cancha recordada (localStorage) llegaba antes que las rondas y la pantalla abría solo con
  // la cancha; el juego y el hándicap de la última ronda se perdían para todo el que ya había jugado. La última ronda
  // acá es neta de 9, distinta de lo que viene marcado por defecto, para que el test distinga.
  const previa = await createRondaFixture({ creadorUserId: userId, formato_juego: 'stroke_play', modo_juego: 'neto', holes: 9 })
  previas.push(previa.id)
  const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', previa.id)
  if (error) throw new Error(`no se pudo finalizar la ronda previa: ${error.message}`)
  await page.addInitScript(([id, nombre]) => localStorage.setItem('gp_last_course', JSON.stringify({ id, nombre })), [DEFAULT_COURSE_ID, DEFAULT_COURSE_NAME])
  await page.goto('/ronda-libre/nueva')
  await expect(page.getByTestId('nueva-ronda-club')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: /^Neto/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /^9 hoyos/ })).toHaveAttribute('aria-pressed', 'true')
})

// Reporte de Juanjo del 30-dic (fotos en un celular de 360 px): el juego se leía «Scrambl / e» y, al cambiar la cancha,
// el teclado tapaba todos los resultados.
for (const ancho of [360, 320]) {
  test(`E. a ${ancho} px ningún juego se parte y el buscador deja ver resultados sobre el teclado`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 696 })
    await page.goto('/ronda-libre/nueva')
    await expect(page.getByTestId('nueva-ronda-club')).toBeVisible({ timeout: 30_000 })
    const juego = page.getByRole('group', { name: 'Juego' }).first()
    await expect(juego).toBeVisible()
    // Con «Más» abierto están los ocho juegos, también los que van de a tres.
    await juego.getByRole('button', { name: /^Más/ }).click()
    await expect(page.getByRole('button', { name: /^Stableford/ })).toBeVisible()
    // Una palabra partida ocupa dos rectángulos: cada palabra de cada opción tiene que medir uno solo.
    const partidas = await page.evaluate(() => [...document.querySelectorAll('[role="group"] button span')].flatMap((el) => {
      const nodo = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)
      if (!nodo?.textContent) return []
      return [...nodo.textContent.matchAll(/\S+/g)].flatMap((m) => {
        const r = document.createRange()
        r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length)
        return r.getClientRects().length > 1 ? [m[0]] : []
      })
    }))
    expect(partidas).toEqual([])
    // Ni se sale del borde de su fila (el margen de la página lo escondería del chequeo de scroll).
    const salidas = await page.evaluate(() => [...document.querySelectorAll('[role="group"]')].flatMap((g) =>
      [...g.querySelectorAll('button')]
        .filter((b) => b.getBoundingClientRect().right > g.getBoundingClientRect().right + 1).map((b) => b.textContent)))
    expect(salidas).toEqual([])
    // Los de «Más» van de a tres por línea.
    const altos = await Promise.all(['Stableford', 'Best Ball', 'Foursome'].map(async (n) =>
      (await page.getByRole('button', { name: new RegExp(`^${n}`) }).boundingBox())?.y))
    expect(new Set(altos).size).toBe(1)
    // Y los «Próximamente» de la última línea no se estiran (a 320 px esa palabra pide unos píxeles más que el tercio).
    const anchoDe = async (n: RegExp) => (await page.getByRole('button', { name: n }).boundingBox())?.width ?? 0
    expect(Math.abs(await anchoDe(/^Timba libre/) - await anchoDe(/^Stableford/))).toBeLessThanOrEqual(ancho === 360 ? 1 : 10)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(ancho)
    await juego.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await capturar(page, `ronda-juegos-${ancho}`)

    await page.getByRole('button', { name: /^Cambiar la cancha/ }).click()
    const buscador = page.getByLabel('Buscar cancha')
    await expect(buscador).toBeFocused()
    await page.waitForTimeout(600)
    await capturar(page, `ronda-cambiar-${ancho}`)
    await buscador.fill('leones')
    // El teclado del celular del reporte parte a 386 px de la parte de arriba de la página.
    // Menos 44 px de la barra de sugerencias que algunos teclados agregan encima.
    const TECLADO = 386 - 44
    await expect(async () => {
      const caja = await page.getByText('Resultados').locator('..').getByText('C.G. Los Leones').first().boundingBox()
      expect(caja && caja.y + caja.height).toBeLessThan(TECLADO)
    }).toPass({ timeout: 20_000 })
    await capturar(page, `ronda-buscar-${ancho}`)
  })
}

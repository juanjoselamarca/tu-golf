import { test, expect, type Page } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { cleanupRondaFixture, createRondaFixture, getTestUserId } from './helpers/ronda-fixture'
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
// Medición de partida del 25-dic-2026 (la cuenta de pruebas no trae índice: cada escenario paga 1 toque por eso; un
// usuario con índice hace A 8, B 14, C 7). Bajan con el rediseño de plantillas (boceto del 25-dic): A 5, B 6, C 5.
const TECHO = { A: 9, B: 15, C: 8 }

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

const subtitulo = (page: Page, texto: RegExp) => page.locator('p', { hasText: texto })
const siguiente = (page: Page) => page.getByRole('button', { name: /siguiente/i })

/** Desde el inicio, como entra el jugador: «Jugar» en la barra de abajo y «Ronda Libre» en la hoja. */
async function abrirNuevaRonda(page: Page, t: ContadorDeToques) {
  await page.goto('/')
  await t.tocar(page.getByRole('button', { name: 'Jugar', exact: true }).first(), 'Jugar (barra)')
  await t.tocar(page.getByRole('link', { name: /Ronda Libre/ }).first(), 'Ronda Libre')
  await page.waitForURL(/ronda-libre\/nueva/, { timeout: 30_000 })
  await expect(siguiente(page)).toBeVisible({ timeout: 30_000 })
}

/** Paso Cancha: si no viene elegida, buscarla. Los tees y los hoyos, si no vienen elegidos, también cuentan. */
async function pasoCancha(page: Page, t: ContadorDeToques, avisos: string[]) {
  await capturar(page, 'ronda-cancha')
  if (await siguiente(page).isDisabled()) {
    const buscar = page.getByLabel('Buscar cancha')
    if (await buscar.isVisible().catch(() => false)) {
      await t.escribir(buscar, 'Leones', 'Buscar cancha')
      const club = page.locator('div[style*="min-height: 60px"]', { hasText: /leones/i }).first()
      await expect(club).toBeVisible({ timeout: 15_000 })
      await t.tocar(club, 'Elegir el club')
      if (await siguiente(page).isDisabled().catch(() => true)) {
        const recorrido = page.locator('div[style*="min-height: 56px"]', { hasText: /leones/i }).first()
        if (await recorrido.isVisible().catch(() => false)) await t.tocar(recorrido, 'Elegir el recorrido')
      }
    }
  }
  // Tees: si ninguno queda marcado, hay que tocar uno.
  const tees = page.locator('label', { hasText: /^Tees$/ }).locator('..').getByRole('button', { pressed: true })
  if (await siguiente(page).isDisabled() && (await page.locator('label', { hasText: /^Tees$/ }).count()) && !(await tees.count())) {
    await t.tocar(page.locator('label', { hasText: /^Tees$/ }).locator('..').getByRole('button').first(), 'Elegir tee')
    avisos.push('el tee no venía elegido')
  }
  const hoyos18 = page.getByRole('button', { name: /^18 hoyos/ })
  if (await hoyos18.count() && (await hoyos18.getAttribute('aria-pressed')) !== 'true') await t.tocar(hoyos18, '18 hoyos')
  await expect(siguiente(page)).toBeEnabled({ timeout: 15_000 })
  await t.tocar(siguiente(page), 'Siguiente (cancha)')
  await expect(subtitulo(page, /cómo quieres jugar/i)).toBeVisible({ timeout: 15_000 })
}

/** Paso Formato: stroke play y gross, contando solo lo que no venía marcado. */
async function pasoFormato(page: Page, t: ContadorDeToques) {
  await capturar(page, 'ronda-formato')
  const stroke = page.getByRole('button', { name: /^stroke play\b/i }).first()
  if ((await stroke.getAttribute('aria-pressed')) !== 'true') await t.tocar(stroke, 'Stroke Play')
  const gross = page.getByRole('group', { name: 'Hándicap' }).getByRole('button', { name: /^Gross/ })
  if (await gross.count() && (await gross.getAttribute('aria-pressed')) !== 'true') await t.tocar(gross, 'Gross')
  await t.tocar(siguiente(page), 'Siguiente (formato)')
  await expect(subtitulo(page, /con quién juegas/i)).toBeVisible({ timeout: 15_000 })
}

/** El índice propio, si la cuenta no lo trae. */
async function indicePropio(page: Page, t: ContadorDeToques, avisos: string[]) {
  const indice = page.getByRole('textbox', { name: 'Índice' })
  if ((await indice.count()) && !(await indice.first().inputValue())) {
    await t.escribir(indice.first(), '18', 'Índice propio')
    avisos.push('la cuenta de pruebas no trae índice: un usuario con índice se ahorra este toque')
  }
}

async function pasoConfirmarYCrear(page: Page, t: ContadorDeToques) {
  await expect(page.getByText(/confirmar ronda/i).first()).toBeVisible({ timeout: 15_000 })
  await capturar(page, 'ronda-confirmar')
  const crear = page.getByRole('button', { name: /^Crear ronda/ })
  await expect(crear).toBeEnabled({ timeout: 15_000 })
  await t.tocar(crear, 'Crear ronda')
  // Comprobación (no cuenta): la ronda quedó creada en la base.
  await expect(async () => {
    const { data } = await adminDePruebas().from('rondas_libres').select('id').eq('creador_id', userId).gte('created_at', desde)
    expect((data ?? []).length).toBeGreaterThan(creadas)
  }).toPass({ timeout: 30_000 })
  creadas++
}

test('A. juego solo, stroke play gross 18, en mi cancha', async ({ page }) => {
  const t = new ContadorDeToques()
  const avisos: string[] = []
  await abrirNuevaRonda(page, t)
  await pasoCancha(page, t, avisos)
  await pasoFormato(page, t)
  await capturar(page, 'ronda-jugadores-solo')
  const cadaUno = page.getByRole('button', { name: /cada uno en su celular/i })
  if (await cadaUno.count() && (await cadaUno.getAttribute('aria-pressed')) !== 'true') await t.tocar(cadaUno, 'Cada uno en su celular')
  await indicePropio(page, t, avisos)
  await t.tocar(siguiente(page), 'Siguiente (jugadores)')
  await pasoConfirmarYCrear(page, t)
  revisarTecho('A', t, avisos)
})

test('B. con tres amigos sin cuenta, yo anoto por todos', async ({ page }) => {
  const t = new ContadorDeToques()
  const avisos: string[] = []
  await abrirNuevaRonda(page, t)
  await pasoCancha(page, t, avisos)
  await pasoFormato(page, t)
  const porTodos = page.getByRole('button', { name: /yo anoto por todos/i })
  if ((await porTodos.getAttribute('aria-pressed')) !== 'true') await t.tocar(porTodos, 'Yo anoto por todos')
  await indicePropio(page, t, avisos)
  for (const [i, nombre] of AMIGOS.entries()) {
    const n = i + 2
    let campo = page.getByLabel(new RegExp(`nombre del jugador ${n}`, 'i'))
    if (!(await campo.count())) {
      await t.tocar(page.getByRole('button', { name: /\+ Agregar jugador/ }), 'Agregar jugador')
      campo = page.getByLabel(new RegExp(`nombre del jugador ${n}`, 'i'))
    }
    // Si el jugador parte como «Con cuenta», pasar a «Invitado» es un toque.
    const tarjeta = campo.locator('xpath=ancestor::div[.//button[normalize-space()="Invitado"]][1]')
    const invitado = tarjeta.getByRole('button', { name: 'Invitado', exact: true })
    if (await invitado.count() && (await campo.getAttribute('placeholder'))?.match(/cuenta/i)) await t.tocar(invitado, 'Invitado')
    await t.escribir(campo, nombre, 'Nombre del amigo')
  }
  await capturar(page, 'ronda-jugadores-grupo')
  await t.tocar(siguiente(page), 'Siguiente (jugadores)')
  await pasoConfirmarYCrear(page, t)
  revisarTecho('B', t, avisos)
})

test('C. repetir mi última ronda', async ({ page }) => {
  const t = new ContadorDeToques()
  const avisos: string[] = []
  await abrirNuevaRonda(page, t)
  const ultima = page.getByText('Tus últimas rondas').locator('..').getByRole('button').first()
  await expect(ultima).toBeVisible({ timeout: 20_000 })
  await t.tocar(ultima, 'Repetir la última ronda')
  // Repetir puede dejarla lista para confirmar o volver a pasar por los pasos: se sigue el camino que ofrezca.
  for (let paso = 0; paso < 4; paso++) {
    if (await page.getByRole('button', { name: /^Crear ronda/ }).isVisible().catch(() => false)) break
    await indicePropio(page, t, avisos)
    await expect(siguiente(page)).toBeEnabled({ timeout: 15_000 })
    await t.tocar(siguiente(page), `Siguiente (repetir, paso ${paso + 1})`)
  }
  await pasoConfirmarYCrear(page, t)
  revisarTecho('C', t, avisos)
})

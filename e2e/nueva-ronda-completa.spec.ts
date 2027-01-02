import { test, expect, type Locator, type Page } from '@playwright/test'
import { alPaso1 } from './helpers/nueva-ronda'
import { cleanupRondaFixture, createRondaFixture, getTestUserId } from './helpers/ronda-fixture'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { tapNav } from './helpers/tap-nav'

/**
 * De punta a punta, como un torneo: la ronda se crea en la pantalla de dos pasos, se anotan dos hoyos en el teléfono que lleva la
 * tarjeta y el leaderboard (que ve cualquiera) dice los mismos números, calculados acá a mano.
 */
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.describe.configure({ mode: 'default' })
test.setTimeout(120_000)

const INVITADOS = ['Andrés Prueba', 'Benjamín Ensayo', 'Carlos Muestra']
const INDICES = ['12', '1', '17', '20']
/** Los Leones, blanco: slope 129, rating 71,6, par 72 → round(índice × 129/113 − 0,4). */
const HCPS = [13, 1, 19, 22]
let userId = ''
let desde = ''
let previa = ''

const vista = (page: Page, v: string) => expect(page.locator('[data-vista]')).toHaveAttribute('data-vista', v)
const boton = (en: Page | Locator, name: string | RegExp) => en.getByRole('button', { name, exact: typeof name === 'string' })
const fila = (page: Page, nombre: string) => page.getByRole('listitem').filter({ hasText: nombre })

test.beforeAll(async () => {
  userId = await getTestUserId()
  previa = (await createRondaFixture({ creadorUserId: userId, invitados: INVITADOS })).id
  const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', previa)
  if (error) throw new Error(`no se pudo finalizar la ronda previa: ${error.message}`)
  desde = new Date().toISOString()
})
test.afterEach(async () => {
  const { data } = await adminDePruebas().from('rondas_libres').select('id').eq('creador_id', userId).gte('created_at', desde)
  for (const { id } of data ?? []) await cleanupRondaFixture(id)
})
test.afterAll(async () => { if (previa) await cleanupRondaFixture(previa) })

/** Los cuatro, con su índice, hasta el anotador. Devuelve el código de la ronda. */
async function crear(page: Page, formato: 'Stroke Play' | 'Scramble') {
  await page.route('**/api/ronda-libre/pantalla', r => r.fulfill({ json: { pantalla: 'a_pedido' } }))
  await page.goto('/ronda-libre/nueva?pantalla=dos-pasos')
  await alPaso1(page)
  await boton(page, new RegExp(`^${formato}`)).click()
  await boton(page, '18 hoyos').click()
  await boton(page, /^Neto/).click()
  await boton(page, /^Elegir (jugadores|equipos)$/).click()
  await vista(page, 'paso2')
  await boton(page, 'Agregar jugador').first().click()
  await vista(page, 'agregar')
  for (const n of INVITADOS) await boton(page, new RegExp(`^${n}`)).click()
  await boton(page, 'Agregar 3 jugadores').click()
  await vista(page, 'paso2')
  for (const [i, nombre] of ['(tú)', ...INVITADOS].entries()) {
    await boton(fila(page, nombre), /.+/).click()
    await page.getByRole('dialog').getByLabel('Índice', { exact: true }).fill(INDICES[i])
    await boton(page.getByRole('dialog'), 'Listo').click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(fila(page, nombre)).toContainText(String(HCPS[i]))
  }
  await expect(page.locator('#nueva-ronda-cta')).toHaveText('Ir al hoyo 1')
  await page.locator('#nueva-ronda-cta').click()
  await page.waitForURL(/\/ronda-libre\/[^/]+\/score-grupo/, { timeout: 30_000 })
  return new URL(page.url()).pathname.split('/')[2]
}

/** Anota un hoyo: cuánto sobre (o bajo) el par hizo cada uno, en el orden de las tarjetas. */
async function anotar(page: Page, vsPar: number[]) {
  await expect(boton(page, '+')).toHaveCount(vsPar.length, { timeout: 20_000 })
  for (const [i, d] of vsPar.entries()) {
    for (let n = 0; n < Math.abs(d); n++) await boton(page, d > 0 ? '+' : '−').nth(i).click()
  }
  await tapNav(page.getByRole('button', { name: /siguiente/i }))
}

test('Stroke Play Neto de 4: crear, anotar 2 hoyos y el leaderboard calza', async ({ page }) => {
  const codigo = await crear(page, 'Stroke Play')
  await anotar(page, [1, -1, 2, 1])
  await anotar(page, [1, 1, 1, 2])
  await page.goto(`/ronda-libre/${codigo}`)
  const filas = page.getByRole('button', { name: /^(Expandir|Colapsar) scorecard de / })
  // SI 13 y 7: HCP 13 recibe en los dos (+2 → E), HCP 1 en ninguno (E: neto y gross iguales), HCP 19 y 22 uno por hoyo (+3 → +1).
  await expect.poll(async () => {
    const leidas = await filas.evaluateAll(fs => fs.map(f => [...f.children].map(c => (c as HTMLElement).innerText.trim().replace(/\s*\n\s*/g, ' '))))
    return leidas.map(([, , hcp, score, thru]) => `${hcp}: ${score} (${thru})`).sort()
  }, { timeout: 20_000 }).toEqual(['13: E Gross +2 (2)', '19: +1 Gross +3 (2)', '1: E (2)', '22: +1 Gross +3 (2)'].sort())
})

test('Scramble de 2 parejas, Neto: crear, anotar 2 hoyos y el leaderboard calza', async ({ page }) => {
  const codigo = await crear(page, 'Scramble')
  await anotar(page, [1, -1])
  await anotar(page, [1, 1])
  await page.goto(`/ronda-libre/${codigo}`)
  const tabla = page.locator('div').filter({ has: page.getByText('Scramble', { exact: true }) }).filter({ has: page.getByText('Thru', { exact: true }) }).last()
  // 35 % del menor + 15 % del mayor: 0,35×1 + 0,15×13 = 2 y 0,35×19 + 0,15×22 = 10. Con SI 13 y 7, solo el de 10 recibe, en el hoyo 2.
  await expect.poll(async () => (await tabla.innerText()).split('\n').map(x => x.trim()).filter(Boolean), { timeout: 20_000 }).toEqual([
    'Scramble', 'Neto', 'POS', 'EQUIPO', 'NETO', 'GROSS', 'THRU',
    '1', 'Equipo 2', 'Benjamín Ensayo · Carlos MuestraHCP 10', '-1', 'E', '2',
    '2', 'Equipo 1', expect.stringMatching(/ · Andrés PruebaHCP 2$/), '+2', '+2', '2',
  ])
})

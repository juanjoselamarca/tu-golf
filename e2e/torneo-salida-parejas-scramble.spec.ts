import { test, expect, type Locator, type Page } from '@playwright/test'
import { marcarAvisoNoMolestarVisto } from './helpers/aviso-no-molestar'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { PAR_LEONES } from './helpers/simulacion-lb/oraculo'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo, type Sembrado,
} from './helpers/torneo-por-grupos'

/**
 * La salida compartida del Padre-Hijo del LB Open (jue 10-dic-2026): scramble neto de parejas a 9 hoyos saliendo por
 * el 10. Dos parejas que salen a la misma hora con UN anotador se anotan en UNA pantalla (pantalla de salida tipo
 * `parejas`, que pide dos o más tarjetas). Hasta hoy esto solo lo recorría la simulación del LB (fuera del CI).
 * Lo que se protege, tocando la pantalla como el anotador:
 *  1. Las dos tarjetas de pareja aparecen juntas al abrir cualquiera de las dos, y arrancan en el 10.
 *  2. Cada «+»/«−» va a SU pareja: los golpes guardados de cada una son exactamente los suyos, del 10 al 18.
 *  3. «Finalizar <pareja>» cierra solo esa tarjeta: la otra sigue anotable en la misma pantalla y se cierra aparte.
 *  4. El espectador sin cuenta (`/api/torneo/[slug]/live`) ve el bruto y el neto de cada pareja (calculados a mano).
 * El anotador asignado de los dos grupos es el organizador (usuario de prueba). Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

/** El armado compartido de `/live` puede tardar hasta 30 s en mostrar un golpe nuevo. */
const ESPERA_DEL_ARMADO_MS = 45_000
/** La misma hora para los dos grupos: eso los junta en una pantalla. */
const SALIDA = '2026-12-10T13:30:00+00:00'

const PAREJA_A = 'E2E Pareja Salida A'
const PAREJA_B = 'E2E Pareja Salida B'
const VUELTA = PAR_LEONES.slice(9, 18) // hoyos 10-18, par 36

// Pareja A: birdie en el 10, bogey en el 13 y el 17 → 37. Pareja B: birdie en el 11 y el 15, bogey en el 18 → 35.
// Distintas a propósito: si un golpe cayera en la pareja equivocada, los totales guardados lo delatan.
const GOLPES_A = VUELTA.map((p, i) => p + (i === 0 ? -1 : i === 3 || i === 7 ? 1 : 0))
const GOLPES_B = VUELTA.map((p, i) => p + (i === 1 || i === 5 ? -1 : i === 8 ? 1 : 0))
const suma = (g: number[]) => g.reduce((a, b) => a + b, 0)

/** La tarjeta de una pareja (diseño v26, id `tarjeta-del-hoyo-<equipo>`) en la pantalla de la salida. */
const tarjetaDe = (page: Page, pareja: string): Locator => page.locator('[id^="tarjeta-del-hoyo-"]').filter({ hasText: pareja })

/** Anota `golpes` en una tarjeta sin nada en ese hoyo: «Anotar par N» y luego «+» o «−». */
async function anotar(card: Locator, golpes: number, parEsperado: number) {
  const boton = card.getByRole('button', { name: `Anotar par ${parEsperado}`, exact: true })
  await expect(boton, `la tarjeta muestra el par ${parEsperado} de Los Leones`).toBeVisible({ timeout: 20_000 })
  await boton.click()
  const dif = golpes - parEsperado
  for (let k = 0; k < Math.abs(dif); k++) await card.getByRole('button', { name: dif > 0 ? '+' : '−', exact: true }).click()
}

async function estadoDeLaRonda(rondaId: string): Promise<string | null> {
  const r = await sinError('estado', adminClient().from('rondas_libres').select('estado').eq('id', rondaId).single()) as { estado: string }
  return r.estado
}

async function golpesDeLaPareja(rondaId: string): Promise<Record<string, Record<string, number>>> {
  const eq = await sinError('pareja', adminClient().from('ronda_equipos').select('nombre, scores').eq('ronda_id', rondaId)) as Array<{ nombre: string; scores: Record<string, number> | null }>
  return Object.fromEntries(eq.map(e => [e.nombre, e.scores ?? {}]))
}

const porHoyo = (g: number[]) => Object.fromEntries(g.map((x, i) => [String(10 + i), x]))

test('Padre-Hijo: dos parejas en una salida por el 10 — cada golpe a su pareja y «Finalizar» cierra solo esa', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000)
  const errores = erroresDePagina(page)
  expect([suma(GOLPES_A), suma(GOLPES_B)]).toEqual([37, 35])

  const s: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-salida-ph',
    nombre: 'E2E Padre-Hijo salida', formato: 'scramble', hoyoInicio: 10,
    grupos: [
      { nombre: PAREJA_A, jugadores: [{ nombre: 'E2E Padre Salida A', indice: 10 }, { nombre: 'E2E Hijo Salida A', indice: 20 }] },
      { nombre: PAREJA_B, jugadores: [{ nombre: 'E2E Padre Salida B', indice: 0 }, { nombre: 'E2E Hijo Salida B', indice: 30 }] },
    ],
  })
  const grupos = await sinError('salida', adminClient().from('tournament_groups').update({ tee_time: SALIDA, anotador_user_id: testUserId })
    .eq('tournament_id', s.tournamentId).select('id')) as unknown[]
  expect(grupos).toHaveLength(2)

  await iniciarDesdeElPanel(page, s, 4)
  const tarjetas = await tarjetasDelTorneo(s.tournamentId)
  expect(tarjetas.map(t => [t.grupo, t.formato_juego, t.modo_juego, t.holes, t.hoyo_inicio, t.estado])).toEqual([
    [PAREJA_A, 'scramble', 'neto', 9, 10, 'en_curso'],
    [PAREJA_B, 'scramble', 'neto', 9, 10, 'en_curso'],
  ])
  const [tA, tB] = tarjetas

  // Se entra por la tarjeta de la pareja B: la pantalla de la salida trae las dos.
  await page.setViewportSize({ width: 390, height: 844 })
  await marcarAvisoNoMolestarVisto(page, tA.codigo)
  await marcarAvisoNoMolestarVisto(page, tB.codigo)
  await page.goto(`/ronda-libre/${tB.codigo}/score-grupo`, { waitUntil: 'domcontentloaded' })
  const cardA = tarjetaDe(page, PAREJA_A)
  const cardB = tarjetaDe(page, PAREJA_B)
  await expect(cardA, 'la pareja A está en la pantalla de la salida').toBeVisible({ timeout: 30_000 })
  await expect(cardB, 'la pareja B está en la pantalla de la salida').toBeVisible()

  // Del 10 al 18, las dos parejas en cada hoyo. El torneo no pide drives: las tarjetas no los muestran.
  for (let h = 0; h < 9; h++) {
    await expect(page.getByRole('group', { name: 'Drive de' })).toHaveCount(0)
    await anotar(cardA, GOLPES_A[h], VUELTA[h])
    await anotar(cardB, GOLPES_B[h], VUELTA[h])
    if (h < 8) await page.getByRole('button', { name: /^Siguiente/ }).click()
  }

  // Cada golpe quedó en su pareja, en las claves 10 a 18 (nada en la ida).
  await expect.poll(() => golpesDeLaPareja(tA.rondaId), { timeout: 20_000, message: 'golpes de la pareja A' }).toEqual({ [PAREJA_A]: porHoyo(GOLPES_A) })
  await expect.poll(() => golpesDeLaPareja(tB.rondaId), { timeout: 20_000, message: 'golpes de la pareja B' }).toEqual({ [PAREJA_B]: porHoyo(GOLPES_B) })

  // Finalizar la pareja A cierra solo esa: la B sigue en la pantalla con su propio «Finalizar».
  await page.getByRole('button', { name: `Finalizar ${PAREJA_A}`, exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(tA.rondaId), { timeout: 20_000, message: 'la tarjeta de la pareja A queda cerrada' }).toBe('finalizada')
  expect(await estadoDeLaRonda(tB.rondaId), 'cerrar la pareja A no cierra la B').toBe('en_curso')
  await expect(page.getByRole('region', { name: `${PAREJA_A}: Finalizada` })).toContainText('Tarjeta finalizada.')
  await expect(page.getByRole('region', { name: `${PAREJA_B}: Finalizada` })).toHaveCount(0)
  await expect(cardB.getByRole('button', { name: '+', exact: true }), 'la pareja B sigue anotable en la pantalla').toBeEnabled()
  expect([tA.codigo, tB.codigo].map(c => `/ronda-libre/${c}/score-grupo`), 'finalizar una pareja no saca al anotador de la salida')
    .toContain(new URL(page.url()).pathname)

  await page.getByRole('button', { name: `Finalizar ${PAREJA_B}`, exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(tB.rondaId), { timeout: 20_000, message: 'la tarjeta de la pareja B queda cerrada' }).toBe('finalizada')

  // El espectador sin cuenta. Hándicap de juego de la pareja en la vuelta de Los Leones blanco (35 % del menor + 15 %
  // del mayor, cálculo a mano en torneo-en-vivo-copa-y-scramble.spec.ts): (10, 20) → 4; (0, 30) → 2.
  // A: 37 − 4 = 33 (−3). B: 35 − 2 = 33 (−3).
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
  try {
    await expect(async () => {
      const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
      expect(res.status()).toBe(200)
      const teams = (await res.json()).teams as Array<{ name: string; team_scores_per_hole: number[]; team_total: number; gross_total: number; vs_par: number; thru: number }>
      expect(teams).toHaveLength(2)
      const de = (n: string) => {
        const e = teams.find(x => x.name === n)
        return e && { porHoyo: e.team_scores_per_hole, bruto: e.gross_total, neto: e.team_total, vsPar: e.vs_par, thru: e.thru }
      }
      expect(de(PAREJA_A)).toEqual({ porHoyo: GOLPES_A, bruto: 37, neto: 33, vsPar: -3, thru: 9 })
      expect(de(PAREJA_B)).toEqual({ porHoyo: GOLPES_B, bruto: 35, neto: 33, vsPar: -3, thru: 9 })
    }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
  } finally {
    await ctx.close()
  }
  expect(errores).toEqual([])
})

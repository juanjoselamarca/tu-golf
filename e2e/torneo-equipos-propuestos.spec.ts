import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { adminClient, DEFAULT_COURSE_ID, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'

/**
 * Pantalla 12 del diseño v4 (plan crear-torneo v4 PR 8b): al cerrar la inscripción de un Scramble de parejas, la fila
 * «Parejas y anotadores» abre los equipos que propone la app, con su HCP, su salida y quién anota, y «Usar estos
 * equipos» los arma. Con número impar queda uno sin pareja y la app pregunta antes (el trío del PR 9).
 *
 * El golf se verifica contra la regla, no contra el código: el HCP de una pareja es 35/15 del hándicap de cancha WHS de
 * cada uno (índice × slope / 113 + (rating − par)), del menor al mayor, con un solo redondeo al final; el de tres,
 * 30/20/10. Solo contra la app local y la base de pruebas (`scripts/test-db/e2e-local.mjs`). Todo se borra al final.
 */

test.describe.configure({ mode: 'serial' })

const DIR = join(process.cwd(), '.claude', 'capturas-equipos-propuestos')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4', 'v4-12.png')
const TEMAS = ['claro', 'oscuro'] as const
/** Índices de Jugador 1..8. En orden de lista: parejas 1-2, 3-4, 5-6, 7-8. Con 7, el séptimo va a la de 5-6 (suma 24). */
const INDICES = [2.0, 6.0, 4.0, 9.0, 8.1, 15.8, 12.3, 3.0]
const torneos: string[] = []

async function sembrar(n: number, formato: 'scramble' | 'best_ball' = 'scramble', nombres?: readonly string[]): Promise<{ id: string; slug: string; jugadores: string[] }> {
  const admin = adminClient()
  const slug = `e2e-equipos-propuestos-${n}-${sufijo()}`
  const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const tee = await sinError('tee blanco', admin.from('course_tees').select('id').eq('course_id', DEFAULT_COURSE_ID)
    .eq('nombre', 'blanco').eq('genero', 'M').limit(1).single()) as { id: string }
  const t = await sinError('insert tournaments', admin.from('tournaments').insert({
    name: `E2E ${formato === 'scramble' ? 'Scramble' : 'Mejor bola'} de parejas (${n})`, slug, organizer_id: await getTestUserId(), course_id: DEFAULT_COURSE_ID,
    course_name: 'Los Leones', tees: 'blanco', date_start: fecha, format: formato, formato_juego: formato,
    modo_juego: 'neto', hcp_calc_mode: 'whs', hcp_pct: 100, hole_count: 18, total_rounds: 1, status: 'open', max_players: n,
    team_config: formato === 'scramble' ? { size: 2, handicap: { modo: 'oficial' }, formation_mode: 'manual' } : { size: 2, formation_mode: 'manual' },
  }).select('id').single()) as { id: string }
  torneos.push(t.id)
  const jugadores: string[] = []
  for (const [i, indice] of INDICES.slice(0, n).entries()) {
    const j = await sinError('insert players', admin.from('players').insert({
      tournament_id: t.id, user_id: null, pending_user_id: randomUUID(), player_name: nombres?.[i] ?? `Jugador ${i + 1}`,
      handicap_at_registration: indice, status: 'approved', tees: 'blanco', tee_id: tee.id, genero: 'M',
    }).select('id').single()) as { id: string }
    jugadores.push(j.id)
  }
  return { id: t.id, slug, jugadores }
}

test.afterAll(async () => {
  if (torneos.length === 0) return
  const { error } = await adminClient().from('tournaments').delete().in('id', torneos)
  if (error) throw new Error(`limpieza: ${error.message}`)
})

async function telefono(browser: Browser, baseURL: string | undefined, tema: typeof TEMAS[number], ancho = 390): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: ancho, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

/** Hándicap de cancha WHS sin redondear de cada índice, con el tee blanco y el par de los 18 de la cancha. */
async function cancha(): Promise<(indice: number) => number> {
  const admin = adminClient()
  const tee = await sinError('tee', admin.from('course_tees').select('rating, slope').eq('course_id', DEFAULT_COURSE_ID)
    .eq('nombre', 'blanco').eq('genero', 'M').limit(1).single()) as { rating: number; slope: number }
  const hoyos = await sinError('hoyos', admin.from('course_holes').select('par').eq('course_id', DEFAULT_COURSE_ID).lte('numero', 18)) as Array<{ par: number }>
  expect(hoyos).toHaveLength(18)
  const par = hoyos.reduce((s, h) => s + h.par, 0)
  return (indice) => indice * tee.slope / 113 + (tee.rating - par)
}
const ordenados = (ch: (i: number) => number, indices: number[]) => indices.map(ch).sort((a, b) => a - b)
const pareja = (ch: (i: number) => number, a: number, b: number) => { const [x, y] = ordenados(ch, [a, b]); return Math.round(0.35 * x + 0.15 * y) }
const deTres = (ch: (i: number) => number, ix: number[]) => { const [x, y, z] = ordenados(ch, ix); return Math.round(0.30 * x + 0.20 * y + 0.10 * z) }

async function abrir(page: Page, slug: string) {
  await page.goto(`/organizador/${slug}/jugadores`)
  expect(page.url()).not.toContain('/login')
  const fila = page.getByTestId('panel-para-jugar').getByRole('button', { name: /Parejas y anotadores/ })
  await expect(fila).toBeVisible({ timeout: 30_000 })
  await fila.click()
  const pantalla = page.getByRole('dialog', { name: 'Equipos' })
  await expect(pantalla).toBeVisible()
  return pantalla
}

async function gruposEnLaBase(tournamentId: string) {
  const admin = adminClient()
  const grupos = await sinError('grupos', admin.from('tournament_groups').select('id, name, tournament_group_players(player_id)')
    .eq('tournament_id', tournamentId).order('sort_order')) as Array<{ id: string; name: string; tournament_group_players: Array<{ player_id: string }> }>
  return grupos.map((g) => g.tournament_group_players.map((p) => p.player_id).sort())
}

test('8 inscritos: 4 parejas con su HCP 35/15, salida y anotador; «Usar estos equipos» las arma', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await sembrar(8)
  const ch = await cancha()

  const pantalla = await abrir(page, s.slug)
  const equipos = pantalla.getByTestId('equipo-propuesto')
  await expect(equipos).toHaveCount(4)
  await expect(pantalla.getByText('Cerró la inscripción: 8 de 8.')).toBeVisible()
  for (let e = 0; e < 4; e++) {
    await expect(equipos.nth(e)).toContainText(`Jugador ${2 * e + 1} y Jugador ${2 * e + 2}`)
    await expect(equipos.nth(e).getByTestId('hcp-del-equipo')).toHaveText(String(pareja(ch, INDICES[2 * e], INDICES[2 * e + 1])), { timeout: 15_000 })
    await expect(equipos.nth(e)).toContainText(/Sale \d\d:\d\d · /)
  }
  await expect(pantalla.getByTestId('sin-equipo')).toHaveCount(0)

  if (process.env.CAPTURAS) {
    mkdirSync(DIR, { recursive: true })
    copyFileSync(MOCKUP, join(DIR, '12-mockup.png'))
    for (const tema of TEMAS) {
      const p = await telefono(browser, baseURL, tema)
      const d = await abrir(p, s.slug)
      await expect(d.getByTestId('hcp-del-equipo').first()).not.toHaveText('', { timeout: 15_000 })
      await p.screenshot({ path: join(DIR, `12-par-${tema}.png`) })
      await p.context().close()
    }
  }

  await pantalla.getByRole('button', { name: 'Usar estos equipos' }).click()
  await expect(pantalla).toBeHidden({ timeout: 15_000 })
  await expect.poll(() => gruposEnLaBase(s.id), { timeout: 15_000 }).toEqual(
    [0, 1, 2, 3].map((e) => [s.jugadores[2 * e], s.jugadores[2 * e + 1]].sort()),
  )
  expect(errores).toEqual([])
})

test('7 inscritos: queda uno sin pareja, la app pregunta y el trío entra con 30/20/10 a la pareja más alta', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await sembrar(7)
  const ch = await cancha()

  const pantalla = await abrir(page, s.slug)
  await expect(pantalla.getByText('7 inscritos en un Scramble de parejas.')).toBeVisible()
  await expect(pantalla.getByTestId('sin-equipo')).toContainText('Jugador 7')
  const usar = pantalla.getByRole('button', { name: 'Usar estos equipos' })
  await expect(usar).toBeDisabled()
  await expect(pantalla.getByRole('button', { name: 'Cambiar', exact: true })).toHaveCount(0)

  if (process.env.CAPTURAS) {
    mkdirSync(DIR, { recursive: true })
    for (const tema of TEMAS) {
      const p = await telefono(browser, baseURL, tema)
      const d = await abrir(p, s.slug)
      await expect(d.getByTestId('hcp-del-equipo').first()).not.toHaveText('', { timeout: 15_000 })
      await p.screenshot({ path: join(DIR, `12-impar-${tema}.png`) })
      await d.getByTestId('trio-sumar').click()
      await expect(d.getByTestId('equipo-propuesto').nth(2)).toContainText('Jugador 7')
      await expect(d.getByTestId('equipo-propuesto').nth(2).getByTestId('hcp-del-equipo')).toHaveText(/\d/, { timeout: 15_000 })
      await p.screenshot({ path: join(DIR, `12-trio-${tema}.png`) })
      await p.context().close()
    }
    // El teléfono más angosto (320 px): el nombre, la marca del trío y el HCP no se pisan.
    const angosto = await telefono(browser, baseURL, 'claro', 320)
    const d = await abrir(angosto, s.slug)
    await d.getByTestId('trio-sumar').click()
    await expect(d.getByTestId('equipo-propuesto').nth(2).getByTestId('hcp-del-equipo')).toHaveText(/\d/, { timeout: 15_000 })
    const anchoDelDoc = await angosto.evaluate(() => document.documentElement.scrollWidth)
    expect(anchoDelDoc, 'sin scroll horizontal a 320 px').toBeLessThanOrEqual(320)
    await angosto.screenshot({ path: join(DIR, '12-trio-320-claro.png') })
    await angosto.context().close()
  }

  await pantalla.getByTestId('trio-sumar').click()
  const equipos = pantalla.getByTestId('equipo-propuesto')
  await expect(equipos).toHaveCount(3)
  await expect(equipos.nth(2)).toContainText('Jugador 5, Jugador 6 y Jugador 7')
  await expect(equipos.nth(2).getByTestId('marca-del-trio')).toContainText('de 3')
  await expect(pantalla.getByTestId('marca-del-trio')).toHaveCount(1)
  const trio = deTres(ch, INDICES.slice(4, 7))
  expect(trio, 'el caso distingue 30/20/10 de 35/15').not.toBe(pareja(ch, INDICES[4], INDICES[5]))
  await expect(equipos.nth(2).getByTestId('hcp-del-equipo')).toHaveText(String(trio), { timeout: 15_000 })
  await expect(equipos.nth(0).getByTestId('hcp-del-equipo')).toHaveText(String(pareja(ch, INDICES[0], INDICES[1])))
  await expect(pantalla.getByTestId('sin-equipo')).toHaveCount(0)

  await usar.click()
  await expect(pantalla).toBeHidden({ timeout: 15_000 })
  const j = s.jugadores
  await expect.poll(() => gruposEnLaBase(s.id), { timeout: 15_000 }).toEqual([[j[0], j[1]].sort(), [j[2], j[3]].sort(), [j[4], j[5], j[6]].sort()])
  expect(errores).toEqual([])
})

test('mejor bola: cada uno juega con su HCP, así que no hay columna HCP ni aviso; «Usar» arma las parejas', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const pedidosDeHcp: string[] = []
  page.on('request', (r) => { if (r.url().includes('/parejas/handicap/propuesta')) pedidosDeHcp.push(r.url()) })
  const s = await sembrar(4, 'best_ball')

  const pantalla = await abrir(page, s.slug)
  const equipos = pantalla.getByTestId('equipo-propuesto')
  await expect(equipos).toHaveCount(2)
  await expect(equipos.nth(0)).toContainText('Jugador 1 y Jugador 2')
  await expect(pantalla.getByTestId('hcp-del-equipo')).toHaveCount(0)
  await expect(pantalla.getByText('No se pudo leer el HCP de los equipos.')).toHaveCount(0)
  expect(pedidosDeHcp, 'en mejor bola no se pide HCP de equipo').toEqual([])

  if (process.env.CAPTURAS) {
    mkdirSync(DIR, { recursive: true })
    for (const tema of TEMAS) {
      const p = await telefono(browser, baseURL, tema)
      await abrir(p, s.slug)
      await p.screenshot({ path: join(DIR, `12-mejor-bola-${tema}.png`) })
      await p.context().close()
    }
  }

  await pantalla.getByRole('button', { name: 'Usar estos equipos' }).click()
  await expect(pantalla).toBeHidden({ timeout: 15_000 })
  const j = s.jugadores
  await expect.poll(() => gruposEnLaBase(s.id), { timeout: 15_000 }).toEqual([[j[0], j[1]].sort(), [j[2], j[3]].sort()])
  expect(errores).toEqual([])
})

/** 7 inscritos con dos parejas ya armadas; la de 5-6 (la más alta) con un HCP fijado a mano por el comité. */
async function sembrarConParejas(): Promise<{ id: string; slug: string; jugadores: string[]; conHcpAMano: string }> {
  const s = await sembrar(7)
  const admin = adminClient()
  const pareja = async (nombre: string, orden: number, ids: string[], hcp: number | null) => {
    const g = await sinError('insert tournament_groups', admin.from('tournament_groups').insert({
      tournament_id: s.id, name: nombre, sort_order: orden, handicap_comite: hcp,
    }).select('id').single()) as { id: string }
    for (const id of ids) await sinError('insert tournament_group_players', admin.from('tournament_group_players').insert({ group_id: g.id, player_id: id }).select('id'))
    return g.id
  }
  await pareja('Pareja 1', 0, [s.jugadores[0], s.jugadores[1]], null)
  const conHcpAMano = await pareja('Pareja 2', 1, [s.jugadores[4], s.jugadores[5]], 9)
  return { ...s, conHcpAMano }
}

test('el tercero cae en una pareja ya armada con HCP a mano: se ve el 30/20/10 que va a quedar y el HCP a mano se borra', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await sembrarConParejas()
  const ch = await cancha()
  const trio = deTres(ch, INDICES.slice(4, 7))
  expect(trio, 'el caso distingue el HCP a mano del calculado').not.toBe(9)

  const pantalla = await abrir(page, s.slug)
  await pantalla.getByTestId('trio-sumar').click()
  await expect(pantalla.getByText('Armamos 1 pareja. Jugador 7 se suma a Pareja 2.')).toBeVisible()
  const delTrio = pantalla.getByTestId('equipo-propuesto').filter({ hasText: 'Jugador 7' })
  await expect(delTrio).toContainText('Pareja 2')
  await expect(delTrio.getByTestId('hcp-del-equipo')).toHaveText(String(trio), { timeout: 15_000 })
  await expect(pantalla.getByTestId('trio-cambiar')).toHaveText('Cambiar respuesta')

  if (process.env.CAPTURAS) {
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: join(DIR, '12-trio-a-pareja-armada-claro.png') })
    // Aviso de incompleto: la escritura de las horas falla (otro torneo igual, para no gastar este).
    const otro = await sembrarConParejas()
    const p = await telefono(browser, baseURL, 'claro')
    await p.route('**/rest/v1/tournament_groups**', (r) => (r.request().method() === 'PATCH' && (r.request().postData() ?? '').includes('tee_time')
      ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"falla de prueba"}' }) : r.continue()))
    const d = await abrir(p, otro.slug)
    await d.getByTestId('trio-sumar').click()
    await d.getByRole('button', { name: 'Usar estos equipos' }).click()
    await expect(p.getByText('Falta alguna hora o quién anota.', { exact: false })).toBeVisible({ timeout: 15_000 })
    await p.screenshot({ path: join(DIR, '12-aviso-incompleto-claro.png') })
    await p.context().close()
  }

  await pantalla.getByRole('button', { name: 'Usar estos equipos' }).click()
  await expect(page.getByText('1 pareja armada, con hora de salida. Jugador 7 se suma a Pareja 2.')).toBeVisible({ timeout: 15_000 })
  if (process.env.CAPTURAS) await page.screenshot({ path: join(DIR, '12-aviso-exito-claro.png') })
  const j = s.jugadores
  await expect.poll(() => gruposEnLaBase(s.id), { timeout: 15_000 }).toEqual([[j[0], j[1]].sort(), [j[4], j[5], j[6]].sort(), [j[2], j[3]].sort()])
  const g = await sinError('grupo', adminClient().from('tournament_groups').select('handicap_comite').eq('id', s.conHcpAMano).single()) as { handicap_comite: number | null }
  expect(g.handicap_comite, 'lo que se mostró (el calculado) es lo que queda').toBeNull()
  expect(errores).toEqual([])
})

// Nombres reales y largos: cada pareja se llama por apellidos («Echeverría / Undurraga»), lo más largo que arma la app.
const LARGOS = ['Cristóbal Echeverría', 'Maximiliano Undurraga', 'Bartolomé Larraín', 'Sebastián Valdivieso',
  'Francisco Errázuriz', 'Joaquín Montalva', 'Guillermo Santa María']

test('nombres largos: la respuesta del trío se lee entera, con «Cambiar respuesta» en su línea (sumar y esperar, 320 y 390 px)', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  const s = await sembrar(7, 'scramble', LARGOS)
  if (process.env.CAPTURAS) mkdirSync(DIR, { recursive: true })
  for (const ancho of [320, 390]) {
    for (const tema of TEMAS) {
      const p = await telefono(browser, baseURL, tema, ancho)
      const errores: string[] = []
      p.on('pageerror', (e) => errores.push(e.message))
      const d = await abrir(p, s.slug)
      for (const [eleccion, texto] of [['trio-sumar', /^Guillermo Santa María juega en \S+ \/ \S+, de\u00a03\.$/], ['trio-esperar', /^Esperamos a un jugador más/]] as const) {
        await d.getByTestId(eleccion).click()
        const cambiar = d.getByTestId('trio-cambiar')
        await expect(cambiar).toHaveText('Cambiar respuesta')
        const respuesta = cambiar.locator('xpath=preceding-sibling::p[1]')
        await expect(respuesta).toHaveText(texto)
        const [r, c] = [await respuesta.boundingBox(), await cambiar.boundingBox()]
        expect(c!.y, 'el botón va debajo del texto, no le quita ancho').toBeGreaterThanOrEqual(r!.y + r!.height - 1)
        expect(c!.height, 'táctil ≥44 px').toBeGreaterThanOrEqual(44)
        expect(await p.evaluate(() => document.documentElement.scrollWidth), `sin scroll horizontal a ${ancho} px`).toBeLessThanOrEqual(ancho)
        if (process.env.CAPTURAS) {
          // La foto con el HCP ya leído de cada equipo (sin él la columna sale vacía).
          for (const hcp of await d.getByTestId('hcp-del-equipo').all()) await expect(hcp).toHaveText(/\d/, { timeout: 15_000 })
          await cambiar.scrollIntoViewIfNeeded()
          await p.screenshot({ path: join(DIR, `12-largo-${eleccion === 'trio-sumar' ? 'trio' : 'esperar'}-${ancho}-${tema}.png`) })
        }
        await cambiar.click()
        await expect(d.getByTestId('trio-sumar')).toBeVisible()
      }
      expect(errores).toEqual([])
      await p.context().close()
    }
  }
})

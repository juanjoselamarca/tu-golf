import { randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { adminClient, DEFAULT_COURSE_ID, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'
import { confirmarInicio } from './helpers/torneo-por-grupos'

/**
 * Trío en un Scramble de parejas (regla de Juanjo 18-dic-2026, plan crear-torneo v4 PR 9, pantalla 12).
 * 7 inscritos: 3 parejas armadas y Jugador 7 sin pareja. El organizador lo suma a un equipo de 3 desde Inscritos
 * (queda 2 parejas + 1 trío), inicia, el trío anota y el leaderboard le da el neto con el HCP del equipo de 3.
 *
 * El golf se verifica contra la regla, no contra el código: el HCP del trío es el 30/20/10 que adopta el producto (la
 * tabla del Apéndice C trae 35/15 de 2 y 25/20/15/10 de 4; la de 3 es la práctica de clubes), aplicado al hándicap de
 * cancha WHS de cada uno (índice × slope / 113 + (rating − par)), del menor al
 * mayor, con un solo redondeo al final. El de 35/15 de una pareja daría otro número.
 * Solo contra la app local y la base de pruebas (`scripts/test-db/e2e-local.mjs`). Todo cuelga del torneo y se borra.
 */

test.describe.configure({ mode: 'serial' })

const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4', 'v4-12.png')
let tournamentId = ''
let slug = ''
let teeId = ''
const jugadorIds: string[] = []
const grupoIds: string[] = []
/** Índices de Jugador 1..7. Las parejas suman 8, 13 y 24: el séptimo va a Equipo 3 (la de números más altos). */
const INDICES = [2.0, 6.0, 4.0, 9.0, 8.1, 15.8, 12.3]

test.beforeAll(async () => {
  const testUserId = await getTestUserId()
  const admin = adminClient()
  slug = `e2e-trio-scramble-${sufijo()}`
  const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const tee = await sinError('tee blanco', admin.from('course_tees').select('id').eq('course_id', DEFAULT_COURSE_ID)
    .eq('nombre', 'blanco').eq('genero', 'M').limit(1).single()) as { id: string }
  teeId = tee.id
  const t = await sinError('insert tournaments', admin.from('tournaments').insert({
    name: 'E2E Scramble de parejas con trío', slug, organizer_id: testUserId, course_id: DEFAULT_COURSE_ID,
    course_name: 'Los Leones', tees: 'blanco', date_start: fecha, format: 'scramble', formato_juego: 'scramble',
    modo_juego: 'neto', hcp_calc_mode: 'whs', hcp_pct: 100, hole_count: 18, total_rounds: 1, status: 'open',
    team_config: { size: 2, handicap: { modo: 'oficial' }, formation_mode: 'manual' },
  }).select('id').single()) as { id: string }
  tournamentId = t.id
  for (const [i, indice] of INDICES.entries()) {
    const j = await sinError('insert players', admin.from('players').insert({
      tournament_id: t.id, user_id: null, pending_user_id: randomUUID(), player_name: `Jugador ${i + 1}`,
      handicap_at_registration: indice, status: 'approved', tees: 'blanco', tee_id: teeId, genero: 'M',
    }).select('id').single()) as { id: string }
    jugadorIds.push(j.id)
  }
  for (let e = 0; e < 3; e++) {
    const g = await sinError('insert grupo', admin.from('tournament_groups').insert({
      tournament_id: t.id, name: `Equipo ${e + 1}`, sort_order: e,
    }).select('id').single()) as { id: string }
    grupoIds.push(g.id)
    for (const playerId of jugadorIds.slice(e * 2, e * 2 + 2)) {
      await sinError('insert tgp', admin.from('tournament_group_players').insert({ group_id: g.id, player_id: playerId }).select('id'))
    }
  }
})

test.afterAll(async () => {
  if (!tournamentId) return
  const admin = adminClient()
  const { data: grupos, error } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', tournamentId)
  if (error) throw new Error(`limpieza: ${error.message}`)
  const rondas = (grupos ?? []).map((g) => g.ronda_libre_id as string | null).filter((r): r is string => Boolean(r))
  const { error: eT } = await admin.from('tournaments').delete().eq('id', tournamentId)
  if (eT) throw new Error(`limpieza torneo: ${eT.message}`)
  if (rondas.length > 0) {
    const { error: eR } = await admin.from('rondas_libres').delete().in('id', rondas)
    if (eR) throw new Error(`limpieza rondas: ${eR.message}`)
  }
})

async function telefono(browser: Browser, baseURL: string | undefined, oscuro: boolean): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: oscuro ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, oscuro ? 'dark' : 'light')
  return ctx.newPage()
}

/** Redondeo WHS (6.2a): al entero más cercano, .5 hacia arriba. */
const redondearWHS = (v: number) => Math.round(v)
/** «E», «+3», «−2» (U+2212) → número. */
const vsPar = (s: string) => (s.trim() === 'E' ? 0 : Number(s.trim().replace('−', '-')))

test('7 inscritos en scramble de parejas: el séptimo se suma a un equipo de 3 que juega con 30/20/10', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const admin = adminClient()

  // 1. Pantalla 12 en Inscritos: queda uno sin pareja y la app pregunta qué hacer.
  await page.goto(`/organizador/${slug}/jugadores?paso=inscritos`)
  expect(page.url()).not.toContain('/login')
  const trio = page.getByTestId('trio-de-parejas')
  await expect(trio).toBeVisible({ timeout: 30_000 })
  await expect(trio.getByText('7 inscritos en un Scramble de parejas.')).toBeVisible()
  await expect(trio.getByRole('heading', { name: '¿Qué hacemos con Jugador 7?' })).toBeVisible()
  await expect(trio.getByText('HCP del equipo: 30 %, 20 % y 10 %. Lo puedes cambiar a mano.')).toBeVisible()

  const capturas = join(process.cwd(), '.claude', 'capturas-trio-scramble')
  if (process.env.CAPTURAS) {
    mkdirSync(capturas, { recursive: true })
    copyFileSync(MOCKUP, join(capturas, '12-mockup.png'))
    for (const oscuro of [false, true]) {
      const p = await telefono(browser, baseURL, oscuro)
      await p.goto(`/organizador/${slug}/jugadores?paso=inscritos`)
      const bloque = p.getByTestId('trio-de-parejas')
      await expect(bloque).toBeVisible({ timeout: 30_000 })
      await bloque.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await p.screenshot({ path: join(capturas, `12-${oscuro ? 'oscuro' : 'claro'}.png`) })
      await p.context().close()
    }
  }

  // 2. «Sumarlo a un equipo de 3»: entra a Equipo 3, la pareja de números más altos.
  await trio.getByTestId('trio-sumar').click()
  await expect.poll(async () => {
    const { data } = await admin.from('tournament_group_players').select('group_id').eq('player_id', jugadorIds[6]).maybeSingle()
    return (data as { group_id: string } | null)?.group_id ?? null
  }, { timeout: 15_000 }).toBe(grupoIds[2])
  await expect(page.getByTestId('trio-de-parejas')).toHaveCount(0)

  // 3. En Grupos el trío está completo (3/3) y su caja dice «HCP equipo».
  await page.goto(`/organizador/${slug}/jugadores?paso=grupos`)
  await expect(page.getByText('3/3', { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/^HCP equipo/)).toHaveCount(1)
  if (process.env.CAPTURAS) {
    for (const oscuro of [false, true]) {
      const p = await telefono(browser, baseURL, oscuro)
      await p.goto(`/organizador/${slug}/jugadores?paso=grupos`)
      const caja = p.getByText(/^HCP equipo/)
      await expect(caja).toBeVisible({ timeout: 30_000 })
      await p.screenshot({ path: join(capturas, `12-grupos-${oscuro ? 'oscuro' : 'claro'}.png`), fullPage: true })
      await p.context().close()
    }
  }

  // 4. Inicio.
  const boton = page.getByRole('button', { name: 'Revisar e iniciar' })
  await expect(boton).toBeEnabled({ timeout: 30_000 })
  await boton.click()
  await confirmarInicio(page, slug, page.getByRole('button', { name: 'Iniciar torneo', exact: true }))
  await expect.poll(async () => {
    const { data } = await admin.from('tournaments').select('status').eq('id', tournamentId).single()
    return data?.status
  }, { timeout: 30_000 }).toBe('in_progress')

  // 5. El HCP del trío, contra la regla: 30/20/10 sobre el hándicap de cancha sin redondear de cada uno.
  const teeDb = await sinError('tee', admin.from('course_tees').select('rating, slope').eq('id', teeId).single()) as { rating: number; slope: number }
  const hoyos = await sinError('hoyos', admin.from('course_holes').select('numero, par').eq('course_id', DEFAULT_COURSE_ID).lte('numero', 18).order('numero')) as Array<{ numero: number; par: number }>
  expect(hoyos).toHaveLength(18)
  const par = hoyos.reduce((s, h) => s + h.par, 0)
  const ch = (indice: number) => indice * teeDb.slope / 113 + (teeDb.rating - par)
  const [bajo, medio, alto] = INDICES.slice(4, 7).map(ch).sort((a, b) => a - b)
  const esperado = redondearWHS(0.30 * bajo + 0.20 * medio + 0.10 * alto)
  const deLaPareja = redondearWHS(0.35 * bajo + 0.15 * medio)
  expect(esperado, 'el caso distingue 30/20/10 de 35/15').not.toBe(deLaPareja)

  const g3 = await sinError('grupo', admin.from('tournament_groups').select('ronda_libre_id').eq('id', grupoIds[2]).single()) as { ronda_libre_id: string }
  const equipos = await sinError('equipo', admin.from('ronda_equipos')
    .select('id, handicap_equipo, handicap_equipo_juego, handicap_origen, ronda_equipo_jugadores(jugador_id)').eq('ronda_id', g3.ronda_libre_id)) as Array<{
      id: string; handicap_equipo: number; handicap_equipo_juego: number | null; handicap_origen: string; ronda_equipo_jugadores: unknown[]
    }>
  expect(equipos).toHaveLength(1)
  expect(equipos[0].ronda_equipo_jugadores).toHaveLength(3)
  expect(equipos[0]).toMatchObject({ handicap_equipo: esperado, handicap_origen: 'calculado' })
  expect(equipos[0].handicap_equipo_juego ?? esperado).toBe(esperado)

  // 6. El trío anota los 18 (par en todos, bogey en el 1: +1 gross) y el leaderboard le da neto = gross − HCP.
  const scores = Object.fromEntries(hoyos.map((h) => [String(h.numero), h.par + (h.numero === 1 ? 1 : 0)]))
  await sinError('anotar', admin.from('ronda_equipos').update({ scores }).eq('id', equipos[0].id).select('id'))

  await page.goto(`/torneo/${slug}`)
  const fila = page.locator('tr[data-fila]').filter({ hasText: 'Equipo 3' })
  await expect(fila).toBeVisible({ timeout: 30_000 })
  const celdas = (await fila.locator('td').allInnerTexts()).map((s) => s.trim())
  // POS · EQUIPO · NETO · GROSS · THRU
  expect(vsPar(celdas[3])).toBe(1)
  expect(vsPar(celdas[2])).toBe(1 - esperado)
  await fila.getByRole('button').first().click()
  await expect(page.getByTestId('tarjeta-del-equipo')).toContainText(`HCP ${esperado}`)
  await expect(page.getByTestId('tarjeta-del-equipo')).toContainText('Jugador 7')
  expect(errores).toEqual([])
})

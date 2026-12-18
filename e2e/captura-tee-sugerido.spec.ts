import { test, expect, type Browser, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_COURSE_ID, adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto, type Jugador } from './helpers/torneo-por-grupos'

/**
 * Pantalla 6 del diseño v4 (jugadores por equipo con tee sugerido) a 390 px, claro y oscuro, al lado del mockup, y el
 * toque de «Confirmar los N sugeridos» de punta a punta: después de confirmar, los tees quedan guardados en la base con
 * el mismo tee que se sugería y el botón desaparece. Solo contra la app local y la base de pruebas
 * (`scripts/test-db/e2e-local.mjs`).
 */
const DIR = join(process.cwd(), '.claude', 'capturas-tee-sugerido')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4')
const torneos: string[] = []
test.afterAll(async () => { await limpiarTorneos(torneos) })

const TEMAS = ['claro', 'oscuro'] as const

async function telefono(browser: Browser, baseURL: string | undefined, tema: typeof TEMAS[number]): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

// Los índices del mockup: Team Jr. los impares, Team Sr. los pares.
const INDICES = [14.0, 9.3, 16.7, 16.2, 6.8, 26.6, 19.7, 25.0, 20.2, 22.7, 8.6, 9.7]
const jugadores: Jugador[] = INDICES.map((indice, i) => ({ nombre: `Jugador ${i + 1}`, indice, lado: (i % 2) as 0 | 1 }))

test('pantalla 6: tees sugeridos por equipo, fotos 390 px y «Confirmar los N sugeridos»', async ({ browser, baseURL }) => {
  test.setTimeout(240_000)
  mkdirSync(DIR, { recursive: true })
  const org = await getTestUserId()
  const admin = adminClient()
  const s = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-tee-sugerido', nombre: 'LB Ryder Cup 2026', formato: 'match_play',
    lados: ['Team Jr.', 'Team Sr.'], grupos: [{ nombre: 'Match 1', jugadores }],
  })
  const tid = s.tournamentId
  // La inscripción ya cerró y no hay matches: el organizador revisa tees antes de armarlos.
  await sinError('sin matches', admin.from('tournament_groups').delete().eq('tournament_id', tid).select('id'))
  await sinError('cupo', admin.from('tournaments').update({ max_players: 12, tees: null }).eq('id', tid).select('id'))
  const tee = async (nombre: string) => (await sinError(`tee ${nombre}`, admin.from('course_tees').select('id, nombre').eq('course_id', DEFAULT_COURSE_ID).ilike('nombre', nombre).eq('genero', 'M').limit(1).single()) as { id: string; nombre: string })
  const [azul, blanco, negras] = [await tee('azul'), await tee('blanco'), await tee('negras')]
  const cats = await sinError('categorías', admin.from('categories').select('id, name').eq('tournament_id', tid)) as Array<{ id: string; name: string }>
  const jr = cats.find((c) => c.name === 'Team Jr.')!
  const sr = cats.find((c) => c.name === 'Team Sr.')!
  // Cada equipo sugiere su tee (Jr. el azul, Sr. el blanco); el torneo no tiene tee propio.
  await sinError('tee de Jr.', admin.from('categories').update({ default_tee_color: azul.nombre }).eq('id', jr.id).select('id'))
  await sinError('tee de Sr.', admin.from('categories').update({ default_tee_color: blanco.nombre }).eq('id', sr.id).select('id'))
  const player = (n: number) => admin.from('players').select('id').eq('tournament_id', tid).eq('player_name', `Jugador ${n}`).single()
  const id = async (n: number) => ((await sinError(`Jugador ${n}`, player(n))) as { id: string }).id
  // Elegidos por el organizador: Jugador 5 negras y Jugador 12 blanco. Jugador 9, sin equipo: ningún tee le calza.
  await sinError('J5 negras', admin.from('players').update({ tee_id: negras.id }).eq('id', await id(5)).select('id'))
  await sinError('J12 blanco', admin.from('players').update({ tee_id: blanco.id }).eq('id', await id(12)).select('id'))
  await sinError('J9 sin equipo', admin.from('players').update({ category_id: null }).eq('id', await id(9)).select('id'))
  await sinError('sin tees propios', admin.from('players').update({ tee_id: null }).eq('tournament_id', tid).not('player_name', 'in', '("Jugador 5","Jugador 12")').select('id'))

  copyFileSync(join(MOCKUP, 'v4-06.png'), join(DIR, '06-mockup.png'))
  const url = `/organizador/${s.slug}/jugadores?paso=inscritos`
  for (const tema of TEMAS) {
    const p = await telefono(browser, baseURL, tema)
    await p.goto(url)
    await expect(p.getByRole('button', { name: 'Confirmar los 9 sugeridos' })).toBeVisible({ timeout: 30_000 })
    await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await p.getByRole('rowheader', { name: 'Team Jr.' }).scrollIntoViewIfNeeded()
    await p.waitForTimeout(600)
    await p.screenshot({ path: join(DIR, `06-${tema}.png`) })
    await p.screenshot({ path: join(DIR, `06-${tema}-entera.png`), fullPage: true })
    await p.context().close()
  }

  // El panel dice lo mismo: «9 tees sugeridos por confirmar» y «Falta el tee de Jugador 9».
  const p = await telefono(browser, baseURL, 'claro')
  await p.goto(`/organizador/${s.slug}/jugadores`)
  await expect(p.getByTestId('panel-para-jugar')).toContainText('Falta el tee de Jugador 9', { timeout: 30_000 })
  await p.screenshot({ path: join(DIR, 'panel-claro.png') })

  // Tocar la fila «Tees y HCP» lleva a la tabla de inscritos, no al tope de la pestaña.
  await p.getByTestId('panel-para-jugar').getByRole('button', { name: /Tees y HCP/ }).click()
  await expect(p.getByRole('button', { name: 'Confirmar los 9 sugeridos' })).toBeVisible({ timeout: 30_000 })
  await expect.poll(async () => p.locator('#tabla-de-inscritos').evaluate((el) => Math.round(el.getBoundingClientRect().top)), { timeout: 5_000 })
    .toBeLessThan(200) // sin llevar a la tabla queda bajo el encabezado y el armado (~800 px)
  await p.waitForTimeout(400)
  await p.screenshot({ path: join(DIR, '06-desde-el-panel-claro.png') })

  // Confirmar en un toque: se guardan los 9 con el tee que se sugería y el botón desaparece.
  await p.goto(url)
  await p.getByRole('button', { name: 'Confirmar los 9 sugeridos' }).click()
  await expect(p.getByRole('button', { name: /^Confirma/ })).toHaveCount(0, { timeout: 30_000 }) // ni «Confirmar…» ni «Confirmando…»
  const guardados = await sinError('tees guardados', admin.from('players').select('player_name, tee_id').eq('tournament_id', tid)) as Array<{ player_name: string; tee_id: string | null }>
  const esperado = (n: number) => n === 9 ? null : n === 5 ? negras.id : n === 12 || n % 2 === 0 ? blanco.id : azul.id
  for (const g of guardados) expect(g.tee_id, g.player_name).toBe(esperado(Number(g.player_name.replace('Jugador ', ''))))
  await p.waitForTimeout(400)
  await p.screenshot({ path: join(DIR, '06-confirmados-claro.png') })
  await p.context().close()
})

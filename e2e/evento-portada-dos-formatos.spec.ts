import { test, expect, type Browser, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo, type Sembrado,
  type TarjetaDelGrupo,
} from './helpers/torneo-por-grupos'

/**
 * La portada del evento (`/evento/[slug]`): el único link que el comité manda por WhatsApp el día del LB Open
 * (jue 10-dic-2026) con los dos torneos, Ryder Junior vs Senior (copa match play, 1-9) y Padre-Hijo (scramble de
 * parejas, 10-18). Hasta hoy solo la recorría la simulación del LB Open, que no corre en el CI. Lo que se protege, con
 * el mismo link para todos:
 *  1. Antes de iniciar, el espectador sin cuenta ve los dos torneos con su ficha (inscripción), sin «Anotar», sin
 *     «Panel» y sin «¿Anotas? Ingresa» (todavía no hay tarjetas). El organizador ve «Panel de <torneo>» de cada uno.
 *  2. En juego, quien anota una tarjeta en CADA torneo ve la portada con un «Anotar <grupo>» en la sección de su
 *     torneo, cada uno a la tarjeta correcta (no a la del otro torneo), y la tarjeta del torneo lleva al en vivo.
 *  3. Quien anota una sola tarjeta cae directo en ella al abrir el link (cero toques); con `?portada=1` ve la portada.
 *  4. El espectador sin cuenta, con los torneos en juego: «Ver en vivo» de los dos y «¿Anotas? Ingresa» (login que vuelve
 *     a la portada), nunca «Anotar» ni «Panel».
 *  5. Copa cerrada con una tarjeta que quedó «en curso»: no secuestra el link; la portada muestra la copa como resultado
 *     (sin «Anotar Match 1») y el Padre-Hijo sigue en vivo. El estado se fuerza a propósito (status `closed` directo):
 *     el cierre normal (`closeTournament`) finaliza las tarjetas antes, pero una tarjeta reabierta o un cierre a medias
 *     lo producen, y es el caso que `tarjetasAnotablesDelEvento` filtra.
 * El anotador es el usuario de prueba (organizador de los dos). Todo se borra en afterAll (el evento cae en cascada).
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

const NOMBRE_EVENTO = 'E2E LB Open portada'
const RYDER = 'E2E Ryder portada'
const PH = 'E2E Padre-Hijo portada'

const portada = (page: Page) => page.getByRole('navigation', { name: 'Torneos del evento' })
const seccion = (page: Page, nombre: string) => portada(page).getByRole('region', { name: nombre })

/**
 * Elige qué tarjetas anota el usuario de prueba: las demás quedan sin anotador, en la tarjeta (modo admin apagado, lo
 * que lee `anotaLaRonda`) y en su grupo (`anotador_user_id`), para que el estado sea coherente si la regla mirara ahí.
 */
async function anotaSolo(todas: TarjetaDelGrupo[], codigos: string[]) {
  const admin = adminClient()
  for (const t of todas) {
    const anota = codigos.includes(t.codigo)
    await sinError(`anotador de ${t.grupo}`, admin.from('rondas_libres')
      .update({ admin_mode: anota, admin_user_id: anota ? testUserId : null }).eq('id', t.rondaId).select('id'))
    const grupos = await sinError(`anotador del grupo ${t.grupo}`, admin.from('tournament_groups')
      .update({ anotador_user_id: anota ? testUserId : null }).eq('ronda_libre_id', t.rondaId).select('id')) as unknown[]
    expect(grupos, `la tarjeta de ${t.grupo} cuelga de un grupo`).toHaveLength(1)
  }
}

async function comoAnonimo<T>(browser: Browser, baseURL: string | undefined, fn: (page: Page) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport: { width: 390, height: 844 } })
  try {
    const anon = await ctx.newPage()
    const errores = erroresDePagina(anon)
    const r = await fn(anon)
    expect(errores, 'sin errores de JavaScript en la portada del espectador').toEqual([])
    return r
  } finally {
    await ctx.close()
  }
}

test('LB Open: el link del evento lleva a cada uno a lo suyo — ficha, anotar en los dos torneos, directo a la tarjeta, espectador y copa cerrada', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000)
  const errores = erroresDePagina(page)
  await page.setViewportSize({ width: 390, height: 844 })

  const ryder: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-portada', nombre: RYDER,
    formato: 'match_play', lados: ['Junior', 'Senior'],
    grupos: [
      { nombre: 'Match 1', jugadores: [{ nombre: 'E2E Juan Pérez', indice: 12, lado: 0 }, { nombre: 'E2E Luis Soto', indice: 8, lado: 1 }] },
      { nombre: 'Match 2', jugadores: [{ nombre: 'E2E Diego Rojas', indice: 15, lado: 0 }, { nombre: 'E2E Raúl Vera', indice: 6, lado: 1 }] },
    ],
  })
  const ph: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-portada', nombre: PH,
    formato: 'scramble', hoyoInicio: 10,
    grupos: [
      { nombre: 'Pareja 1', jugadores: [{ nombre: 'E2E Tomás Lira', indice: 20 }, { nombre: 'E2E Andrés Lira', indice: 10 }] },
      { nombre: 'Pareja 2', jugadores: [{ nombre: 'E2E Benja Mora', indice: 24 }, { nombre: 'E2E Felipe Mora', indice: 14 }] },
    ],
  })
  // Anotador en todos los grupos (todo o nada, `motivoAnotadores`): el organizador. Después se elige cuáles anota.
  for (const s of [ryder, ph]) {
    const grupos = await sinError('anotador', adminClient().from('tournament_groups').update({ anotador_user_id: testUserId })
      .eq('tournament_id', s.tournamentId).select('id')) as unknown[]
    expect(grupos).toHaveLength(2)
  }
  const slugEvento = `e2e-evento-${sufijo()}`
  await sinError('insert torneos_dos_formatos', adminClient().from('torneos_dos_formatos').insert({
    slug: slugEvento, nombre: NOMBRE_EVENTO, organizer_id: testUserId,
    torneo_primero: ryder.tournamentId, torneo_segundo: ph.tournamentId,
  }).select('id'))
  const linkDelEvento = `/evento/${slugEvento}`

  // ── 1. Antes de iniciar: el espectador ve las dos fichas; el organizador, además, los paneles ─────────────────
  await comoAnonimo(browser, baseURL, async (anon) => {
    const res = await anon.goto(linkDelEvento, { waitUntil: 'domcontentloaded' })
    expect(res?.status(), 'la portada del evento abre sin sesión').toBe(200)
    await expect(anon.getByRole('heading', { level: 1, name: NOMBRE_EVENTO })).toBeVisible({ timeout: 30_000 })
    const fichas = portada(anon).getByTestId('portada-boton')
    await expect(fichas).toHaveCount(2)
    await expect(fichas.nth(0)).toHaveAttribute('href', `/torneo/${ryder.slug}`)
    await expect(fichas.nth(1)).toHaveAttribute('href', `/torneo/${ph.slug}`)
    await expect(anon.getByTestId('portada-anotar')).toHaveCount(0)
    await expect(anon.getByTestId('portada-panel')).toHaveCount(0)
    await expect(anon.getByTestId('portada-entrar-para-anotar'), 'sin tarjetas todavía, «¿Anotas? Ingresa» no lleva a nada').toHaveCount(0)
  })

  await page.goto(`${linkDelEvento}?portada=1`, { waitUntil: 'domcontentloaded' })
  const paneles = page.getByTestId('portada-panel')
  await expect(paneles).toHaveCount(2, { timeout: 30_000 })
  await expect(paneles.nth(0)).toHaveText(`Panel de ${RYDER}`)
  await expect(paneles.nth(0)).toHaveAttribute('href', `/organizador/${ryder.slug}/jugadores`)
  await expect(paneles.nth(1)).toHaveText(`Panel de ${PH}`)
  await expect(paneles.nth(1)).toHaveAttribute('href', `/organizador/${ph.slug}/jugadores`)
  await expect(page.getByTestId('portada-anotar')).toHaveCount(0)

  // ── Inicio de los dos torneos desde el panel, como el comité ───────────────────────────────────────────────
  await iniciarDesdeElPanel(page, ryder, 4)
  await iniciarDesdeElPanel(page, ph, 4)
  const tarjetasRyder = await tarjetasDelTorneo(ryder.tournamentId)
  const tarjetasPh = await tarjetasDelTorneo(ph.tournamentId)
  expect(tarjetasRyder.map(t => [t.grupo, t.formato_juego, t.hoyo_inicio, t.estado]))
    .toEqual([['Match 1', 'match_play', 1, 'en_curso'], ['Match 2', 'match_play', 1, 'en_curso']])
  expect(tarjetasPh.map(t => [t.grupo, t.formato_juego, t.hoyo_inicio, t.estado]))
    .toEqual([['Pareja 1', 'scramble', 10, 'en_curso'], ['Pareja 2', 'scramble', 10, 'en_curso']])
  const match1 = tarjetasRyder[0]
  const pareja1 = tarjetasPh[0]
  const todas = [...tarjetasRyder, ...tarjetasPh]

  // ── 2. Anota una tarjeta en cada torneo: la portada, con un «Anotar» por torneo y cada uno a la suya ─────────
  await anotaSolo(todas, [match1.codigo, pareja1.codigo])
  await page.goto(linkDelEvento, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1, name: NOMBRE_EVENTO }), 'con dos pantallas no se adivina: portada').toBeVisible({ timeout: 30_000 })
  expect(new URL(page.url()).pathname).toBe(linkDelEvento)
  await expect(page.getByTestId('portada-anotar')).toHaveCount(2)
  const anotarMatch = seccion(page, RYDER).getByTestId('portada-anotar')
  const anotarPareja = seccion(page, PH).getByTestId('portada-anotar')
  await expect(anotarMatch).toHaveText('Anotar Match 1')
  await expect(anotarMatch).toHaveAttribute('href', `/ronda-libre/${match1.codigo}/score-grupo`)
  await expect(anotarPareja).toHaveText('Anotar Pareja 1')
  await expect(anotarPareja).toHaveAttribute('href', `/ronda-libre/${pareja1.codigo}/score-grupo`)
  // La tarjeta de cada torneo en juego lleva a su en vivo.
  await expect(seccion(page, RYDER).getByTestId('portada-en-vivo')).toHaveAttribute('href', `/torneo/${ryder.slug}/en-vivo`)
  await expect(seccion(page, PH).getByTestId('portada-en-vivo')).toHaveAttribute('href', `/torneo/${ph.slug}/en-vivo`)
  // «Anotar» y el en vivo son botones de cancha: ≥ 44 px de alto a 390 px.
  for (const b of [anotarMatch, anotarPareja]) {
    const caja = await b.boundingBox()
    expect(caja?.height ?? 0, 'el botón «Anotar» mide al menos 44 px').toBeGreaterThanOrEqual(44)
  }
  await anotarPareja.click()
  await page.waitForURL(`**/ronda-libre/${pareja1.codigo}/score-grupo`, { timeout: 30_000 })

  // ── 3. Anota solo el Match 1: el link lo deja directo en su tarjeta; con ?portada=1 ve la portada ────────────
  await anotaSolo(todas, [match1.codigo])
  await page.goto(linkDelEvento, { waitUntil: 'domcontentloaded' })
  await page.waitForURL(`**/ronda-libre/${match1.codigo}/score-grupo`, { timeout: 30_000 })
  await page.goto(`${linkDelEvento}?portada=1`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('portada-anotar')).toHaveCount(1, { timeout: 30_000 })
  await expect(seccion(page, RYDER).getByTestId('portada-anotar')).toHaveText('Anotar Match 1')
  await expect(seccion(page, PH).getByTestId('portada-anotar')).toHaveCount(0)

  // ── 4. El espectador sin cuenta con los torneos en juego ─────────────────────────────────────────────────
  await comoAnonimo(browser, baseURL, async (anon) => {
    await anon.goto(linkDelEvento, { waitUntil: 'domcontentloaded' })
    await expect(anon.getByRole('heading', { level: 1, name: NOMBRE_EVENTO })).toBeVisible({ timeout: 30_000 })
    await expect(anon.getByTestId('portada-en-vivo')).toHaveCount(2)
    await expect(seccion(anon, RYDER).getByTestId('portada-en-vivo')).toHaveAttribute('href', `/torneo/${ryder.slug}/en-vivo`)
    await expect(seccion(anon, PH).getByTestId('portada-en-vivo')).toHaveAttribute('href', `/torneo/${ph.slug}/en-vivo`)
    await expect(anon.getByTestId('portada-anotar')).toHaveCount(0)
    await expect(anon.getByTestId('portada-panel')).toHaveCount(0)
    await expect(anon.getByTestId('portada-boton'), 'en juego ya no se ofrece la ficha de inscripción').toHaveCount(0)
    const entrar = anon.getByTestId('portada-entrar-para-anotar')
    await expect(entrar).toHaveText('¿Anotas? Ingresa')
    const href = await entrar.getAttribute('href')
    expect(href, '«¿Anotas? Ingresa» pasa por el login').toMatch(/^\/login\?/)
    expect(decodeURIComponent(href ?? ''), 'y vuelve a la portada del evento').toContain(linkDelEvento)
  })

  // ── 5. La copa se cierra con el Match 1 todavía «en curso»: el link no lo secuestra ────────────────────────
  await sinError('cerrar la copa', adminClient().from('tournaments').update({ status: 'closed' }).eq('id', ryder.tournamentId).select('id'))
  await page.goto(linkDelEvento, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1, name: NOMBRE_EVENTO }), 'una tarjeta de un torneo cerrado no lleva directo').toBeVisible({ timeout: 30_000 })
  expect(new URL(page.url()).pathname).toBe(linkDelEvento)
  const copa = seccion(page, RYDER)
  await expect(copa).toHaveAttribute('data-testid', 'portada-torneo-terminado')
  await expect(copa.getByTestId('portada-resultado')).toHaveAttribute('href', `/torneo/${ryder.slug}/en-vivo`)
  await expect(copa.getByTestId('portada-resultado')).toContainText('Ver resultado')
  await expect(page.getByTestId('portada-anotar'), 'con la copa cerrada no se ofrece anotar el Match 1').toHaveCount(0)
  await expect(seccion(page, PH)).toHaveAttribute('data-testid', 'portada-torneo-en-juego')

  expect(errores, 'sin errores de JavaScript en la portada ni en el scorer').toEqual([])
})

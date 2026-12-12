import { test, expect, devices, type BrowserContext, type Page, type Locator } from '@playwright/test'
import {
  adminClient,
  DEFAULT_COURSE_ID,
  createEphemeralUser,
  createEphemeralUserConCredenciales,
  DEFAULT_COURSE_NAME,
  deleteEphemeralUser,
  sinError,
} from './helpers/ronda-fixture'
import { esperarStreaming } from './helpers/streaming'

/**
 * Mi Golf (/dashboard) con las tres pestañas sobre datos sembrados (rediseño 9-dic-2026, PR4):
 *  - `?tab=resumen|rondas|torneos` abre esa pestaña.
 *  - El índice Golfers+ del hero es el de la línea de referencia del gráfico de diferenciales.
 *  - El total de la pestaña Rondas es exactamente el número de filas de la lista («Todas»).
 *  - El filtro «9 hoyos» cambia la lista (solo las de 9; «18 hoyos», solo las de 18).
 *  - La ronda en curso aparece arriba de Rondas con «Ir» a su scorer (quien la anota va a su scorer).
 *  - Torneos: el que juega (y el vencido sin iniciar, «Sin iniciar») en Juegas; el que organiza en Organizas, con
 *    su menú ⋮ que abre sin quedar bajo la barra inferior.
 *
 * Reemplaza a `dashboard-rondas-recientes.spec.ts` (protegía el cruce ronda libre ↔ historial de la lista vieja, que
 * ya no existe: cada fila de Rondas ES una fila del historial).
 *
 * Fixture realista: usuario efímero propio; los torneos los siembra el test (uno que juega de otro organizador, uno
 * vencido y uno que organiza). SOLO base de pruebas
 * (`node --env-file=.env.local scripts/test-db/e2e-local.mjs -- mi-golf-pestanas.spec.ts --project=mobile-chromium-auth`).
 * Todo se borra en afterAll.
 */

const PAR_LOS_LEONES = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]

let jugador = { id: '', email: '', password: '' }
let organizadorId = ''
const torneos: string[] = []
const SUFIJO = Date.now().toString(36)
const JUEGA = { nombre: `E2E Copa que juego ${SUFIJO}`, slug: `e2e-mg-juega-${SUFIJO}` }
const VENCIDO = { nombre: `E2E Copa vencida ${SUFIJO}`, slug: `e2e-mg-vencido-${SUFIJO}` }
const ORGANIZA = { nombre: `E2E Copa que organizo ${SUFIJO}`, slug: `e2e-mg-organiza-${SUFIJO}` }
let ctx: BrowserContext
let page: Page

/** Fecha de calendario de Santiago, `diasAtras` días antes de hoy. */
function fechaSantiago(diasAtras = 0): string {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const [y, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d - diasAtras)).toISOString().slice(0, 10)
}

function codigo(): string {
  const a = 'ACDEFGHJKMNPQRSTVWXYZ2345679'
  let c = ''
  for (let i = 0; i < 6; i++) c += a[Math.floor(Math.random() * a.length)]
  return c
}

/** Una ronda del historial que cuenta para el índice (diferencial + slope + rating). `sobrePar` reparte los golpes. */
async function crearHistorico(opts: { diasAtras: number; hoyos: 9 | 18; sobrePar: number; diferencial: number }) {
  const pares = PAR_LOS_LEONES.slice(0, opts.hoyos)
  const scores = pares.map((p, i) => p + (i < opts.sobrePar ? 1 : 0))
  await sinError('insert historical_rounds', adminClient().from('historical_rounds').insert({
    user_id: jugador.id,
    course_name: 'Los Leones',
    course_id: DEFAULT_COURSE_ID,
    played_at: fechaSantiago(opts.diasAtras),
    total_gross: scores.reduce((a, b) => a + b, 0),
    scores,
    holes_played: opts.hoyos,
    tee_color: 'blanco',
    privacy: 'private',
    formato_juego: 'stroke_play',
    modo_juego: 'gross',
    par_per_hole: Object.fromEntries(pares.map((p, i) => [String(i + 1), p])),
    diferencial: opts.diferencial,
    slope_rating: 130,
    course_rating: opts.hoyos === 18 ? 71.5 : 35.8,
    metadata: {},
  }).select('id'))
}

/** Ronda libre en curso creada por el jugador (la anota): la de la franja «en juego». */
async function crearRondaEnCurso(): Promise<string> {
  const sb = adminClient()
  const c = codigo()
  const r = await sinError('insert rondas_libres', sb.from('rondas_libres').insert({
    codigo: c, course_id: DEFAULT_COURSE_ID, course_name: 'Los Leones', tees: 'blanco', holes: 18, fecha: fechaSantiago(),
    hoyo_inicio: 1, formato_juego: 'stroke_play', modo_juego: 'gross', admin_mode: false, estado: 'en_curso', creador_id: jugador.id,
  }).select('id').single()) as { id: string }
  await sinError('insert ronda_libre_jugadores', sb.from('ronda_libre_jugadores').insert({
    ronda_id: r.id, user_id: jugador.id, nombre: 'E2E Mi Golf', handicap: null, tees: 'blanco', scores: {}, is_guest: false,
  }).select('id'))
  return c
}

/** Fecha de calendario de Santiago, `dias` días después de hoy. */
const fechaEn = (dias: number) => fechaSantiago(-dias)

/** Torneo `open` (inscripciones abiertas) en Los Leones, con su inscrito aprobado. */
async function crearTorneo(t: { nombre: string; slug: string }, organizer: string, fecha: string, inscrito: string) {
  const sb = adminClient()
  const r = await sinError('insert tournaments', sb.from('tournaments').insert({
    name: t.nombre, slug: t.slug, organizer_id: organizer, course_id: DEFAULT_COURSE_ID, course_name: DEFAULT_COURSE_NAME,
    date_start: fecha, format: 'stroke_play', hole_count: 18, tees: 'blanco', status: 'open',
  }).select('id').single()) as { id: string }
  torneos.push(r.id)
  await sinError('insert players', sb.from('players').insert({
    tournament_id: r.id, user_id: inscrito, handicap_at_registration: 13, status: 'approved',
  }).select('id'))
}

const tab = (nombre: string) => page.getByRole('tab', { name: nombre, exact: true })
const panel = (p: string): Locator => page.locator(`#mg-panel-${p}`)
const filas = () => panel('rondas').getByTestId('mg-ronda-fila')

async function abrir(ruta: string) {
  const res = await page.goto(ruta)
  expect(res?.status(), `${ruta} responde`).toBeLessThan(400)
  await esperarStreaming(page)
}

test.describe.configure({ mode: 'serial' })

test.describe('Mi Golf: pestañas Resumen · Rondas · Torneos sobre datos sembrados', () => {
  let codigoEnCurso = ''

  test.beforeAll(async ({ browser }, testInfo) => {
    jugador = await createEphemeralUserConCredenciales('e2e-mi-golf-pestanas')
    // 5 rondas de 18 y 3 de 9 en las últimas semanas, todas con diferencial (el gráfico pide 3 o más).
    const dieciocho = [[3, 12, 14.1], [10, 18, 19.6], [17, 9, 11.2], [24, 15, 16.8], [31, 20, 21.4]] as const
    const nueve = [[6, 4, 9.8], [13, 6, 12.3], [20, 3, 8.9]] as const
    for (const [diasAtras, sobrePar, diferencial] of dieciocho) await crearHistorico({ diasAtras, hoyos: 18, sobrePar, diferencial })
    for (const [diasAtras, sobrePar, diferencial] of nueve) await crearHistorico({ diasAtras, hoyos: 9, sobrePar, diferencial })
    // El índice Golfers+ del perfil (lo escribe el cálculo del servidor; aquí se fija para no depender de él).
    await sinError('update profiles', adminClient().from('profiles')
      .update({ indice_golfers: 13.4, indice_golfers_updated_at: new Date().toISOString() }).eq('id', jugador.id).select('id'))
    codigoEnCurso = await crearRondaEnCurso()
    organizadorId = await createEphemeralUser('e2e-mi-golf-organizador')
    await crearTorneo(JUEGA, organizadorId, fechaEn(3), jugador.id)
    await crearTorneo(VENCIDO, organizadorId, fechaSantiago(10), jugador.id)
    await crearTorneo(ORGANIZA, jugador.id, fechaEn(5), organizadorId)

    ctx = await browser.newContext({ ...devices['Pixel 5'], baseURL: testInfo.project.use.baseURL, storageState: { cookies: [], origins: [] } })
    page = await ctx.newPage()
    await page.goto('/login')
    await page.locator('input[type="email"]').first().fill(jugador.email)
    await page.locator('input[placeholder="Tu contraseña"]').first().fill(jugador.password)
    await page.locator('form button[type="submit"]').first().click()
    await page.waitForURL(/\/dashboard/, { timeout: 45_000 })
  })

  test.afterAll(async () => {
    await ctx?.close()
    if (!jugador.id) return
    await adminClient().from('rondas_libres').delete().eq('creador_id', jugador.id)
    const errs: string[] = []
    // tournaments arrastra players (ON DELETE CASCADE); con un torneo vivo, borrar al usuario fallaría por FK.
    if (torneos.length) {
      const { error } = await adminClient().from('tournaments').delete().in('id', torneos)
      if (error) errs.push(`tournaments: ${error.message}`)
    }
    if (organizadorId) errs.push(...(await deleteEphemeralUser(organizadorId)))
    errs.push(...(await deleteEphemeralUser(jugador.id)))
    if (errs.length > 0) throw new Error(`Limpieza incompleta: ${errs.join(' · ')}`)
  })

  test('?tab= abre cada pestaña (y sin parámetro, el Resumen)', async () => {
    for (const [ruta, nombre, id] of [
      ['/dashboard?tab=rondas', 'Rondas', 'rondas'],
      ['/dashboard?tab=torneos', 'Torneos', 'torneos'],
      ['/dashboard?tab=resumen', 'Resumen', 'resumen'],
      ['/dashboard', 'Resumen', 'resumen'],
    ] as const) {
      await abrir(ruta)
      await expect(tab(nombre), ruta).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 })
      await expect(panel(id), ruta).toBeVisible()
    }
    await abrir('/dashboard?tab=torneos')
    await expect(panel('torneos').getByRole('link', { name: 'Unirme' })).toBeVisible({ timeout: 15_000 })
    await expect(panel('torneos')).toContainText('Aún no tienes torneos terminados.')
  })

  test('Torneos: Juegas (con el vencido «Sin iniciar») y Organizas con su menú ⋮ sobre la barra inferior', async () => {
    await abrir('/dashboard?tab=torneos')
    const juegas = panel('torneos').getByRole('region', { name: 'Juegas' })
    const juega = juegas.getByRole('link', { name: new RegExp(JUEGA.nombre) })
    await expect(juega).toHaveAttribute('href', `/torneo/${JUEGA.slug}`, { timeout: 15_000 })
    await expect(juega).toContainText('En 3 días')
    const vencido = juegas.getByRole('link', { name: new RegExp(VENCIDO.nombre) })
    await expect(vencido).toHaveAttribute('href', `/torneo/${VENCIDO.slug}`)
    await expect(vencido).toContainText('Sin iniciar')
    // El vencido no es «terminado».
    await expect(panel('torneos')).toContainText('Aún no tienes torneos terminados.')
    // Orden de Juegas: lo por jugar antes que el vencido sin iniciar (los vencidos al final).
    const nombres = await juegas.getByRole('link').allTextContents()
    const posJuega = nombres.findIndex((n) => n.includes(JUEGA.nombre))
    const posVencido = nombres.findIndex((n) => n.includes(VENCIDO.nombre))
    expect(posJuega, nombres.join(' | ')).toBeGreaterThanOrEqual(0)
    expect(posVencido, nombres.join(' | ')).toBeGreaterThan(posJuega)
    // Evidencia visual para la revisión (opcional): Juegas en claro y en oscuro.
    if (process.env.E2E_CAPTURAS) {
      for (const tema of ['light', 'dark'] as const) {
        await page.evaluate((t) => localStorage.setItem('golfers-theme', t), tema)
        await abrir('/dashboard?tab=torneos')
        await expect(juegas.getByRole('link', { name: new RegExp(VENCIDO.nombre) })).toBeVisible({ timeout: 15_000 })
        await page.screenshot({ path: `${process.env.E2E_CAPTURAS}/juegas-vencido-al-final-${tema}.png` })
      }
      await page.evaluate(() => localStorage.setItem('golfers-theme', 'light'))
      await abrir('/dashboard?tab=torneos')
    }

    const organizas = panel('torneos').getByRole('region', { name: 'Organizas' })
    const organiza = organizas.getByRole('link', { name: new RegExp(ORGANIZA.nombre) })
    await expect(organiza).toHaveAttribute('href', `/torneo/${ORGANIZA.slug}`)
    await expect(organiza).toContainText('1 inscrito')
    await expect(juegas.getByRole('link', { name: new RegExp(ORGANIZA.nombre) })).toHaveCount(0)

    // El menú ⋮ abre con las acciones del organizador y no queda bajo la barra inferior ni su botón central. El caso
    // que importa: la fila justo sobre la barra (se lleva ahí con scroll o, si está más arriba, con un relleno sobre la pestaña).
    const boton = organizas.getByRole('button', { name: `Más opciones de ${ORGANIZA.nombre}` })
    await boton.evaluate((b) => {
      const barra = document.querySelector('[data-navbar="bottom"]')
      let tope = window.innerHeight
      if (barra) for (const e of [barra, ...Array.from(barra.querySelectorAll('*'))]) {
        const r = e.getBoundingClientRect()
        if (r.height > 0 && r.top < tope) tope = r.top
      }
      // En main y no en body: la barra inferior va en el flujo, y un relleno de body la subiría con el scroll.
      document.querySelector<HTMLElement>('body > main')!.style.paddingBottom = `${window.innerHeight}px`
      const falta = (tope - 8) - b.getBoundingClientRect().bottom
      if (falta > 0) {
        const relleno = document.createElement('div')
        relleno.style.height = `${falta}px`
        document.getElementById('mg-panel-torneos')!.prepend(relleno)
      }
      const destino = window.scrollY + b.getBoundingClientRect().bottom - (tope - 8)
      window.scrollTo({ top: destino, behavior: 'instant' })
      return { destino, scrollY: window.scrollY, finDelBoton: b.getBoundingClientRect().bottom, tope }
    }).then((r) => {
      // Si la fila ya estaba más arriba que eso sin poder subir más, el caso no se puede armar: que falle a la vista.
      expect(Math.abs(r.finDelBoton - (r.tope - 8)), JSON.stringify(r)).toBeLessThan(2)
    })
    await boton.click({ noWaitAfter: true })
    await expect(boton).toHaveAttribute('aria-expanded', 'true')
    const menu = page.getByTestId('menu-torneo')
    await expect(menu.getByRole('link', { name: 'Jugadores' })).toBeVisible()
    await expect(menu).toHaveAttribute('data-hacia', 'arriba')
    // Evidencia visual para la revisión (opcional): E2E_CAPTURAS=<carpeta>.
    if (process.env.E2E_CAPTURAS) await page.screenshot({ path: `${process.env.E2E_CAPTURAS}/menu-organizador-sesion-real.png` })
    const { finDelMenu, bordeDeLaBarra } = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="menu-torneo"]')!.getBoundingClientRect()
      const barra = document.querySelector('[data-navbar="bottom"]')
      let tope = window.innerHeight
      if (barra) for (const e of [barra, ...Array.from(barra.querySelectorAll('*'))]) {
        const r = e.getBoundingClientRect()
        if (r.height > 0 && r.top < tope) tope = r.top
      }
      return { finDelMenu: m.bottom, bordeDeLaBarra: tope }
    })
    expect(finDelMenu, 'el menú termina antes de la barra inferior').toBeLessThanOrEqual(bordeDeLaBarra)
    await page.keyboard.press('Escape')
    await expect(boton).toHaveAttribute('aria-expanded', 'false')
  })

  test('el índice del hero es la línea del gráfico', async () => {
    await abrir('/dashboard?tab=resumen')
    const hero = panel('resumen').getByRole('region', { name: 'Tus índices' })
    await expect(hero).toContainText('13.4', { timeout: 15_000 })
    const leyenda = panel('resumen').getByText(/^Índice Golfers\+ \d/)
    await expect(leyenda).toBeVisible({ timeout: 15_000 })
    const delHero = (await hero.innerText()).match(/\d+\.\d/)?.[0]
    const deLaLinea = (await leyenda.innerText()).match(/\d+\.\d/)?.[0]
    expect(delHero, 'el hero muestra un índice').toBeTruthy()
    expect(deLaLinea, 'la línea del gráfico es el índice del hero').toBe(delHero)
  })

  test('Rondas: total = filas; el filtro 9 hoyos (y 18) cambia la lista; la ronda en curso arriba con «Ir»', async () => {
    await abrir('/dashboard?tab=rondas')
    const total = panel('rondas').getByTestId('mg-rondas-total')
    await expect(total).toHaveText('8', { timeout: 15_000 })
    await expect(filas()).toHaveCount(8)

    const filtro = (n: string) => panel('rondas').getByRole('button', { name: n, exact: true })
    await filtro('9 hoyos').click()
    await expect(filtro('9 hoyos')).toHaveAttribute('aria-pressed', 'true')
    await expect(filas()).toHaveCount(3)
    // La línea bajo el club es solo la fecha (sin hoyos ni formato): «Domingo 6».
    for (const t of await filas().allInnerTexts()) expect(t).not.toContain('hoyos')
    await filtro('18 hoyos').click()
    await expect(filas()).toHaveCount(5)
    await filtro('Todas').click()
    await expect(filas()).toHaveCount(8)
    // El total no cambia con el filtro.
    await expect(total).toHaveText('8')

    // Récords: el mejor vs par de cada largo (+3 en 9 hoyos: 36 + 3 = 39; +9 en 18: 72 + 9 = 81).
    await expect(panel('rondas')).toContainText('Récord 18 hoyos')
    await expect(panel('rondas')).toContainText('Récord 9 hoyos')

    // Cada fila lleva a la tarjeta de su ronda; «Historial» (fila de los filtros) al historial.
    await expect(filas().first()).toHaveAttribute('href', /^\/perfil\/historial\/[0-9a-f-]+$/)
    await expect(panel('rondas').getByRole('link', { name: 'Historial', exact: true })).toHaveAttribute('href', '/perfil/historial')

    // La ronda en curso que anota: franja arriba de Rondas con «Ir» a su scorer.
    await expect(panel('rondas').getByRole('link', { name: 'Ir', exact: true })).toHaveAttribute('href', new RegExp(`^/ronda-libre/${codigoEnCurso}/score`))
  })
})

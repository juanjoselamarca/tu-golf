/**
 * Dashboard — /dashboard (Mi Golf)
 *
 * Verifica que el dashboard del usuario autenticado muestra datos reales:
 * 1. Pestañas Resumen · Rondas · Torneos visibles y conmutables (?tab= en la URL)
 * 2. Torneos: acciones Unirme / Organizar y datos reales
 * 3. Resumen: el hero «Tus índices» con número o el estado sin índice
 * 4. Resumen: la categoría con su nombre (o, sin índice, el estado sin índice)
 * 5. Secciones clave: rondas, torneos
 * 6. Sin errores JS ni 5xx
 *
 * Precondición: el test user ya tiene rondas históricas (garantizado por
 * perfil-stats.spec.ts o su propia fixture).
 */
import { test, expect, type Page } from '@playwright/test'
import { adminClient, getTestUserId } from './helpers/ronda-fixture'
import { NIVELES_ORDEN } from '../src/golf/stats/categoria'

/** Asegura que el test user tiene al menos 1 ronda histórica. */
async function ensureHistoricalRound(userId: string): Promise<string | null> {
  const sb = adminClient()
  const { data } = await sb
    .from('historical_rounds')
    .select('id')
    .eq('user_id', userId)
    .limit(1)
    .maybeSingle()

  if (data) return null

  const scores = [5, 4, 6, 5, 4, 5, 6, 3, 5, 5, 4, 6, 5, 3, 5, 6, 4, 5]
  const totalGross = scores.reduce((a, b) => a + b, 0)
  const parPerHole = { '1': 4, '2': 3, '3': 5, '4': 4, '5': 3, '6': 4, '7': 5, '8': 3, '9': 4, '10': 4, '11': 3, '12': 5, '13': 4, '14': 3, '15': 4, '16': 5, '17': 3, '18': 4 }

  const { data: round, error } = await sb.from('historical_rounds').insert({
    user_id: userId,
    course_name: 'Los Leones',
    course_id: 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26',
    played_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    total_gross: totalGross,
    scores,
    holes_played: 18,
    tee_color: 'blanco',
    privacy: 'private',
    slope_rating: 127,
    course_rating: 71.2,
    diferencial: Math.round(((totalGross - 71.2) * 113) / 127 * 10) / 10,
    formato_juego: 'stroke_play',
    modo_juego: 'gross',
    par_per_hole: parPerHole,
  }).select('id').single()

  if (error || !round) throw new Error(`ensureHistoricalRound falló: ${error?.message}`)
  await sb.rpc('calcular_indice_golfers', { p_user_id: userId })
  return round.id
}

/**
 * Navega a /dashboard y espera a que el contenido real renderice.
 * Detecta Vercel Security Checkpoint y marca fixme si aparece.
 */
async function gotoDashboardReady(page: Page, ruta = '/dashboard'): Promise<boolean> {
  await page.goto(ruta, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

  const bodyText = await page.locator('body').innerText()
  if (bodyText.includes('Failed to verify your browser') || bodyText.includes('Security Checkpoint')) {
    return false
  }

  // Esperar a que carguen las pestañas de Mi Golf.
  try {
    await page.getByRole('tab', { name: 'Resumen' }).waitFor({ state: 'visible', timeout: 20_000 })
  } catch {
    // Si el tab no carga en 20s, puede ser un problema real
  }

  // Esperar a que las skeletons (aria-busy) desaparezcan
  try {
    await page.locator('[aria-busy="true"]').waitFor({ state: 'hidden', timeout: 15_000 })
  } catch {
    // OK si no hay skeletons ya
  }

  return true
}

test.describe('Dashboard — /dashboard', () => {
  let testUserId: string
  let createdFixtureId: string | null = null

  test.beforeAll(async () => {
    if (!process.env.E2E_TEST_USER_EMAIL) return
    testUserId = await getTestUserId()
    createdFixtureId = await ensureHistoricalRound(testUserId)
  })

  test.beforeEach(async () => {
    if (!process.env.E2E_TEST_USER_EMAIL || !process.env.E2E_TEST_USER_PASSWORD) {
      test.skip(true, 'E2E_TEST_USER_EMAIL/PASSWORD no configurados')
    }
  })

  test.afterAll(async () => {
    if (createdFixtureId) {
      try {
        const sb = adminClient()
        await sb.from('historical_rounds').delete().eq('id', createdFixtureId)
        if (testUserId) await sb.rpc('calcular_indice_golfers', { p_user_id: testUserId })
      } catch { /* ignore */ }
    }
  })

  test('carga sin redirect a login y sin errores', async ({ page }) => {
    const pageErrors: string[] = []
    const serverErrors: string[] = []
    page.on('pageerror', err => pageErrors.push(err.message))
    page.on('response', res => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
    })

    const loaded = await gotoDashboardReady(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    expect(page.url()).not.toContain('/login')

    const appErrors = pageErrors.filter(
      e => !e.includes('Lock broken by another request') && !e.includes('ResizeObserver'),
    )
    expect(appErrors, 'errores JS en /dashboard').toEqual([])
    expect(serverErrors, '5xx en /dashboard').toEqual([])
  })

  test('Torneos: acciones Unirme y Organizar, y datos del dashboard', async ({ page }) => {
    const loaded = await gotoDashboardReady(page, '/dashboard?tab=torneos')
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    const torneos = page.locator('#mg-panel-torneos')
    await expect(torneos.getByRole('link', { name: 'Unirme' })).toHaveAttribute('href', '/torneo/unirme', { timeout: 20_000 })
    await expect(torneos.getByRole('link', { name: 'Organizar' })).toHaveAttribute('href', '/organizador/nuevo')

    // Debe mostrar contenido real: rondas, torneos, o CTA
    const bodyText = await page.locator('body').innerText()
    const hasContent = /ronda|torneo|Nueva ronda|score|hoyo|Los Leones|Organizar/i.test(bodyText)
    expect(hasContent, 'Dashboard debe mostrar rondas, torneos o acciones').toBe(true)
  })

  test('pestañas Resumen, Rondas y Torneos conmutables', async ({ page }) => {
    const loaded = await gotoDashboardReady(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    const tab = (nombre: string) => page.getByRole('tab', { name: nombre, exact: true })
    // Por id: dentro de Torneos hay otro tabpanel (sus propias pestañas).
    const panel = (p: string) => page.locator(`#mg-panel-${p}`)
    await expect(tab('Resumen')).toBeVisible({ timeout: 15_000 })
    await expect(tab('Rondas')).toBeVisible()
    await expect(tab('Torneos')).toBeVisible()
    // Sin ?tab= abre en Resumen.
    await expect(tab('Resumen')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('resumen').getByRole('region', { name: 'Tus índices' })).toBeVisible({ timeout: 15_000 })

    // dispatchEvent: un skeleton puede interceptar el click normal mientras carga.
    await tab('Rondas').dispatchEvent('click')
    await expect(tab('Rondas')).toHaveAttribute('aria-selected', 'true')
    // Con rondas, el total; sin rondas, la invitación a anotar la primera.
    await expect(panel('rondas').getByTestId('mg-rondas-total').or(panel('rondas').getByText('Aún no tienes rondas.'))).toBeVisible({ timeout: 10_000 })
    expect(page.url()).toContain('tab=rondas')

    await tab('Torneos').dispatchEvent('click')
    await expect(tab('Torneos')).toHaveAttribute('aria-selected', 'true')
    expect(page.url()).toContain('tab=torneos')
    await expect(panel('torneos').getByRole('link', { name: 'Organizar' })).toBeVisible({ timeout: 10_000 })

    // «Mi Golf» en la barra (href /dashboard, Navbar) vuelve al Resumen: Next tiene que haber visto el
    // ?tab=torneos (replaceState con estado null); si no, cree que ya está en /dashboard y la pestaña queda pegada.
    await page.locator('a[href="/dashboard"]').filter({ hasText: 'Mi Golf' }).first().click()
    await expect(tab('Resumen')).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 })
    await expect(page).not.toHaveURL(/tab=/)

    // Volver al Resumen con la pestaña quita el parámetro.
    await tab('Rondas').dispatchEvent('click')
    await expect(tab('Rondas')).toHaveAttribute('aria-selected', 'true')
    await tab('Resumen').dispatchEvent('click')
    await expect(tab('Resumen')).toHaveAttribute('aria-selected', 'true')
    expect(page.url()).not.toContain('tab=')
  })

  test('Resumen: el hero muestra tu índice con número o por qué aún no hay', async ({ page }) => {
    const loaded = await gotoDashboardReady(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    const hero = page.locator('#mg-panel-resumen').getByRole('region', { name: 'Tus índices' })
    await expect(hero).toBeVisible({ timeout: 15_000 })
    const texto = await hero.innerText()
    // Golfers+ siempre; FedeGolf solo con vínculo (decisión de Juanjo, 9-dic-2026).
    expect(texto).toContain('Golfers+')
    const conIndice = /\d+\.\d|Aún sin índice|No cargó/.test(texto)
    expect(conIndice, 'el hero debe mostrar el índice o el estado sin índice').toBe(true)
  })

  test('Resumen: muestra la categoría de juego (o el estado sin índice)', async ({ page }) => {
    const loaded = await gotoDashboardReady(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    const hero = page.locator('#mg-panel-resumen').getByRole('region', { name: 'Tus índices' })
    await expect(hero).toBeVisible({ timeout: 15_000 })
    const texto = await hero.innerText()
    // innerText puede venir en mayúsculas por CSS.
    const conCategoria = NIVELES_ORDEN.some((c) => texto.toUpperCase().includes(c.toUpperCase()))
    // Sin índice no hay categoría: el hero lo dice.
    const sinIndice = /Aún sin índice/i.test(texto)
    expect(conCategoria || sinIndice, 'el Resumen debe mostrar la categoría o el estado sin índice').toBe(true)
  })

  test('no muestra "Iniciar sesión" ni formulario de login', async ({ page }) => {
    const loaded = await gotoDashboardReady(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    const bodyText = await page.locator('body').innerText()
    const hasLoginCTA = /iniciar sesi[oó]n|^login$/im.test(bodyText)
    expect(hasLoginCTA, 'No debería verse CTA de login con sesión activa').toBe(false)
  })
})

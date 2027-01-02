/**
 * Scorer — /ronda-libre/nueva (crear una ronda, en una pantalla)
 *
 * Una sola pantalla: cancha → hoyos → juego → hándicap → jugadores → «Ir al hoyo N». Quién anota se deriva del
 * formato: los formatos de equipo (y match play / stableford) los anota uno por el grupo; solo stroke play con
 * compañía lo pregunta.
 *
 * Regresión R4794T (Cristián Ross, 07-nov-2026): elegir Scramble forzaba "llevo el score del grupo" sin avisar,
 * abría tres rivales en blanco y bloqueaba con "Scramble necesita al menos 4 jugadores"; volver a Stroke Play no lo
 * revertía. Hoy Scramble arma "Equipo 1" (tú + un compañero), se puede jugar contra el par, y Stroke Play vuelve a
 * preguntar quién anota.
 *
 * NO crea rondas reales (no presiona «Ir al hoyo»).
 */
import { test, expect, type Page } from '@playwright/test'

/**
 * Navega a /ronda-libre/nueva y espera contenido real.
 * Retorna false si Vercel BotID bloquea el headless browser.
 */
async function gotoNueva(page: Page): Promise<boolean> {
  await page.goto('/ronda-libre/nueva', { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})
  const bodyText = await page.locator('body').innerText()
  if (bodyText.includes('Failed to verify your browser') || bodyText.includes('Security Checkpoint')) {
    return false
  }
  return true
}

const cta = (page: Page) => page.locator('#nueva-ronda-cta')

/** La cancha: si la última ronda no la trajo, se busca Los Leones y se elige el primer resultado. */
async function conCancha(page: Page): Promise<void> {
  await expect(cta(page)).toBeVisible({ timeout: 30_000 })
  const club = page.getByTestId('nueva-ronda-club')
  if (await club.isVisible().catch(() => false)) return
  await page.getByLabel('Buscar cancha').fill('Leones')
  // Los resultados se agrupan por club (encabezado de 60 px). Tocarlo elige la cancha si el club tiene una sola; si
  // tiene varias, las despliega (tarjetas de 56 px).
  const resultado = page.locator('div[style*="min-height: 60px"]', { hasText: /leones/i }).first()
  await expect(resultado).toBeVisible({ timeout: 15_000 })
  await resultado.click()
  await expect(club).toBeVisible({ timeout: 3_000 }).catch(async () => {
    await page.locator('div[style*="min-height: 56px"]', { hasText: /leones/i }).first().click()
    await expect(club).toBeVisible()
  })
}

async function elegirJuego(page: Page, nombre: RegExp): Promise<void> {
  await page.getByRole('group', { name: 'Juego' }).getByRole('button', { name: nombre }).first().click()
}

test.describe('Scorer — /ronda-libre/nueva', () => {
  test.beforeEach(async () => {
    if (!process.env.E2E_TEST_USER_EMAIL || !process.env.E2E_TEST_USER_PASSWORD) {
      test.skip(true, 'E2E_TEST_USER_EMAIL/PASSWORD no configurados')
    }
  })

  test('carga sin errores, en una pantalla y sin preguntar quién anota a quien juega solo', async ({ page }) => {
    const pageErrors: string[] = []
    const serverErrors: string[] = []
    page.on('pageerror', err => pageErrors.push(err.message))
    page.on('response', res => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
    })

    const loaded = await gotoNueva(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    expect(page.url()).not.toContain('/login')
    await conCancha(page)
    const bodyText = await page.locator('body').innerText()
    for (const seccion of ['HOYOS', 'JUEGO', 'HÁNDICAP', 'JUGADORES']) {
      expect(bodyText.toUpperCase(), `la pantalla muestra ${seccion}`).toContain(seccion)
    }
    expect(bodyText, 'sin pasos: no hay «Siguiente»').not.toMatch(/siguiente/i)
    expect(bodyText, 'solo no se pregunta quién anota').not.toMatch(/quién anota/i)
    await expect(cta(page)).toHaveText(/^Ir al hoyo \d+$/)

    const appErrors = pageErrors.filter(
      e => !e.includes('Lock broken by another request') && !e.includes('ResizeObserver'),
    )
    expect(appErrors, 'errores JS en /ronda-libre/nueva').toEqual([])
    expect(serverErrors, '5xx en /ronda-libre/nueva').toEqual([])
  })

  test('Scramble: Equipo 1 con un compañero, se puede jugar contra el par y el botón se habilita (R4794T)', async ({ page }) => {
    const loaded = await gotoNueva(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    await conCancha(page)
    await elegirJuego(page, /^scramble\b/i)

    const pantalla = await page.locator('body').innerText()
    expect(pantalla).toMatch(/contra el par/i)
    expect(pantalla, 'el mensaje que frenó a Cristián ya no existe').not.toMatch(/al menos 4 jugadores/i)
    expect(pantalla).not.toMatch(/quién anota/i)

    // Un solo compañero en blanco: el botón espera a que tenga nombre.
    await expect(page.getByLabel(/nombre del jugador \d/i)).toHaveCount(1)
    await expect(cta(page)).toBeDisabled()
    await page.getByLabel('Nombre del jugador 2').fill('Compañero E2E')
    await expect(cta(page)).toBeEnabled()
    await expect(page.getByText(/^Equipo 1 · .*Compañero E2E/)).toBeVisible()
  })

  test('Scramble → Stroke Play vuelve a preguntar quién anota y conserva al compañero', async ({ page }) => {
    const loaded = await gotoNueva(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    await conCancha(page)
    await elegirJuego(page, /^scramble\b/i)
    await page.getByLabel('Nombre del jugador 2').fill('Compañero E2E')
    await elegirJuego(page, /^stroke play\b/i)

    await expect(page.getByText('¿Quién anota?')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Yo, por todos/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('Nombre del jugador 2')).toHaveValue('Compañero E2E')
    await expect(page.getByRole('button', { name: 'Cambiar los equipos' }), 'Stroke Play no arma equipos').toHaveCount(0)
    await expect(cta(page)).toBeEnabled()

    await page.getByRole('button', { name: /^Cada uno/ }).click()
    await expect(page.getByText(/unirse compartiendo el enlace/i)).toBeVisible()
    await expect(cta(page)).toBeEnabled()
  })

  test('Scramble: «+ Agregar equipo rival» abre un segundo equipo con dos jugadores', async ({ page }) => {
    const loaded = await gotoNueva(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    await conCancha(page)
    await elegirJuego(page, /^scramble\b/i)
    await page.getByRole('button', { name: 'Cambiar los equipos' }).click()
    await page.getByRole('button', { name: /agregar equipo rival/i }).click()
    await expect(page.getByLabel('Nombre del equipo 2')).toBeVisible()
    await page.getByRole('dialog', { name: 'Equipos' }).getByRole('button', { name: 'Listo' }).click()

    await expect(page.getByLabel(/nombre del jugador \d/i)).toHaveCount(3)
    expect(await page.locator('body').innerText()).not.toMatch(/contra el par/i)
  })

  test('muestra rondas recientes como atajo (si las hay)', async ({ page }) => {
    const loaded = await gotoNueva(page)
    test.fixme(!loaded, 'Vercel Security Checkpoint bloqueó el headless browser')

    await expect(cta(page)).toBeVisible({ timeout: 30_000 })
    const club = page.getByTestId('nueva-ronda-club')
    if (await club.isVisible().catch(() => false)) await page.getByRole('button', { name: /^Cambiar la cancha/ }).click()
    const bodyText = await page.locator('body').innerText()
    // Si el usuario tiene rondas previas, el atajo vive junto al buscador de la cancha.
    if (/últimas rondas/i.test(bodyText)) {
      await expect(page.getByText(/dónde juegas/i)).toBeVisible()
      // La fila entera repite la ronda (sin la palabra «Repetir»): al tocarla queda puesta la cancha.
      await page.locator('#nueva-ronda-cancha').getByRole('button', { name: /· \d+H/ }).first().click()
      await expect(club).toBeVisible()
    }
  })
})

import { test, expect } from '@playwright/test'
import { esperarEditorDeBorrador } from './helpers/organizador-editor'
import { capturar } from './helpers/crear-torneo-toques'

/**
 * E2E — Organizar Campeonato: happy path "Empezar desde cero".
 *
 * Cubre el flow primario del editor:
 *   /organizador/nuevo  →  el editor abre al tiro, sobre un borrador nuevo o el que quedó en blanco
 *   →  espera a que el editor (TournamentDraftEditor) renderice
 *   verifica que las secciones canónicas aparecen
 *   verifica que "Crear torneo →" arranca disabled (validación incompleta)
 *
 * Requiere E2E_TEST_USER_EMAIL/PASSWORD configuradas — la ruta es protegida.
 * Sin credenciales el test se skipea (mismo patrón que authenticated-flow.spec.ts).
 */

test.beforeEach(async () => {
  if (!process.env.E2E_TEST_USER_EMAIL || !process.env.E2E_TEST_USER_PASSWORD) {
    test.skip(
      true,
      'E2E_TEST_USER_EMAIL/PASSWORD no configuradas — correr con scripts/test-db/e2e-local.mjs',
    )
  }
})

test.describe('Organizar Campeonato — flow happy path', () => {
  test('crear torneo desde cero muestra el editor con todas las secciones', async ({ page }) => {
    const pageErrors: string[] = []
    const serverErrors: string[] = []
    page.on('pageerror', (err) => pageErrors.push(err.message))
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
    })

    await page.goto('/organizador/nuevo', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    // Sanity: no redirect a /login (sesión válida)
    expect(page.url(), 'No debería redirigir a /login con sesión válida').not.toContain('/login')

    // El editor abre al tiro (su primera sección, "Qué torneo"), sin preguntar por dónde empezar
    await esperarEditorDeBorrador(page)

    // Verificar que las otras secciones canónicas aparecen
    // (h2 dentro de cada Section component)
    await expect(page.getByRole('heading', { name: /Cómo juegan/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Categorías/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Rondas/i })).toBeVisible()

    // Botón "Crear torneo →" arranca disabled (faltan campos requeridos)
    const createBtn = page.getByRole('button', { name: /Crear torneo/i })
    await expect(createBtn).toBeVisible()
    await expect(createBtn).toBeDisabled()

    // El modo se elige: ninguno viene marcado y el pie lo pide hasta que se toca uno
    const gross = page.getByRole('button', { name: 'Gross', exact: true })
    await expect(gross).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('button', { name: /^Neto/ })).toHaveAttribute('aria-pressed', 'false')
    // El pie dice lo que falta en una línea («Falta: nombre, fecha, cancha y Gross o Neto», #1157)
    const falta = page.getByRole('button', { name: /^Falta:/ })
    await expect(falta).toContainText('Gross o Neto')
    await page.getByRole('heading', { name: /Cómo juegan/i }).evaluate((h) => window.scrollBy(0, h.getBoundingClientRect().top - 90))
    await capturar(page, 'modo-sin-elegir')
    await gross.click()
    await expect(gross).toHaveAttribute('aria-pressed', 'true')
    await expect(falta).toBeVisible()
    await expect(falta).not.toContainText('Gross o Neto')

    // Sin errores fatales en la sesión
    expect(pageErrors, 'pageerrors durante el flow').toEqual([])
    expect(serverErrors, '5xx durante el flow').toEqual([])
  })
})

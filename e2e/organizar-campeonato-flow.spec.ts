import { test, expect } from '@playwright/test'
import { esperarEditorDeBorrador, irAlPaso } from './helpers/organizador-editor'
import { capturar } from './helpers/crear-torneo-toques'

/**
 * E2E — Organizar Campeonato: happy path "Empezar desde cero".
 *
 * Cubre el flow primario del editor:
 *   /organizador/nuevo  →  el editor abre al tiro, sobre un borrador nuevo o el que quedó en blanco
 *   →  espera a que el editor (TournamentDraftEditor) renderice
 *   verifica que las secciones canónicas aparecen
 *   recorre los tres pasos y verifica que «Crear torneo» arranca disabled (validación incompleta)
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

    // El editor abre al tiro en el paso 1 («Lo básico»), sin preguntar por dónde empezar
    await esperarEditorDeBorrador(page)
    await expect(page.getByTestId('paso-basico')).toHaveAttribute('aria-current', 'step')
    for (const paso of ['Paso 1: Lo básico', 'Paso 2: Cancha', 'Paso 3: Cómo se juega']) {
      await expect(page.getByRole('button', { name: paso })).toBeVisible()
    }
    // En el paso 1 el pie dice lo que falta de ESTE paso y avanza con «Siguiente»
    const falta = page.getByRole('button', { name: /^Falta/ })
    await expect(falta).toContainText('nombre')
    await expect(page.getByRole('button', { name: 'Siguiente', exact: true })).toBeVisible()

    // Paso 3: formato, Gross/Neto y «Más opciones» (categorías, tees, inscripción, premios…)
    await irAlPaso(page, 'como')
    await expect(page.getByRole('radiogroup', { name: 'Formato' })).toBeVisible()
    await expect(page.getByText('Más opciones', { exact: true })).toBeVisible()

    // En el último paso el botón es «Crear torneo» y arranca disabled (faltan campos requeridos)
    const createBtn = page.getByRole('button', { name: /Crear torneo/i })
    await expect(createBtn).toBeVisible()
    await expect(createBtn).toBeDisabled()

    // El modo se elige: ninguno viene marcado y el pie lo pide hasta que se toca uno
    const gross = page.getByRole('button', { name: 'Gross', exact: true })
    await expect(gross).toHaveAttribute('aria-pressed', 'false')
    await expect(page.getByRole('button', { name: /^Neto/ })).toHaveAttribute('aria-pressed', 'false')
    await expect(falta).toContainText('Gross o Neto')
    await capturar(page, 'modo-sin-elegir')
    await gross.click()
    await expect(gross).toHaveAttribute('aria-pressed', 'true')
    // Completo este paso, el pie nombra lo que falta en otro y lleva a él
    await expect(falta).toContainText('Falta en Lo básico:')
    await expect(falta).not.toContainText('Gross o Neto')

    // Sin errores fatales en la sesión
    expect(pageErrors, 'pageerrors durante el flow').toEqual([])
    expect(serverErrors, '5xx durante el flow').toEqual([])
  })
})

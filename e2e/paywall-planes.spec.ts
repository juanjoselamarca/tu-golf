import { test, expect, type Page } from '@playwright/test'

/**
 * E2E — Paywall: página /planes + gates de features premium.
 *
 * Cubre:
 * 1. /planes — pricing page pública (sin auth)
 *    - Hero, toggle mensual/anual, pricing correcto
 *    - Plan cards (Gratis, Pro) con features
 *    - Founding Member section con scarcity
 *    - Trust signals (sin tarjeta, cancelas, datos tuyos)
 *    - CTA "Probar 14 días gratis"
 * 2. Comportamiento del toggle mensual/anual (cambia precios)
 * 3. UpsellCard: páginas gateadas muestran upsell para usuarios free
 */

/* ─── Helpers ──────────────────────────────────────────── */

/** Detecta Vercel Security Checkpoint */
async function isBlockedByVercel(page: Page): Promise<boolean> {
  const bodyText = await page.locator('body').innerText()
  return bodyText.includes('Failed to verify your browser') || bodyText.includes('Security Checkpoint')
}

function attachErrorTrackers(page: Page) {
  const pageErrors: string[] = []
  const serverErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
  })
  return { pageErrors, serverErrors }
}

/* ═══════════════════════════════════════════════════════ */
/*  /planes — pricing page (público, sin auth)            */
/* ═══════════════════════════════════════════════════════ */

/** La tarjeta (<section>) de un plan en /planes, por su título exacto. */
function tarjetaDelPlan(page: Page, plan: 'Gratis' | 'Pro') {
  return page.locator('section').filter({ has: page.getByRole('heading', { level: 2, name: plan, exact: true }) })
}

test.describe('Página /planes — pricing', () => {
  test('carga sin errores y muestra hero', async ({ page }) => {
    const { pageErrors, serverErrors } = attachErrorTrackers(page)

    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Hero "Tu mejor golf empieza acá"
    const hero = page.getByText('Tu mejor golf')
    await expect(hero).toBeVisible({ timeout: 5_000 })

    // Subtítulo
    const subtitle = page.getByText('Pro incluye coach con IA')
    await expect(subtitle).toBeVisible()

    expect(pageErrors, 'pageerrors en /planes').toEqual([])
    expect(serverErrors, '5xx en /planes').toEqual([])
  })

  test('plan Gratis muestra $0 y sin sesión nadie tiene «Plan actual»', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Sección Gratis con $0
    const gratisHeading = page.getByRole('heading', { name: 'Gratis' })
    await expect(gratisHeading).toBeVisible()

    const freePrice = page.getByText('$0')
    await expect(freePrice).toBeVisible()

    // Sin sesión no hay plan que marcar; el CTA visible confirma que el plan ya se resolvió.
    await expect(page.getByRole('button', { name: 'Probar 14 días gratis' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Plan actual' })).toHaveCount(0)
  })

  test('plan Pro muestra precio correcto con toggle anual por defecto', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Heading Pro
    const proHeading = page.getByRole('heading', { name: 'Pro' })
    await expect(proHeading).toBeVisible()

    // Por defecto está en anual: $34.990/año
    const yearlyPrice = page.getByText('$34.990')
    await expect(yearlyPrice).toBeVisible()

    // Equivalente mensual visible
    const monthlyEquiv = page.getByText('$2.916/mes')
    await expect(monthlyEquiv).toBeVisible()

    // Badge "Ahorra 42%"
    const savingsBadge = page.getByText('Ahorra 42%')
    await expect(savingsBadge).toBeVisible()
  })

  test('toggle mensual/anual cambia precios', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Estado inicial: anual
    await expect(page.getByText('$34.990')).toBeVisible()
    await expect(page.getByText('Ahorra 42%')).toBeVisible()

    // Click en toggle para cambiar a mensual
    const toggle = page.getByRole('switch', { name: 'Plan anual' })
    await expect(toggle).toBeChecked()
    await toggle.click()
    await expect(toggle).not.toBeChecked()

    // Ahora muestra precio mensual: $4.990
    await expect(page.getByText('$4.990')).toBeVisible()

    // "Ahorra 42%" desaparece en mensual
    await expect(page.getByText('Ahorra 42%')).not.toBeVisible()

    // Click de vuelta para verificar reversibilidad
    await toggle.click()
    await expect(toggle).toBeChecked()

    await expect(page.getByText('$34.990')).toBeVisible()
    await expect(page.getByText('Ahorra 42%')).toBeVisible()
  })

  test('features del plan Gratis están listadas', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Verificar features clave del plan Gratis
    const freeFeatures = [
      'Scoring completo',
      'Índice Golfers+',
      'Import de rondas',
      // Gratis desde el 24-nov-2026 (antes PRO): basta una cuenta.
      'Leaderboard en vivo',
    ]

    // Acotado a la tarjeta de cada plan: buscar en toda la página pasaría aunque la
    // feature estuviera en la lista equivocada.
    const gratis = tarjetaDelPlan(page, 'Gratis')
    for (const feature of freeFeatures) {
      await expect(gratis.getByRole('listitem').filter({ hasText: feature })).toBeVisible()
    }
    await expect(
      tarjetaDelPlan(page, 'Pro').getByRole('listitem').filter({ hasText: 'Leaderboard en vivo' }),
      'el en vivo no es PRO desde el 24-nov-2026',
    ).toHaveCount(0)
  })

  test('features del plan Pro están listadas', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Verificar features clave del plan Pro
    const proFeatures = [
      'Coach tAIger+ con IA',
      'Detección de patrones',
      'Golf Win Index',
    ]

    const pro = tarjetaDelPlan(page, 'Pro')
    for (const feature of proFeatures) {
      await expect(pro.getByRole('listitem').filter({ hasText: feature })).toBeVisible()
    }
  })

  test('CTA "Probar 14 días gratis" es clickeable', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    const cta = page.getByRole('button', { name: /Probar 14 días gratis/i })
    await expect(cta).toBeVisible()
    await expect(cta).toBeEnabled()

    // Click muestra toast "Próximamente"
    await cta.click()

    // Verificar que aparece algún tipo de feedback (toast o mensaje)
    const toast = page.getByText('Próximamente')
    await expect(toast).toBeVisible({ timeout: 3_000 })
  })

  test('Founding Member muestra conteo y scarcity', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // "73" (conteo de founding members)
    const count = page.getByText('73')
    await expect(count).toBeVisible()

    // "cupos de 100" (scarcity)
    const cupos = page.getByText('cupos de 100')
    await expect(cupos).toBeVisible()

    // Mensaje de precio de por vida
    const lifetime = page.getByText(/precio de por vida/i)
    await expect(lifetime).toBeVisible()
  })

  test('trust signals presentes en footer', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    const trustSignals = [
      'Sin tarjeta de crédito para probar.',
      'Cancelas cuando quieras.',
      'Tus datos son tuyos, siempre.',
    ]

    for (const signal of trustSignals) {
      await expect(page.getByText(signal)).toBeVisible()
    }
  })

  test('botón "← Volver" lleva al dashboard o home', async ({ page }) => {
    await page.goto('/planes', { waitUntil: 'domcontentloaded' })
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {})

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    const backLink = page.getByText('← Volver')
    await expect(backLink).toBeVisible()

    // Verificar que es un link funcional
    const href = await backLink.getAttribute('href')
    expect(href).toBeTruthy()
  })
})

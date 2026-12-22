import { test, expect } from '@playwright/test'
import { createEphemeralUser, deleteEphemeralUser } from './helpers/ronda-fixture'
import { createIndividualTournamentFixture, tarjeta } from './helpers/tournament-individual-fixture'

/**
 * Empates estilo golf a 390 px (PR #770): con 12 jugadores, tres empatados en el décimo lugar se leen "T10"
 * sin cortarse en la columna de posición del torneo en vivo. Deja capturas en test-results/.
 * A mitad de vuelta (9 de 18 hoyos) el countback no corre: el empate se muestra como tal.
 */

let organizadorId = ''
let SLUG = ''

test.beforeAll(async () => {
  organizadorId = await createEphemeralUser('e2e-org-t10')
  // Nueve jugadores con golpes distintos (36..44) y tres con 45: los tres últimos quedan T10.
  const players = Array.from({ length: 12 }, (_, i) => ({
    nombre: `E2E Jugador ${String(i + 1).padStart(2, '0')}`,
    handicap: 10,
    scores: tarjeta(9, 4, Math.min(i, 9)),
  }))
  SLUG = await createIndividualTournamentFixture({
    organizerUserId: organizadorId, name: 'E2E Copa Empates', status: 'in_progress', modo: 'gross', esDemo: true, players,
  })
})

test.afterAll(async () => {
  const errs = organizadorId ? await deleteEphemeralUser(organizadorId) : []
  if (errs.length > 0) throw new Error(`Limpieza incompleta: ${errs.join(' · ')}`)
})

test.use({ viewport: { width: 390, height: 1100 } })

test('torneo en vivo: T10 cabe en la columna de posición', async ({ page }) => {
  await page.goto(`/torneo/${SLUG}/en-vivo`)
  const t10 = page.locator('tbody tr td:first-child', { hasText: /^T10$/ })
  await expect(t10.first()).toBeVisible({ timeout: 20_000 })
  await expect(t10).toHaveCount(3)
  for (let i = 0; i < 3; i++) {
    const celda = t10.nth(i)
    const { scrollWidth, clientWidth } = await celda.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }))
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth)
  }
  await page.screenshot({ path: 'test-results/empates-t10/en-vivo-390.png', fullPage: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'))
  await page.screenshot({ path: 'test-results/empates-t10/en-vivo-390-claro.png', fullPage: true })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await expect(t10.first()).toBeVisible()
  await page.screenshot({ path: 'test-results/empates-t10/en-vivo-390-oscuro.png', fullPage: true })
})

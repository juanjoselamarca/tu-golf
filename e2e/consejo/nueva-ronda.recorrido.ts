import { test, expect } from '@playwright/test'
import { recorrido } from '../helpers/consejo-captura'

/**
 * Recorrido del consejo: crear una ronda con un amigo (/ronda-libre/nueva, una sola pantalla). Selectores tomados de
 * e2e/scorer-nueva-wizard.spec.ts. Deja escrito al amigo y NO toca «Ir al hoyo».
 */
test('nueva ronda: jugar con un amigo en Los Leones', async ({ page }) => {
  const r = recorrido(page, 'nueva-ronda', 'Anotar una ronda de hoy en Los Leones con un amigo, stroke play')
  const cta = page.locator('#nueva-ronda-cta')

  await page.goto('/ronda-libre/nueva', { waitUntil: 'domcontentloaded' })
  expect(page.url()).not.toContain('/login')
  await expect(cta).toBeVisible({ timeout: 30_000 })
  await r.pantalla('Nueva ronda', 'Elegir dónde juegas hoy')

  const club = page.getByTestId('nueva-ronda-club')
  if (!(await club.isVisible().catch(() => false))) {
    await r.escribir(page.getByLabel('Buscar cancha'), 'Leones', 'Buscar cancha')
    const resultado = page.locator('div[style*="min-height: 60px"]', { hasText: /leones/i }).first()
    await expect(resultado).toBeVisible()
    await r.tocar(resultado, 'Los Leones')
    if (!(await club.isVisible().catch(() => false))) {
      await r.tocar(page.locator('div[style*="min-height: 56px"]', { hasText: /leones/i }).first(), 'recorrido de Los Leones')
    }
  }
  await expect(club).toBeVisible()
  const stroke = page.getByRole('group', { name: 'Juego' }).getByRole('button', { name: /^stroke play\b/i })
  if ((await stroke.getAttribute('aria-pressed')) !== 'true') await r.tocar(stroke, 'Stroke Play')
  await r.pantalla('Cancha y juego', 'Escribir el nombre del amigo')

  await r.escribir(page.getByLabel('Nombre del jugador 2'), 'Amigo Prueba', 'Nombre del amigo')
  await expect(cta).toBeEnabled()
  await r.pantalla('Lista', 'Ir al hoyo 1')

  console.log(`recorrido guardado en ${r.guardar()}`)
})

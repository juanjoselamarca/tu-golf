import { expect, type Page } from '@playwright/test'

/** «Nueva ronda» en el paso 1: quien repite su última ronda entra directo al paso 2, y «atrás» lo lleva ahí. */
export async function alPaso1(page: Page) {
  const dosPasos = page.locator('[data-vista]')
  await expect(page.locator('[data-vista="paso2"]').or(page.getByRole('button', { name: /^Cambiar la cancha/ })).first()).toBeVisible({ timeout: 30_000 })
  if (await dosPasos.getAttribute('data-vista') === 'paso2') await page.goBack()
  await expect(dosPasos).toHaveAttribute('data-vista', 'paso1')
  await expect(page.getByRole('button', { name: /^Cambiar la cancha/ })).toBeVisible()
}

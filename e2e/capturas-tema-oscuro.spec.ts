import { test, expect, type Page } from '@playwright/test'
import { ponerTema } from './helpers/crear-torneo-toques'

/**
 * Las capturas de evidencia (`capturar` en `helpers/crear-torneo-toques.ts`) cambian el tema con `ponerTema`. Hasta el
 * 17-dic-2026 ponían `data-theme` a mano: la barra superior y la inferior siguen el tema del contexto de React, no el
 * atributo, y salían claras sobre un cuerpo oscuro en todas las capturas oscuras de la misión «crear torneo».
 */
async function fondoDe(page: Page, boton: string, posicion: 'sticky' | 'fixed'): Promise<number> {
  const fondo = await page.getByRole('button', { name: boton, exact: true }).first().evaluate((b, pos) => {
    let el = b.parentElement
    while (el && getComputedStyle(el).position !== pos) el = el.parentElement
    return el ? getComputedStyle(el).backgroundColor : ''
  }, posicion)
  const [r, g, b] = (fondo.match(/\d+/g) ?? ['255', '255', '255']).map(Number)
  return r + g + b
}

test('el tema oscuro de las capturas oscurece también la barra superior y la inferior', async ({ page }) => {
  await page.goto('/organizador')
  await ponerTema(page, 'dark')
  expect(await fondoDe(page, 'Menú', 'sticky'), 'barra superior en oscuro').toBeLessThan(150)
  expect(await fondoDe(page, 'Jugar', 'fixed'), 'barra inferior en oscuro').toBeLessThan(150)
  await ponerTema(page, 'light')
  expect(await fondoDe(page, 'Menú', 'sticky'), 'barra superior en claro').toBeGreaterThan(600)
})

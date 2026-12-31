import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page } from '@playwright/test'

/** Con CAPTURAS=<carpeta> se guardan las imágenes que recibiría WhatsApp y la hoja que las ofrece. */
export const CAPTURAS = process.env.CAPTURAS

export interface Compartido { text?: string; url?: string; tipo?: string; base64?: string; ancho?: number; alto?: number }

/** Reemplaza la hoja del teléfono por una que anota lo que recibió. */
export async function anotarLoCompartido(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { compartido?: unknown }
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: ShareData) => {
        const f = d.files?.[0]
        if (!f) { w.compartido = { text: d.text, url: d.url }; return }
        const bmp = await createImageBitmap(f)
        const bytes = new Uint8Array(await f.arrayBuffer())
        let s = ''
        for (const b of bytes) s += String.fromCharCode(b)
        w.compartido = { text: d.text, url: d.url, tipo: f.type, base64: btoa(s), ancho: bmp.width, alto: bmp.height }
      },
    })
  })
}
export async function loCompartido(page: Page): Promise<Compartido> {
  await page.waitForFunction(() => !!(window as unknown as { compartido?: unknown }).compartido)
  return page.evaluate(() => {
    const w = window as unknown as { compartido?: unknown }
    const c = w.compartido
    w.compartido = undefined
    return c as Compartido
  })
}
export const abrirHoja = (page: Page) => page.getByRole('button', { name: /^Compartir/ }).first().click()
export function guardar(nombre: string, datos: Buffer | string) {
  if (!CAPTURAS) return
  mkdirSync(CAPTURAS, { recursive: true })
  writeFileSync(join(CAPTURAS, nombre), datos)
}

/** Comparte la variante pedida desde la hoja y devuelve lo que le llegó al teléfono. */
export async function compartir(page: Page, codigo: string, variante: 'Resultado' | 'Foto', nombre: string): Promise<Compartido> {
  const hoja = page.getByRole('dialog')
  if (!(await hoja.isVisible())) await abrirHoja(page)
  await expect(hoja.getByRole('button', { name: variante, exact: true }).locator('img')).toBeVisible({ timeout: 20_000 })
  await hoja.getByRole('button', { name: variante, exact: true }).click()
  if (CAPTURAS) guardar(`hoja-${nombre}.png`, await page.screenshot())
  await hoja.getByRole('button', { name: 'Compartir imagen' }).click()
  const c = await loCompartido(page)
  expect(c).toMatchObject({ tipo: 'image/jpeg', ancho: 1080, alto: 1350 })
  expect(c.text).toContain(`/ronda-libre/${codigo}`)
  guardar(`${nombre}.jpg`, Buffer.from(c.base64!, 'base64'))
  return c
}

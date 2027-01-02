import { devices, expect, test, type Page } from '@playwright/test'
import { alPaso1 } from './helpers/nueva-ronda'
import { cleanupRondaFixture, createRondaFixture, getTestUserId } from './helpers/ronda-fixture'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'

/**
 * Caminata corta al azar (con semilla: siempre la misma) por la pantalla de dos pasos, en un teléfono chico y en uno de Android:
 * en cada pantalla por la que pasa, todo lo que se toca mide 44 px o más, nada se sale a los lados y no aparece un dato roto. Las
 * reglas de la ronda las camina `components/dos-pasos/caminata.test.tsx`; acá se mira lo que solo un navegador sabe medir.
 */
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.describe.configure({ mode: 'default' })
test.setTimeout(180_000)

const SEMILLA = Number(process.env.CAMINATA_SEMILLA ?? 20270102)
const PASOS = Number(process.env.CAMINATA_PASOS ?? 45)
const TEXTOS = ['12', '12.5', '+2', 'Juan', 'María José Fernández-Larraín Undurraga', '99', '']
let previa = ''

test.beforeAll(async () => {
  previa = (await createRondaFixture({ creadorUserId: await getTestUserId(), invitados: ['Andrés Prueba', 'María José Fernández-Larraín Undurraga'] })).id
  const { error } = await adminDePruebas().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', previa)
  if (error) throw new Error(`no se pudo finalizar la ronda previa: ${error.message}`)
})
test.afterAll(async () => { if (previa) await cleanupRondaFixture(previa) })

/** Lo que está mal en lo que se ve ahora: la hoja si hay una abierta, si no la pantalla entera. */
const problemas = (page: Page) => page.evaluate(() => {
  const en = document.querySelector('[role="dialog"]') ?? document.querySelector('[data-vista]')!
  const malos: string[] = []
  const ancho = document.documentElement
  if (ancho.scrollWidth > ancho.clientWidth) malos.push(`la página mide ${ancho.scrollWidth} px de ancho en ${ancho.clientWidth}`)
  for (const e of en.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="switch"], [role="radio"]')) {
    const c = e.getBoundingClientRect()
    if (c.width < 2 || c.height < 2) continue // Los que solo lee el lector de pantalla.
    const nombre = e.getAttribute('aria-label') ?? (e.textContent?.trim() || e.id)
    // Un valor dentro de una frase mide lo que su texto; su blanco de 44 px lo da un hijo absoluto (`FraseDelJuego`).
    const blancos = [c, ...[...e.children].filter(h => getComputedStyle(h).position === 'absolute' && getComputedStyle(h).pointerEvents !== 'none').map(h => h.getBoundingClientRect())]
    const mide = { ancho: Math.max(...blancos.map(b => b.width)), alto: Math.max(...blancos.map(b => b.height)) }
    if (mide.alto < 43.5 || mide.ancho < 43.5) malos.push(`«${nombre}» mide ${Math.round(mide.ancho)}×${Math.round(mide.alto)}`)
    if (c.left < -1 || c.right > ancho.clientWidth + 1) malos.push(`«${nombre}» se sale a los lados`)
  }
  const roto = (en as HTMLElement).innerText.match(/.*\b(NaN|undefined|null|Infinity)\b.*/)
  if (roto) malos.push(`dice «${roto[0]}»`)
  return malos
})

for (const modelo of ['iPhone SE', 'Pixel 7'] as const) {
  test.describe(modelo, () => {
    // Sin `defaultBrowserType`: un describe no puede cambiar de navegador. Lo que se mide es la pantalla.
    const { viewport, deviceScaleFactor, isMobile, hasTouch, userAgent } = devices[modelo]
    test.use({ viewport, deviceScaleFactor, isMobile, hasTouch, userAgent, actionTimeout: 10_000 })

    test(`${PASOS} toques al azar sin nada chico, cortado ni roto`, async ({ page }) => {
      let a = SEMILLA
      const azar = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296 }
      const traza: string[] = []
      const vistas = new Set<string>()
      await page.route('**/api/ronda-libre/pantalla', r => r.fulfill({ json: { pantalla: 'a_pedido' } }))
      await page.route('**/api/ronda-libre/create', r => r.abort())
      await page.goto('/ronda-libre/nueva?pantalla=dos-pasos')
      await alPaso1(page)

      for (let paso = 0; paso < PASOS; paso++) {
        const hoja = page.getByRole('dialog')
        const conHoja = await hoja.count() > 0
        const en = conHoja ? hoja.last() : page.locator('[data-vista]')
        const vista = `${await page.locator('[data-vista]').getAttribute('data-vista')}${conHoja ? '+hoja' : ''}`
        vistas.add(vista)
        expect(await problemas(page), `${vista}, tras:\n${traza.join('\n')}`).toEqual([])

        const campos = en.locator('input:visible:not([type="date"]):not([type="checkbox"]):not([type="radio"])')
        const n = await campos.count()
        if (n > 0 && azar() < 0.25) {
          const texto = TEXTOS[Math.floor(azar() * TEXTOS.length)]
          traza.push(`${vista}: escribe «${texto}»`)
          await campos.nth(Math.floor(azar() * n)).fill(texto)
        } else {
          const tocables = en.locator(`button:visible:enabled${vista === 'paso2' ? ':not(#nueva-ronda-cta)' : ''}`)
          const cual = tocables.nth(Math.floor(azar() * await tocables.count()))
          traza.push(`${vista}: ${(await cual.getAttribute('aria-label') ?? await cual.innerText()).replace(/\s+/g, ' ')}`)
          await cual.click()
        }
        await page.waitForTimeout(350) // La hoja termina de subir o bajar.
      }
      // En iPhone el aviso de instalar la app sale solo a los 3 s: acá no, taparía el botón del pie.
      await expect(page.locator('[data-bottom-anchor="pwa-install"]')).toHaveCount(0)
      expect(vistas.size, 'caminó por varias pantallas').toBeGreaterThan(5)
      expect(new URL(page.url()).pathname).toBe('/ronda-libre/nueva')
    })
  })
}

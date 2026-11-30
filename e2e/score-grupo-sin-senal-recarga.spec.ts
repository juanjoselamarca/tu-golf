/**
 * Scorer de grupo recargado SIN SEÑAL (LB Open 10-dic-2026, P0).
 *
 * En la cancha el navegador descarta la pestaña (pantalla bloqueada, cambio de app) y el anotador la reabre donde no
 * hay señal. Antes del service worker con `fetch`, esa recarga daba la página de error del navegador: no podía seguir
 * anotando aunque sus golpes pendientes estaban en el teléfono. Este spec lo prueba de punta a punta:
 * 1. Con señal abre el scorer: el service worker guarda la página para sin señal.
 * 2. Sin señal anota un golpe (queda en la cola del teléfono) y la pestaña se recarga: abre igual, con el golpe.
 * 3. Sigue anotando sin señal tras la recarga.
 * 4. Vuelve la señal: los dos golpes llegan a la base solos, sin tocar nada.
 */
import { test, expect, type Page } from '@playwright/test'
import { marcarAvisoNoMolestarVisto } from './helpers/aviso-no-molestar'
import { adminClient, cleanupRondaFixture, createRondaFixture, getTestUserId } from './helpers/ronda-fixture'

const INVITADO = 'Invitado E2E'

/** ¿El service worker tiene guardada esta página para abrirla sin señal? */
function paginaGuardada(page: Page, ruta: string) {
  return page.evaluate(async (r) => {
    const keys = await caches.keys()
    for (const k of keys) {
      if (await (await caches.open(k)).match(new URL(r, location.origin).href)) return true
    }
    return false
  }, ruta)
}

async function golpesEnLaBase(rondaId: string, nombre: string): Promise<Record<string, number>> {
  const { data } = await adminClient()
    .from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', rondaId).eq('nombre', nombre).single()
  return (data?.scores ?? {}) as Record<string, number>
}

test.describe('Score grupo — recarga sin señal', () => {
  const creadas: string[] = []

  test.beforeEach(() => {
    if (!process.env.E2E_TEST_USER_EMAIL || !process.env.E2E_TEST_USER_PASSWORD) {
      test.skip(true, 'E2E_TEST_USER_EMAIL/PASSWORD no configurados')
    }
  })

  test.afterAll(async () => {
    for (const id of creadas) await cleanupRondaFixture(id).catch(() => {})
  })

  test('recargado sin señal abre con la tarjeta y los pendientes, sigue anotando y sincroniza al volver', async ({ page, context }) => {
    test.setTimeout(120_000)
    const userId = await getTestUserId()
    const r = await createRondaFixture({
      creadorUserId: userId, creadorName: 'E2E Admin', adminMode: true, holes: 9, invitados: [INVITADO],
    })
    creadas.push(r.id)
    const ruta = `/ronda-libre/${r.codigo}/score-grupo`

    await marcarAvisoNoMolestarVisto(page, r.codigo)
    await page.goto(ruta)
    const invitado = page.getByText(INVITADO, { exact: true })
    await expect(invitado).toBeVisible({ timeout: 30_000 })
    await expect.poll(() => paginaGuardada(page, ruta), { timeout: 30_000 }).toBe(true)

    // Sin señal: un golpe al primer jugador del hoyo 1 y la pestaña se recarga (el sistema la descartó).
    await context.setOffline(true)
    await page.locator('button:has-text("+")').first().click()
    await expect(page.getByText('Bogey').first()).toBeVisible()
    await page.reload()

    // Abre sin señal con el golpe pendiente en pantalla y el aviso de que se envía solo.
    await expect(invitado).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Bogey').first()).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'se envían solos' })).toBeVisible()

    // Sigue anotando sin señal: un golpe al invitado en el mismo hoyo.
    await page.locator('button:has-text("+")').nth(1).click()
    await expect(page.getByText('Bogey')).toHaveCount(2)

    // Vuelve la señal: los dos golpes llegan solos a la base.
    await context.setOffline(false)
    await expect.poll(async () => (await golpesEnLaBase(r.id, 'E2E Admin'))['1'] ?? null, { timeout: 45_000 }).not.toBeNull()
    await expect.poll(async () => (await golpesEnLaBase(r.id, INVITADO))['1'] ?? null, { timeout: 45_000 }).not.toBeNull()
  })
})

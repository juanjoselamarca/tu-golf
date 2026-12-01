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

/** Scripts de /_next/static/ del documento que NO están en la Cache API (la recarga sin señal los necesita). */
function scriptsSinGuardar(page: Page) {
  return page.evaluate(async () => {
    const srcs = [...document.querySelectorAll('script[src]')]
      .map(s => new URL(s.getAttribute('src')!, location.origin).href)
      .filter(u => new URL(u).pathname.startsWith('/_next/static/'))
    const faltan: string[] = []
    for (const u of srcs) if (!(await caches.match(u))) faltan.push(u)
    return srcs.length === 0 ? ['(el documento no tiene scripts de /_next/static/)'] : faltan
  })
}

async function parDelHoyo1(rondaId: string): Promise<number> {
  const { data } = await adminClient().from('rondas_libres').select('course_snapshot').eq('id', rondaId).single()
  const hoyos = ((data?.course_snapshot as { holes?: Array<{ numero: number; par: number }> } | null)?.holes ?? [])
  const par = hoyos.find(h => h.numero === 1)?.par
  if (typeof par !== 'number') throw new Error('la ronda de prueba no tiene el par del hoyo 1')
  return par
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
    // Y su JavaScript: el HTML se guarda en paralelo con los archivos; sin ellos la recarga abriría en blanco.
    await expect.poll(() => scriptsSinGuardar(page), { timeout: 30_000 }).toEqual([])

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
    // Un toque a «+» en un hoyo vacío anota bogey: llega exactamente par + 1.
    const bogey = (await parDelHoyo1(r.id)) + 1
    await expect.poll(async () => (await golpesEnLaBase(r.id, 'E2E Admin'))['1'] ?? null, { timeout: 45_000 }).toBe(bogey)
    await expect.poll(async () => (await golpesEnLaBase(r.id, INVITADO))['1'] ?? null, { timeout: 45_000 }).toBe(bogey)
  })
})

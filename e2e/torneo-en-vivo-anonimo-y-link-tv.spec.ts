import { test, expect, type Page } from '@playwright/test'
import { createEphemeralUser, deleteEphemeralUser } from './helpers/ronda-fixture'
import { createIndividualTournamentFixture, tarjeta } from './helpers/tournament-individual-fixture'

/**
 * E2E — En vivo del torneo para el anónimo, y el link viejo del Modo TV.
 *
 * Cubre:
 * 1. /torneo/[slug]/tv — el Modo TV se eliminó (Juanjo 10-dic): el link viejo redirige al en vivo, nunca 404.
 * 2. /torneo/[slug]/en-vivo — sin sesión manda al login (no es PRO desde el 24-nov-2026: basta una cuenta gratis)
 * 3. Slug inexistente → error controlado (no 500)
 *
 * Crea un torneo demo en curso y uno cerrado (de un organizador efímero) en beforeAll y los borra en afterAll.
 * NO requiere plan Pro.
 */

const NONEXISTENT_SLUG = 'slug-que-no-existe-tv-xyz-99999'

let organizadorId = ''
let CLOSED_SLUG = ''
let DEMO_SLUG = ''

test.beforeAll(async () => {
  organizadorId = await createEphemeralUser('e2e-org-tv')
  const players = (prefijo: string, hoyos: number) =>
    Array.from({ length: 4 }, (_, i) => ({ nombre: `${prefijo} ${i + 1}`, handicap: 8 + i * 4, scores: tarjeta(hoyos, 4, i) }))
  DEMO_SLUG = await createIndividualTournamentFixture({
    organizerUserId: organizadorId, name: 'E2E Copa Demo TV', status: 'in_progress', esDemo: true, players: players('E2E Demo', 12),
  })
  CLOSED_SLUG = await createIndividualTournamentFixture({
    organizerUserId: organizadorId, name: 'E2E Copa Cerrada TV', status: 'closed', players: players('E2E Cerrado', 18),
  })
})

test.afterAll(async () => {
  const errs = organizadorId ? await deleteEphemeralUser(organizadorId) : []
  if (errs.length > 0) throw new Error(`Limpieza incompleta: ${errs.join(' · ')}`)
})

/* ─── Helpers ──────────────────────────────────────────── */

function attachErrorTrackers(page: Page) {
  const pageErrors: string[] = []
  const serverErrors: string[] = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('response', (res) => {
    if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`)
  })
  return { pageErrors, serverErrors }
}

async function isBlockedByVercel(page: Page): Promise<boolean> {
  const bodyText = await page.locator('body').innerText()
  return (
    bodyText.includes('Failed to verify your browser') ||
    bodyText.includes('Security Checkpoint')
  )
}

/* ═══════════════════════════════════════════════════════ */
/*  /torneo/[slug]/tv — link viejo del Modo TV             */
/* ═══════════════════════════════════════════════════════ */

test.describe('Link viejo del Modo TV — /torneo/[slug]/tv', () => {
  test('redirige al en vivo del torneo (con su query), sin 404 ni 5xx', async ({ page }) => {
    const { pageErrors, serverErrors } = attachErrorTrackers(page)
    const respuestas: number[] = []
    page.on('response', (res) => {
      if (new URL(res.url()).pathname.endsWith('/tv')) respuestas.push(res.status())
    })

    await page.goto(`/torneo/${DEMO_SLUG}/tv?cat=x`, { waitUntil: 'domcontentloaded' })

    test.fixme(await isBlockedByVercel(page), 'Vercel Security Checkpoint bloqueó el headless browser')

    // Sin sesión el en vivo pide entrar y vuelve a él: el destino final es el en vivo (o el login que vuelve ahí).
    await page.waitForURL((u) => u.pathname.endsWith('/en-vivo') || u.pathname === '/login', { timeout: 15_000 })
    const url = new URL(page.url())
    const destino = url.pathname === '/login' ? url.searchParams.get('next') ?? '' : url.pathname
    expect(destino.startsWith(`/torneo/${DEMO_SLUG}/en-vivo`), `terminó en ${page.url()}`).toBe(true)
    expect(respuestas.length, 'no se capturó la respuesta de /tv').toBeGreaterThan(0)
    expect(respuestas.every((s) => s >= 300 && s < 400), `respuestas de /tv: ${respuestas.join(',')}`).toBe(true)
    expect(pageErrors).toEqual([])
    expect(serverErrors).toEqual([])
  })
})

/* ═══════════════════════════════════════════════════════ */
/*  /torneo/[slug]/en-vivo — Live leaderboard             */
/* ═══════════════════════════════════════════════════════ */

test.describe('En vivo torneo — /torneo/[slug]/en-vivo (anónimo)', () => {
  // Sin sesión, el en vivo (en curso o cerrado) manda al login y vuelve acá al entrar.
  // Nunca un upsell PRO: el en vivo lo ve cualquier cuenta, gratis incluida.
  for (const caso of [
    { nombre: 'torneo en curso', slug: () => DEMO_SLUG },
    { nombre: 'torneo cerrado', slug: () => CLOSED_SLUG },
  ]) {
    test(`${caso.nombre}: sin sesión manda al login con la vuelta al en vivo`, async ({ page }) => {
      const { pageErrors, serverErrors } = attachErrorTrackers(page)
      const destino = `/torneo/${caso.slug()}/en-vivo`

      await page.goto(destino, { waitUntil: 'domcontentloaded' })

      test.fixme(
        await isBlockedByVercel(page),
        'Vercel Security Checkpoint bloqueó el headless browser',
      )

      await page.waitForURL(/\/login/, { timeout: 15_000 })
      const url = new URL(page.url())
      expect(url.pathname, 'sin sesión el en vivo pide entrar').toBe('/login')
      expect(url.searchParams.get('next'), 'al entrar vuelve al en vivo').toBe(destino)

      expect(pageErrors, `pageerrors en en-vivo (${caso.nombre})`).toEqual([])
      expect(serverErrors, `5xx en en-vivo (${caso.nombre})`).toEqual([])
    })
  }

  test('slug inexistente no produce 500', async ({ page }) => {
    const { serverErrors } = attachErrorTrackers(page)

    const response = await page.goto(`/torneo/${NONEXISTENT_SLUG}/en-vivo`, {
      waitUntil: 'domcontentloaded',
    })

    test.fixme(
      await isBlockedByVercel(page),
      'Vercel Security Checkpoint bloqueó el headless browser',
    )

    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})

    const status = response?.status() ?? 0
    expect(status, 'slug inexistente no debe dar 500').not.toBe(500)
    // 404 antes que login: pedir entrar insinuaría que el torneo existe.
    expect(new URL(page.url()).pathname, 'slug inexistente no pide login').not.toBe('/login')
    expect(serverErrors, '5xx en slug inexistente en-vivo').toEqual([])
  })
})

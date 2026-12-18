import { test, expect, type Browser, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient } from './helpers/ronda-fixture'
import { elegirCanchaEnElPaso, elegirHoyos, esperarEditorDeBorrador } from './helpers/organizador-editor'

/**
 * Capturas a 390 px de «Traer jugadores de otro torneo» (al final de Inscritos, plegado; abierto con el tee elegido) y del
 * Back 9 deshabilitado del paso «Cancha». Evidencia para la revisión visual: solo contra la app local y la base de pruebas
 * (`scripts/test-db/e2e-local.mjs`). Siembra dos torneos del usuario e2e copiando uno sembrado y los borra al final.
 */
const DIR = join(process.cwd(), '.claude', 'screens-traer-inscritos')
const SLUGS = ['shot-traer-destino', 'shot-traer-origen']
const borradores: string[] = []

async function limpiar() {
  const s = adminClient()
  const { data } = await s.from('tournaments').select('id').in('slug', SLUGS)
  for (const t of data ?? []) {
    await s.from('players').delete().eq('tournament_id', t.id)
    await s.from('categories').delete().eq('tournament_id', t.id)
    await s.from('tournaments').delete().eq('id', t.id)
  }
  if (borradores.length) await s.from('tournament_drafts').delete().in('id', borradores)
}

/** Destino: borrador en la cancha del torneo sembrado. Origen: cerrado, en otra cancha (sus tees no sirven acá). */
async function sembrar() {
  const s = adminClient()
  // Cualquier torneo individual sembrado con cancha e inscritos aprobados (los fixtures de otros specs van y vienen).
  const { data: candidatos } = await s.from('tournaments').select('*, players!inner(id)')
    .not('course_id', 'is', null).not('slug', 'in', `(${SLUGS.join(',')})`).eq('formato_juego', 'stroke_play')
    .eq('players.status', 'approved').limit(20)
  const base = (candidatos ?? []).find((t) => (t.players as unknown[]).length >= 4)
  if (!base) throw new Error('no hay un torneo individual con 4 inscritos en la base de pruebas')
  delete (base as Record<string, unknown>).players
  const { data: usuarios } = await s.auth.admin.listUsers({ perPage: 1000 })
  const organizador = usuarios.users.find((u) => u.email === process.env.E2E_TEST_USER_EMAIL)?.id
  if (!organizador) throw new Error('falta el usuario e2e en la base de pruebas')
  const { data: cats } = await s.from('categories').select('*').eq('tournament_id', base.id)
  const { data: pls } = await s.from('players').select('*').eq('tournament_id', base.id).eq('status', 'approved').limit(4)
  const crear = async (slug: string, extra: Record<string, unknown>, sinTee = false) => {
    const { id: _id, codigo: _c, created_at: _ca, updated_at: _u, ...resto } = base
    const { data, error } = await s.from('tournaments').insert({ ...resto, es_demo: false, ...extra, slug, organizer_id: organizador }).select('id').single()
    if (error || !data) throw new Error(`${slug}: ${error?.message}`)
    const catIds: Record<string, string> = {}
    for (const c of cats ?? []) {
      const { id: cid, tournament_id: _t, created_at: _x, ...r } = c
      const { data: nc, error: e } = await s.from('categories').insert({ ...r, ...(sinTee ? Object.fromEntries(Object.keys(r).filter((k) => k.includes('tee')).map((k) => [k, null])) : {}), tournament_id: data.id }).select('id').single()
      if (e || !nc) throw new Error(`categoría: ${e?.message}`)
      catIds[cid] = nc.id
    }
    return { id: data.id as string, catIds }
  }
  // En la ficha VARONES de Los Leones (la DAMAS solo trae el rojo de damas), sin tee del torneo ni de la categoría: los traídos de otra cancha piden elegirlo.
  const { data: leones } = await s.from('courses').select('id, nombre').ilike('nombre', '%Los Leones%(VARONES)%').order('nombre').limit(1).single()
  if (!leones) throw new Error('falta Los Leones en la base de pruebas')
  await crear(SLUGS[0], { name: 'Mensual de enero', status: 'draft', date_start: '2027-01-16', tees: 'per_player', course_id: leones.id, course_name: leones.nombre }, true)
  const { data: otra } = await s.from('courses').select('id').neq('id', base.course_id).not('nombre', 'ilike', '%Los Leones%').limit(1).single()
  const orig = await crear(SLUGS[1], { name: 'Mensual de diciembre', status: 'closed', course_id: otra!.id, date_start: '2026-12-12' })
  for (const p of pls ?? []) {
    const { id: _i, tournament_id: _t, created_at: _c, ...r } = p
    const { error } = await s.from('players').insert({ ...r, tournament_id: orig.id, tee_id: null, category_id: orig.catIds[p.category_id] ?? null })
    if (error) throw new Error(`inscrito: ${error.message}`)
  }
}

test.beforeAll(async () => { await limpiar(); await sembrar() })
test.afterAll(limpiar)

async function telefono(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    storageState: 'e2e/.auth/user.json',
  })
  return ctx.newPage()
}

test('Inscritos de un borrador: «Traer» al final, plegado y abierto con el tee elegido', async ({ browser, baseURL }) => {
  test.setTimeout(120_000)
  mkdirSync(DIR, { recursive: true })
  const page = await telefono(browser, baseURL)
  await page.goto(`/organizador/${SLUGS[0]}/jugadores?paso=inscritos`)
  const resumen = page.getByText('Traer jugadores de otro torneo', { exact: true })
  await expect(resumen).toBeVisible({ timeout: 30_000 })
  await resumen.evaluate((e) => { e.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(DIR, '02-inscritos-traer-plegado.png') })
  await page.screenshot({ path: join(DIR, '02-inscritos-entera.png'), fullPage: true })

  await resumen.click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(DIR, '03a-inscritos-traer-abierto.png') })
  await page.getByRole('button', { name: /de «Mensual de diciembre»/ }).click()
  const chip = page.getByRole('radio').first()
  await chip.click()
  const traer = page.getByRole('button', { name: /^Traer 4 con tee / })
  await expect(traer).toBeVisible()
  // El botón de confirmar tiene que quedar sobre la barra fija de abajo, no tapado por ella.
  await traer.evaluate((e) => { e.scrollIntoView({ block: 'end' }); window.scrollBy(0, 200) })
  const caja = await traer.boundingBox()
  const barra = await page.getByRole('button', { name: 'Abrir inscripciones' }).boundingBox()
  expect(caja!.y + caja!.height).toBeLessThanOrEqual(barra!.y)
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(DIR, '03b-inscritos-traer-tee-elegido.png') })
  await page.context().close()
})

test('Paso «Cancha» con 9 hoyos en Stroke Play: el Back 9 deshabilitado dice por qué', async ({ browser, baseURL }) => {
  test.setTimeout(120_000)
  mkdirSync(DIR, { recursive: true })
  const page = await telefono(browser, baseURL)
  await page.goto('/organizador/nuevo')
  await esperarEditorDeBorrador(page)
  borradores.push(new URL(page.url()).searchParams.get('draft')!)
  await page.locator('#t-name').fill('Mensual de enero')
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click()
  await elegirCanchaEnElPaso(page, 'Leones', /Los Leones/)
  await elegirHoyos(page, 9)
  const back = page.getByRole('button', { name: 'Back 9 · In Solo Scramble y Foursome' })
  await back.evaluate((e) => { e.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(DIR, '01-crear-paso-cancha-back9.png') })
  // aria-disabled: Playwright lo da por deshabilitado y no lo toca; el dedo sí.
  await back.dispatchEvent('click')
  await expect(page.getByRole('status').filter({ hasText: 'Por ahora el Back 9' })).toBeVisible()
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(DIR, '01b-crear-paso-cancha-back9-tocado.png') })
  await page.context().close()
})

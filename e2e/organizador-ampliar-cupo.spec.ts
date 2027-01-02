import { randomUUID } from 'node:crypto'
import { test, expect, devices, request as pwRequest, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test'
import { MENSAJE_FUNCION_PRO } from '../src/golf/billing/modo-por-plan'
import { CUPO_MAXIMO, MENSAJE_CUPO_INVALIDO } from '../src/lib/torneo/cupo-maximo'
import {
  adminClient,
  DEFAULT_COURSE_ID,
  DEFAULT_COURSE_NAME,
  createEphemeralUserConCredenciales,
  deleteEphemeralUser,
  sinError,
  sufijo,
} from './helpers/ronda-fixture'

/**
 * El organizador amplía el cupo de un torneo lleno (política «bloquear + ampliar»): la otra mitad de la puerta que
 * `torneo-inscripcion` y `torneo-invitado-join-claim` prueban cerrada. Acá se prueba que se ABRE, y solo como debe:
 *
 *  - Torneo lleno → el panel dice «Cupo lleno» y la inscripción de un invitado rebota (409 tournament_full).
 *  - Bajar el cupo por debajo de los inscritos se rechaza con el motivo, y el cupo guardado no cambia.
 *  - Subirlo se guarda en `tournaments.max_players`, y RECIÉN entonces entra un jugador más (y solo uno: el cupo
 *    nuevo también se respeta).
 *  - Dejar el campo vacío quita el tope (NULL).
 *  - El cupo es del plan Pro: el organizador free ve la invitación a Pro, no el editor, y el PATCH directo da 403.
 *  - Sin sesión (401), otro usuario (403) o un valor fuera de rango (400) no cambian nada.
 *
 * Qué queda GUARDADO se lee de la base después de cada paso, no de lo que diga la pantalla.
 *
 * SOLO base de pruebas (`node --env-file=.env.local scripts/test-db/e2e-local.mjs -- organizador-ampliar-cupo.spec.ts
 * --project=mobile-chromium-auth`): crea torneos 'open'. Contra prod se corta en el global setup. Todo se borra en
 * afterAll (los usuarios efímeros se llevan sus torneos, jugadores y rondas).
 *
 * `PATCH /cupo` frena 10 cambios por hora y por usuario, y cuenta antes de validar: este spec hace 6 con el
 * organizador (efímero, nuevo en cada corrida) y 1 con el otro usuario.
 */

interface Torneo { id: string; slug: string }

let organizador = { id: '', email: '', password: '' }
let ajeno = { id: '', email: '', password: '' }
let ctx: BrowserContext
let page: Page
let anon: APIRequestContext
let torneo: Torneo

const INSCRITOS = ['E2E Cupo Uno', 'E2E Cupo Dos']

async function crearTorneoLleno(): Promise<Torneo> {
  const slug = `e2e-cupo-${sufijo()}`
  const t = await sinError('insert tournaments', adminClient().from('tournaments').insert({
    name: `E2E Cupo ${slug.slice(-8)}`,
    slug,
    organizer_id: organizador.id,
    course_id: DEFAULT_COURSE_ID,
    course_name: DEFAULT_COURSE_NAME,
    date_start: new Date().toISOString().slice(0, 10),
    format: 'stroke_play',
    hole_count: 18,
    status: 'open',
    max_players: INSCRITOS.length,
  }).select('id').single())
  const id = (t as { id: string }).id
  await sinError('insert players', adminClient().from('players').insert(
    INSCRITOS.map(player_name => ({
      tournament_id: id, pending_user_id: randomUUID(), player_name, handicap_at_registration: 10, status: 'approved',
    })),
  ))
  return { id, slug }
}

async function cupoEnBase(): Promise<number | null> {
  const t = await sinError('select tournaments', adminClient().from('tournaments')
    .select('max_players').eq('id', torneo.id).single())
  return (t as { max_players: number | null }).max_players
}

/** Nombres de TODAS las filas del torneo, en cualquier estado: un rechazo no puede dejar una fila escondida. */
async function nombresEnBase(): Promise<string[]> {
  const filas = (await sinError('select players', adminClient().from('players')
    .select('player_name, status').eq('tournament_id', torneo.id)) ?? []) as Array<{ player_name: string; status: string }>
  expect(filas.filter(f => f.status !== 'approved'), 'todas las filas ocupan cupo (approved)').toEqual([])
  return filas.map(f => f.player_name).sort()
}

/** PATCH directo del cupo con la sesión de `quien` (la puerta real, sin pasar por la pantalla). */
async function patchCupo(quien: APIRequestContext, maxPlayers: unknown) {
  const res = await quien.patch(`/api/torneos/${torneo.slug}/cupo`, { data: { maxPlayers } })
  return {
    status: res.status(),
    body: await res.json().catch(() => ({})) as { error?: string; message?: string; maxPlayers?: number | null; approved?: number },
  }
}

/** Inscripción de un invitado sin sesión. IP propia por llamada: `guest-join` frena por IP y cuenta los rechazos. */
let nIp = 0
async function guestJoin(name: string) {
  nIp += 1
  const res = await anon.post(`/api/torneos/${torneo.slug}/guest-join`, {
    headers: { 'x-forwarded-for': `203.0.113.${nIp}:${nIp}` },
    data: { guestId: randomUUID(), name },
  })
  return { status: res.status(), body: await res.json().catch(() => ({})) as { ok?: boolean; error?: string } }
}

async function entrar(p: Page, cuenta: { email: string; password: string }) {
  await p.goto('/login')
  await p.locator('input[type="email"]').first().fill(cuenta.email)
  await p.locator('input[placeholder="Tu contraseña"]').first().fill(cuenta.password)
  await p.locator('form button[type="submit"]').first().click()
  await p.waitForURL(url => !url.pathname.startsWith('/login'), { timeout: 45_000 })
}

/** Abre el panel del torneo y despliega la fila «Bases del torneo», donde vive el cupo. Devuelve la fila. */
async function abrirBases() {
  const res = await page.goto(`/organizador/${torneo.slug}/jugadores`)
  expect(res?.status(), 'el panel del organizador responde').toBeLessThan(400)
  await expect(page.getByTestId('panel-v4'), 'antes de iniciar se ve el panel v4').toBeVisible({ timeout: 30_000 })
  const fila = page.getByRole('button', { name: /Bases del torneo/ })
  // La fila espera («Revisando…») mientras se lee si el torneo es de un evento: recién después se puede desplegar.
  await expect(fila).toBeVisible({ timeout: 30_000 })
  await fila.click()
  await expect(fila).toHaveAttribute('aria-expanded', 'true')
  return fila
}

test.describe.configure({ mode: 'serial' })

test.describe('Organizador: ampliar el cupo de un torneo lleno', () => {
  test.beforeAll(async ({ browser }, testInfo) => {
    organizador = await createEphemeralUserConCredenciales('e2e-org-cupo')
    ajeno = await createEphemeralUserConCredenciales('e2e-ajeno-cupo')
    torneo = await crearTorneoLleno()
    const baseURL = testInfo.project.use.baseURL
    // Sesión propia del organizador efímero, no la del usuario E2E compartido.
    ctx = await browser.newContext({ ...devices['Pixel 5'], baseURL, storageState: { cookies: [], origins: [] } })
    page = await ctx.newPage()
    anon = await pwRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] } })
    await entrar(page, organizador)
  })

  test.afterAll(async () => {
    await ctx?.close()
    await anon?.dispose()
    const errs: string[] = []
    if (organizador.id) errs.push(...(await deleteEphemeralUser(organizador.id)))
    if (ajeno.id) errs.push(...(await deleteEphemeralUser(ajeno.id)))
    if (errs.length > 0) throw new Error(`Limpieza incompleta: ${errs.join(' · ')}`)
  })

  test('organizador free: ve la invitación a Pro en vez del editor, y el PATCH directo no cambia el cupo', async () => {
    // El organizador es efímero y nace free: lo único que decide si el cupo está cerrado es el paywall de la app probada.
    const paywall = process.env.E2E_PAYWALL_ENABLED
    test.skip(paywall !== 'true' && paywall !== 'false', "E2E_PAYWALL_ENABLED no declarado ('true' | 'false')")
    test.skip(paywall === 'false', 'paywall apagado en esta app: el cupo no está detrás de Pro')

    const fila = await abrirBases()
    await expect(fila, 'la fila dice el cupo vigente').toContainText(`Cupo ${INSCRITOS.length}`)
    await expect(page.getByText('Gestión de cupo')).toBeVisible()
    await expect(page.getByRole('button', { name: /Editar cupo|Fijar cupo/ }), 'sin Pro no hay editor').toHaveCount(0)

    const r = await patchCupo(page.request, 10)
    expect(r.status, 'el cupo es del plan Pro').toBe(403)
    expect(r.body).toMatchObject({ error: 'pro_required', feature: 'tournament-quota', message: MENSAJE_FUNCION_PRO })
    expect(await cupoEnBase(), 'el cupo no cambió').toBe(INSCRITOS.length)
  })

  test('torneo lleno: el panel lo dice y el invitado no entra', async () => {
    // Desde acá el organizador es Pro (con el paywall apagado no hace diferencia).
    await sinError('update profiles', adminClient().from('profiles')
      .update({ subscription_tier: 'pro', subscription_status: 'active' }).eq('id', organizador.id).select('id').single())

    await abrirBases()
    await expect(page.getByText(/2 inscritos\s*\/\s*cupo 2/)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Cupo lleno — amplíalo para inscribir más jugadores.')).toBeVisible()
    await expect(page.getByTestId('panel-v4'), 'la tarjeta de inscripción también lo dice').toContainText(/Inscripción cerrada\s*2 de 2/)

    const r = await guestJoin('E2E Cupo Tres')
    expect(r.status, 'lleno: el invitado rebota').toBe(409)
    expect(r.body.error).toBe('tournament_full')
    expect(await nombresEnBase()).toEqual([...INSCRITOS].sort())
  })

  test('bajar el cupo por debajo de los inscritos se rechaza con el motivo y no se guarda', async () => {
    await abrirBases()
    await page.getByRole('button', { name: 'Editar cupo' }).click()
    const campo = page.getByLabel('Cupo máximo')
    await expect(campo, 'el editor parte con el cupo vigente').toHaveValue('2')
    await campo.fill('1')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText('No se pudo actualizar el cupo')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('No puedes fijar el cupo en 1: ya hay 2 jugadores inscritos. Retira jugadores o sube el cupo.')).toBeVisible()
    await expect(campo, 'el editor sigue abierto para corregir').toBeVisible()
    expect(await cupoEnBase(), 'el cupo no bajó').toBe(2)

    // Un valor que no es un cupo: el botón no deja ni intentarlo.
    await campo.fill('0')
    await expect(page.getByRole('button', { name: 'Guardar' })).toBeDisabled()
  })

  test('subir el cupo a 3 lo guarda, y recién entonces entra UN jugador más', async () => {
    await abrirBases()
    await page.getByRole('button', { name: 'Editar cupo' }).click()
    await page.getByLabel('Cupo máximo').fill('3')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText('Cupo actualizado')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Cupo máximo: 3 jugadores.')).toBeVisible()
    await expect(page.getByText(/2 inscritos\s*\/\s*cupo 3/)).toBeVisible()
    await expect(page.getByText('Cupo lleno — amplíalo para inscribir más jugadores.'), 'ya no está lleno').toHaveCount(0)
    await expect(page.getByLabel('Cupo máximo'), 'el editor se cerró al guardar').toHaveCount(0)
    expect(await cupoEnBase(), 'quedó guardado').toBe(3)

    const entra = await guestJoin('E2E Cupo Tres')
    expect(entra.status, `con el cupo ampliado entra: ${JSON.stringify(entra.body)}`).toBe(200)
    expect(entra.body.ok).toBe(true)
    expect(await nombresEnBase()).toEqual([...INSCRITOS, 'E2E Cupo Tres'].sort())

    const noEntra = await guestJoin('E2E Cupo Cuatro')
    expect(noEntra.status, 'el cupo nuevo también se respeta').toBe(409)
    expect(noEntra.body.error).toBe('tournament_full')
    expect(await nombresEnBase(), 'no quedó una fila de más').toHaveLength(3)

    // Al volver a entrar, el panel parte del cupo guardado y de los tres inscritos.
    const fila = await abrirBases()
    await expect(fila).toContainText('Cupo 3')
    await expect(page.getByText(/3 inscritos\s*\/\s*cupo 3/)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Cupo lleno — amplíalo para inscribir más jugadores.')).toBeVisible()
  })

  test('sin sesión, otro usuario o un valor fuera de rango: nada cambia el cupo', async ({ browser }, testInfo) => {
    const sinSesion = await patchCupo(anon, 50)
    expect(sinSesion.status).toBe(401)
    expect(sinSesion.body.error).toBe('unauthorized')

    const ctxAjeno = await browser.newContext({
      ...devices['Pixel 5'], baseURL: testInfo.project.use.baseURL, storageState: { cookies: [], origins: [] },
    })
    try {
      const p = await ctxAjeno.newPage()
      await entrar(p, ajeno)
      const r = await patchCupo(p.request, 50)
      expect(r.status, 'quien no organiza el torneo no toca su cupo').toBe(403)
    } finally {
      await ctxAjeno.close()
    }

    const pasado = await patchCupo(page.request, CUPO_MAXIMO + 1)
    expect(pasado.status).toBe(400)
    expect(pasado.body).toMatchObject({ error: 'invalid_value', message: MENSAJE_CUPO_INVALIDO })
    const decimal = await patchCupo(page.request, 3.5)
    expect(decimal.status, 'un cupo con decimales no es un cupo').toBe(400)

    expect(await cupoEnBase(), 'sigue en 3').toBe(3)
  })

  test('dejar el cupo vacío quita el tope y la inscripción queda abierta', async () => {
    await abrirBases()
    await page.getByRole('button', { name: 'Editar cupo' }).click()
    await page.getByLabel('Cupo máximo').fill('')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText('El torneo quedó sin tope de jugadores.')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(/3 inscritos\s*·\s*sin tope/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fijar cupo' })).toBeVisible()
    expect(await cupoEnBase(), 'sin tope = NULL').toBeNull()

    const entra = await guestJoin('E2E Cupo Cuatro')
    expect(entra.status, `sin tope entra: ${JSON.stringify(entra.body)}`).toBe(200)
    expect(await nombresEnBase()).toHaveLength(4)

    const fila = await abrirBases()
    await expect(fila).toContainText('Sin cupo')
  })

  // Al guardar, solo la tarjeta del cupo se entera: la fila y la tarjeta de inscripción siguen con el cupo viejo hasta
  // recargar (`useCupo` no refresca el panel). Quitar el fixme cuando la app lo arregle.
  test.fixme('al guardar el cupo, el resto del panel se actualiza sin recargar', async () => {
    const fila = await abrirBases()
    await page.getByRole('button', { name: 'Fijar cupo' }).click()
    await page.getByLabel('Cupo máximo').fill('4')
    await page.getByRole('button', { name: 'Guardar' }).click()
    await expect(page.getByText('Cupo máximo: 4 jugadores.')).toBeVisible({ timeout: 20_000 })
    expect(await cupoEnBase()).toBe(4)
    await expect(fila, 'la fila dice el cupo nuevo').toContainText('Cupo 4')
    await expect(page.getByTestId('panel-v4'), 'la inscripción se cierra: 4 de 4').toContainText(/Inscripción cerrada\s*4 de 4/)
  })
})

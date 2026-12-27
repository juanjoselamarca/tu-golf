import { test, expect, devices, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { adminClient, createEphemeralUserConCredenciales, deleteEphemeralUser, sinError } from './helpers/ronda-fixture'
import { esperarStreaming } from './helpers/streaming'

/**
 * Puerta del coach: el código de invitación, de verdad (`/api/coach/activate` sin simular).
 *
 * Reemplaza los dos tests del gate de `coach-deep.spec.ts`, que pasaban en vacío: entraban sin sesión, el servidor los
 * mandaba a /login, y uno aceptaba cualquier pantalla y el otro terminaba sin afirmar nada. El usuario e2e compartido YA tiene acceso, así que la pantalla del
 * código no la veía ningún test. Aquí se usan cuentas efímeras recién creadas, sin acceso y con plan free.
 *
 * Lo que se protege, mirando lo que queda en la base:
 *  - sin acceso no se entra por ninguna puerta: ni pantallas, ni sub-rutas, ni las APIs del progreso y del chat;
 *  - el privilegio no se lo puede dar uno mismo escribiendo su perfil;
 *  - un código malo no activa; el bueno activa SOLO el coach (no regala el plan Pro) y sobrevive a la recarga;
 *  - el freno de 5 intentos por hora corta también al código correcto, y es por persona.
 *
 *   node --env-file=.env.local scripts/test-db/e2e-local.mjs -- coach-codigo-de-acceso.spec.ts --project=mobile-chromium-auth
 */

const CODIGO = 'TAIGER25'

interface Socio {
  id: string
  email: string
  password: string
  ctx: BrowserContext
  page: Page
  api: APIRequestContext
}

const creados: string[] = []
const contextos: BrowserContext[] = []

/** Cuenta nueva que entra por el formulario de /login en su propio contexto. */
async function socioNuevo(browser: Browser, baseURL: string | undefined, prefijo: string): Promise<Socio> {
  const cuenta = await createEphemeralUserConCredenciales(prefijo)
  creados.push(cuenta.id)
  const ctx = await browser.newContext({
    ...devices['Pixel 5'],
    viewport: { width: 390, height: 844 },
    baseURL,
    storageState: { cookies: [], origins: [] },
  })
  contextos.push(ctx)
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.locator('input[type="email"]').first().fill(cuenta.email)
  await page.locator('input[placeholder="Tu contraseña"]').first().fill(cuenta.password)
  await page.locator('form button[type="submit"]').first().click()
  await page.waitForURL(url => !/\/login/.test(url.pathname), { timeout: 45_000 })
  return { ...cuenta, ctx, page, api: ctx.request }
}

/** Lo que decide el acceso, leído de la base y no de la pantalla. */
async function permisos(id: string) {
  const fila = await sinError('select profiles', adminClient().from('profiles')
    .select('coach_access_enabled, subscription_tier, role').eq('id', id).single())
  if (!fila) throw new Error(`sin perfil para ${id}`)
  return fila
}

const activar = (api: APIRequestContext, data: unknown) => api.post('/api/coach/activate', { data })

const botonAbrir = (page: Page) => page.getByRole('button', { name: 'Ingresar código de acceso' })
const campo = (page: Page) => page.getByPlaceholder('Tu código')
const botonActivar = (page: Page) => page.getByRole('button', { name: 'Activar', exact: true })

/** Texto dentro de <main>: mientras React streamea, una copia oculta del mismo texto vive fuera de <main>. */
const texto = (page: Page, t: string | RegExp) => page.getByRole('main').getByText(t)

/** Abre el campo del código. Reintenta: un toque antes de que la pantalla hidrate se pierde. */
async function abrirCampo(page: Page) {
  await page.goto('/coach')
  await esperarStreaming(page)
  await expect(async () => {
    if (await campo(page).count() === 0) await botonAbrir(page).click({ timeout: 2_000 })
    await expect(campo(page)).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
}

/** Está la pantalla del código y nada del coach detrás. */
async function esperarPuertaCerrada(page: Page) {
  await expect(page).toHaveURL(/\/coach$/)
  await esperarStreaming(page)
  await expect(texto(page, 'Acceso por invitación.')).toBeVisible()
  await expect(botonAbrir(page)).toBeVisible()
  await expect(texto(page, 'Bienvenido a tAIger+')).toHaveCount(0)
}

test.describe.configure({ mode: 'serial' })

test.describe('Coach: la puerta del código de invitación', () => {
  let socio: Socio
  let insistente: Socio
  let antes: Awaited<ReturnType<typeof permisos>>

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(120_000) // dos logins por pantalla, cada uno con hasta 45 s
    const { baseURL } = testInfo.project.use
    socio = await socioNuevo(browser, baseURL, 'e2e-coach-codigo')
    insistente = await socioNuevo(browser, baseURL, 'e2e-coach-insiste')
    antes = await permisos(socio.id)
    expect(antes, 'una cuenta nueva parte sin coach y en el plan gratis')
      .toMatchObject({ coach_access_enabled: false, subscription_tier: 'free' })
  })

  test.afterAll(async () => {
    for (const ctx of contextos) await ctx.close().catch(() => {}) // que no impida borrar las cuentas
    const errores: string[] = []
    for (const id of creados) errores.push(...(await deleteEphemeralUser(id)))
    if (errores.length > 0) throw new Error(`Limpieza incompleta: ${errores.join(' · ')}`)
  })

  test('sin sesión: /coach manda a entrar (y vuelve al coach) y la API responde 401', async ({ browser }, testInfo) => {
    const anonimo = await browser.newContext({
      ...devices['Pixel 5'], baseURL: testInfo.project.use.baseURL, storageState: { cookies: [], origins: [] },
    })
    try {
      const page = await anonimo.newPage()
      await page.goto('/coach')
      await expect(page).toHaveURL(/\/login\?next=%2Fcoach$/)
      expect((await activar(anonimo.request, { code: CODIGO })).status()).toBe(401)
    } finally {
      await anonimo.close()
    }
  })

  test('sin acceso: /coach y sus sub-rutas terminan en la pantalla del código', async () => {
    for (const ruta of ['/coach', '/coach/progreso', '/coach/sesion/nueva']) {
      await socio.page.goto(ruta)
      await esperarPuertaCerrada(socio.page)
    }
    const desborde = await socio.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(desborde, 'a 390 px no hay scroll horizontal').toBeLessThanOrEqual(0)
  })

  test('sin acceso: el progreso y el chat del coach responden 403', async () => {
    const progreso = await socio.api.get('/api/coach/progress')
    expect(progreso.status()).toBe(403)
    expect(await progreso.json()).toEqual({ error: 'Acceso al coach no habilitado' })

    const chat = await socio.api.post('/api/taiger/chat', { data: { message: 'hola' } })
    expect(chat.status()).toBe(403)
    expect(await chat.json()).toEqual({ error: 'Acceso al coach no habilitado' })
  })

  test('nadie se da el acceso a sí mismo escribiendo su propio perfil', async () => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !anonKey) throw new Error('faltan las credenciales de la base de pruebas: correr con e2e-local.mjs')
    const propio = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
    const { error: errorLogin } = await propio.auth.signInWithPassword({ email: socio.email, password: socio.password })
    expect(errorLogin).toBeNull()

    const { error } = await propio.from('profiles').update({ coach_access_enabled: true }).eq('id', socio.id)
    expect(error?.code, 'permission denied').toBe('42501')
    expect(await permisos(socio.id)).toEqual(antes)
  })

  test('código equivocado: lo dice, no activa nada y deja corregir', async () => {
    const { page } = socio
    await abrirCampo(page)
    await expect(campo(page)).toBeFocused()
    await expect(botonActivar(page), 'con el campo vacío no se puede enviar').toBeDisabled()

    await campo(page).fill('taiger24')
    await expect(campo(page), 'el campo escribe en mayúsculas').toHaveValue('TAIGER24')
    const respuesta = page.waitForResponse('**/api/coach/activate')
    await botonActivar(page).click()
    expect((await respuesta).status()).toBe(403)

    await expect(texto(page, 'Código incorrecto')).toBeVisible()
    await expect(campo(page), 'lo escrito no se borra').toHaveValue('TAIGER24')
    expect(await permisos(socio.id)).toEqual(antes)

    await campo(page).fill('T')
    await expect(texto(page, 'Código incorrecto'), 'el error se va al corregir').toHaveCount(0)
  })

  test('freno: al sexto intento en una hora ni el código correcto activa', async () => {
    // Vacío y con un tipo que no es texto también cuentan: el freno va antes de validar.
    const intentos: Array<[unknown, number]> = [
      [{ code: 'NADA1' }, 403], [{ code: 'NADA2' }, 403], [{ code: 'NADA3' }, 403],
      [{ code: '   ' }, 400], [{ code: 25 }, 400],
    ]
    for (const [data, status] of intentos) {
      expect((await activar(insistente.api, data)).status(), JSON.stringify(data)).toBe(status)
    }

    const sexto = await activar(insistente.api, { code: CODIGO })
    expect(sexto.status()).toBe(429)
    expect(await sexto.json()).toEqual({ error: 'Demasiados intentos. Intenta más tarde.' })
    expect(sexto.headers()['x-ratelimit-remaining']).toBe('0')
    expect((await permisos(insistente.id)).coach_access_enabled).toBe(false)
  })

  // BUG de la app (27-dic-2026): `CoachGatePage` muestra «Código incorrecto» ante CUALQUIER respuesta que no sea 2xx.
  // A quien se pasó de intentos y ahora escribe el código bueno le dice que está malo, en vez de que espere; lo mismo
  // con un 500. Quitar el fixme cuando la pantalla muestre el mensaje que ya manda la API.
  test.fixme('freno en pantalla: dice que espere, no que el código está malo', async () => {
    const { page } = insistente
    await abrirCampo(page)
    await campo(page).fill(CODIGO)
    await botonActivar(page).click()
    await expect(texto(page, /Demasiados intentos/)).toBeVisible()
    await expect(texto(page, 'Código incorrecto')).toHaveCount(0)
  })

  // Corre DESPUÉS del freno a propósito: que otra persona haya agotado sus intentos no puede dejar a este socio afuera.
  test('código correcto, en minúsculas y con espacios: abre el coach, sin regalar el plan Pro', async () => {
    const { page } = socio
    await abrirCampo(page)
    await campo(page).fill(` ${CODIGO.toLowerCase()} `)
    const respuesta = page.waitForResponse('**/api/coach/activate')
    await campo(page).press('Enter')
    expect((await respuesta).status()).toBe(200)

    // La pantalla se reemplaza sola, sin que el usuario recargue.
    await expect(texto(page, 'Bienvenido a tAIger+')).toBeVisible({ timeout: 20_000 })
    await expect(texto(page, 'Acceso por invitación.')).toHaveCount(0)
    expect(await permisos(socio.id), 'cambia solo el acceso al coach').toEqual({ ...antes, coach_access_enabled: true })
  })

  test('con acceso: queda abierto al volver, también en el progreso y su API', async () => {
    const { page } = socio
    await page.goto('/coach')
    await expect(texto(page, 'Bienvenido a tAIger+')).toBeVisible()
    await expect(botonAbrir(page)).toHaveCount(0)

    const progreso = page.waitForResponse('**/api/coach/progress')
    await page.goto('/coach/progreso')
    expect((await progreso).status()).toBe(200)
    await expect(page).toHaveURL(/\/coach\/progreso$/)

    expect((await permisos(insistente.id)).coach_access_enabled, 'la otra cuenta sigue sin acceso').toBe(false)
  })
})

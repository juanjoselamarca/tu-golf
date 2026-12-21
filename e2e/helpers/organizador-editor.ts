import { expect, type Page } from '@playwright/test'
import { canAccessSimple } from '../../src/golf/billing/entitlements'
import { TIER_RANK, type Feature, type Tier } from '../../src/golf/billing/plans'
import { NUEVES } from '../../src/golf/torneo/dos-formatos'

/**
 * Señal de que el editor del borrador (TournamentDraftEditor) terminó de cargar: la barra de pasos («Pasos para crear
 * el torneo») sólo existe dentro del editor (no en «¿Por dónde empezamos?» ni en «Cargando borrador...»). Fuente única
 * para los specs de organizar campeonato: antes cada uno esperaba un texto propio y se pusieron rojos juntos (#537).
 */
export async function esperarEditorDeBorrador(page: Page): Promise<void> {
  await expect(page.getByRole('navigation', { name: 'Pasos para crear el torneo' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/¿Por dónde empezamos\?/i)).toBeHidden()
}

export type PasoDelEditor = 'basico' | 'cancha' | 'como'

/** Salta a un paso del editor con la barra (diseño v4: Lo básico, Cancha, Cómo se juega). */
export async function irAlPaso(page: Page, paso: PasoDelEditor): Promise<void> {
  await page.getByTestId(`paso-${paso}`).click()
  await expect(pasoActivo(page, paso)).toHaveCount(1)
}

/** El paso activo: en crear la barra lo marca con aria-current="step"; en editar son pestañas (aria-selected). */
export function pasoActivo(page: Page, paso: PasoDelEditor) {
  return page.locator(`[data-testid="paso-${paso}"]:is([aria-current="step"], [aria-selected="true"])`)
}

/** Paso «Cancha»: 18 o 9 hoyos y, con 9, qué nueve (Front 9 · Out / Back 9 · In). */
export async function elegirHoyos(page: Page, hoyos: 18 | 9, nueve: string = NUEVES[1].jerga): Promise<void> {
  await page.getByRole('button', { name: `${hoyos} hoyos`, exact: true }).click()
  if (hoyos === 9) await page.getByRole('button', { name: nueve, exact: true }).click()
}

/** Paso «Cancha»: busca y elige la cancha (si ya hay una propuesta, la cambia). */
export async function elegirCanchaEnElPaso(page: Page, busqueda: string, opcion: RegExp = new RegExp(busqueda)): Promise<void> {
  const cambiar = page.getByRole('button', { name: /^Cambiar la cancha/ })
  if (await cambiar.isVisible()) await cambiar.click()
  await page.getByRole('textbox', { name: 'Buscar cancha' }).fill(busqueda)
  await page.locator('div[style*="cursor: pointer"]').filter({ hasText: opcion }).first().click()
  await expect(page.getByTestId('paso-cancha-club')).toBeVisible()
}

/**
 * /organizador/nuevo abre el editor al tiro, con un borrador nuevo o con el que quedó en blanco.
 * Crear borradores tiene rate limit de 10 por hora por usuario (en memoria por proceso): si se pasa, la pantalla
 * muestra las formas de empezar con ese error, y se reporta con su causa en vez de un timeout esperando el editor.
 */
export async function entrarAlEditorDesdeCero(page: Page): Promise<void> {
  await page.goto('/organizador/nuevo', { waitUntil: 'domcontentloaded' })
  expect(page.url(), 'No debería redirigir a /login con sesión válida').not.toContain('/login')
  const error = page.getByRole('main').getByRole('alert')
  await expect(page.getByRole('navigation', { name: 'Pasos para crear el torneo' }).or(error).first()).toBeVisible({ timeout: 25_000 })
  if (await page.getByText(/¿Por dónde empezamos\?/i).isVisible()) {
    throw new Error(`No se pudo crear el borrador: ${await error.first().innerText().catch(() => 'sin mensaje')}`)
  }
  await esperarEditorDeBorrador(page)
}

/** Desde el editor: plantillas, borradores y torneos previos. */
export async function abrirOtrasFormas(page: Page): Promise<void> {
  await page.getByTestId('nuevo-otras-formas').click()
  await expect(page.getByText(/¿Por dónde empezamos\?/i)).toBeVisible({ timeout: 15_000 })
}

/**
 * ¿El usuario e2e debe ver bloqueada `feature` (Neto de Match Play, asistente IA)? Se declara por env, no se infiere
 * de lo que muestre la pantalla: E2E_PAYWALL_ENABLED ('true' | 'false', el NEXT_PUBLIC_PAYWALL_ENABLED de la app
 * probada) y E2E_TEST_USER_TIER (el plan del usuario e2e). `e2e-local.mjs` declara ambas. La regla es la del runtime
 * (`canAccessSimple` → FEATURE_MIN_TIER), no una copia. Sin env no se sabe qué esperar y el test se salta con el motivo.
 */
export function proBloqueadoEsperado(feature: Feature): { bloqueado: boolean } | { skip: string } {
  const paywall = process.env.E2E_PAYWALL_ENABLED
  const tier = process.env.E2E_TEST_USER_TIER
  if (paywall !== 'true' && paywall !== 'false') {
    return { skip: "E2E_PAYWALL_ENABLED no declarado ('true' | 'false'): no se sabe si lo Pro debe estar bloqueado" }
  }
  if (!tier || !(tier in TIER_RANK)) {
    return { skip: `E2E_TEST_USER_TIER no declarado (${Object.keys(TIER_RANK).join(' | ')}): no se sabe el plan del usuario e2e` }
  }
  return { bloqueado: !canAccessSimple(tier as Tier, feature, paywall === 'true') }
}

export type HoyosDelEditor = '18 hoyos' | 'Hoyos 1-9' | 'Hoyos 10-18'

export interface TorneoPorElEditor {
  nombre: string
  /** Fecha (yyyy-mm-dd); si el campo ya trae una (segundo torneo de un evento), se respeta. */
  fecha: string
  formato: 'Stroke Play' | 'Stableford' | 'Match Play' | 'Best Ball' | 'Scramble' | 'Foursome'
  modo: 'Gross' | 'Neto'
  /** Match Play: «Dos equipos» (copa) con estos nombres. */
  equipos?: readonly [string, string]
  /** Sin copa: la primera categoría se renombra y el resto se agrega (en «Más opciones»). */
  categorias?: readonly string[]
  hoyos: HoyosDelEditor
  /** «Tú eliges, jugador por jugador» en «Más opciones» → Tees. */
  teeManual?: boolean
}

/** «Más opciones» del paso 3, abierto. */
export async function abrirMasOpciones(page: Page) {
  const mas = page.getByRole('main').locator('details', { has: page.getByText('Más opciones', { exact: true }) })
  if (!(await mas.evaluate((d) => (d as HTMLDetailsElement).open))) await mas.getByText('Más opciones', { exact: true }).click()
  return mas
}

/**
 * Llena «Nuevo torneo» en sus tres pasos como lo haría un organizador y lo deja listo para «Crear torneo» (no lo toca).
 * El formato se elige antes que los hoyos: el Back 9 solo se ofrece a los formatos que el motor juega desde el 10.
 */
export async function llenarTorneoPorElEditor(page: Page, t: TorneoPorElEditor): Promise<void> {
  await esperarEditorDeBorrador(page)
  await page.locator('#t-name').fill(t.nombre)
  if (!(await page.locator('#t-date').inputValue())) await page.locator('#t-date').fill(t.fecha)

  await irAlPaso(page, 'como')
  const formato = page.getByRole('radiogroup', { name: 'Formato' }).getByRole('radio', { name: t.formato, exact: true })
  // Con un formato ya elegido queda la tarjeta «<Formato> · Cambiar»: si no es el pedido, se abre la lista.
  await expect(page.getByRole('radiogroup', { name: 'Formato' })).toBeVisible()
  if (!(await formato.count())) await page.getByRole('button', { name: 'Cambiar formato' }).click()
  await formato.click()
  await expect(formato).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: t.modo, exact: true }).click()
  if (t.equipos) {
    await page.getByRole('radio', { name: 'Dos equipos', exact: true }).click()
    for (const [k, nombre] of t.equipos.entries()) await page.getByRole('textbox', { name: `Equipo ${k + 1}`, exact: true }).fill(nombre)
  }

  await irAlPaso(page, 'cancha')
  if (!(await page.getByTestId('paso-cancha-club').filter({ hasText: 'Leones' }).isVisible())) await elegirCanchaEnElPaso(page, 'Leones', /Los Leones/)
  if (t.hoyos === '18 hoyos') await elegirHoyos(page, 18)
  else await elegirHoyos(page, 9, t.hoyos === NUEVES[1].hoyos ? NUEVES[1].jerga : NUEVES[10].jerga)

  await irAlPaso(page, 'como')
  if (t.categorias?.length || t.teeManual) {
    const mas = await abrirMasOpciones(page)
    if (t.categorias?.length) {
      const nombres = mas.getByRole('textbox', { name: 'Nombre', exact: true })
      await nombres.first().fill(t.categorias[0])
      for (let k = 1; k < t.categorias.length; k++) {
        await mas.getByRole('button', { name: '+ Agregar categoría' }).click()
        await nombres.nth(k).fill(t.categorias[k])
      }
    }
    if (t.teeManual) {
      const manual = mas.locator('input[name="tee-mode"][value="manual"]')
      await expect(async () => {
        await mas.getByText('Tú eliges, jugador por jugador').click()
        expect(await manual.isChecked()).toBe(true)
      }).toPass({ timeout: 20_000 })
    }
  }
}

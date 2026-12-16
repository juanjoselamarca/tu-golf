import { expect, type Page } from '@playwright/test'
import { canAccessSimple } from '../../src/golf/billing/entitlements'
import { TIER_RANK, type Feature, type Tier } from '../../src/golf/billing/plans'

/**
 * Señal de que el editor del borrador (TournamentDraftEditor) terminó de cargar: la primera sección del formulario,
 * "Qué torneo", es un <h2> que sólo existe dentro del editor (no en el modal "¿Por dónde empezamos?" ni en
 * "Cargando borrador..."). Fuente única para los specs de organizar campeonato: antes cada uno esperaba el texto
 * "Configuración", que el editor dejó de mostrar, y los 4 se pusieron rojos juntos (#537).
 */
export async function esperarEditorDeBorrador(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: /^Qué torneo$/i })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText(/¿Por dónde empezamos\?/i)).toBeHidden()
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
  await expect(page.getByRole('heading', { name: /^Qué torneo$/i }).or(error).first()).toBeVisible({ timeout: 25_000 })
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

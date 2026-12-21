import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Browser, BrowserContext, Page } from '@playwright/test'
import { PROD_REF, projectRefDe } from '../../../scripts/lib/supabase-ref.mjs'

/**
 * Simulación del LB Open (jue 10-dic-2026, Los Leones) contra la BASE DE PRUEBAS. Todo lo que crea se marca con
 * PREFIJO (nombres de torneo) y PREFIJO_EMAIL (correos), y `limpiar()` borra solo eso. Nunca corre contra prod: la URL de
 * Supabase se verifica antes de crear el cliente admin.
 */
export const PREFIJO = 'SIM LB'
/** Correos `sim-lb-<clave>@golfersplus-test.local`: el dominio EXACTO de pruebas, porque el seed diario aborta con
 * cualquier cuenta fuera de él (un subdominio también cuenta como ajena). */
export const DOMINIO = 'golfersplus-test.local'
export const PREFIJO_EMAIL = 'sim-lb-'
export const esCuentaDeLaSimulacion = (email?: string | null): boolean =>
  !!email && email.startsWith(PREFIJO_EMAIL) && email.endsWith(`@${DOMINIO}`)
export const CLAVE = 'SimLB-2026!pruebas'
/** Raíz del repo principal aunque se corra desde un worktree (<repo>/.claude/worktrees/<slug>). */
const RAIZ = process.cwd().replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, '')
export const EVIDENCIA = join(RAIZ, '.claude', 'evidencia', 'simulacion-lb-open')

export function evidenciaDir(): string {
  // El worktree vive en <repo>/.claude/worktrees/<slug>; la evidencia va al repo principal (lo pidió el encargo).
  const dir = process.env.SIM_LB_EVIDENCIA || EVIDENCIA
  mkdirSync(dir, { recursive: true })
  return dir
}

/**
 * ¿Se puede correr acá? Solo contra la app LOCAL y la base de PRUEBAS. El workflow «E2E Trigger (admin)» corre
 * `npx playwright test` sin --project contra prod: ahí la simulación se salta (no crea cuentas ni ensucia el run).
 */
export function simulacionHabilitada(): boolean {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? ''
  const ref = projectRefDe(process.env.NEXT_PUBLIC_SUPABASE_URL)
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(base) && !!ref && ref !== PROD_REF
}

export function adminDePruebas(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const ref = projectRefDe(url)
  if (!url || !ref || ref === PROD_REF) throw new Error(`[sim-lb] la base no es la de pruebas: ${url}`)
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
}

/** Bitácora de la corrida: hallazgos, botones, errores de consola y HTTP por rol. Se vuelca a JSON y Markdown. */
export type Hallazgo = { sev: 'P0' | 'P1' | 'P2' | 'INFO'; rol: string; que: string; evidencia?: string; donde?: string }
export class Bitacora {
  hallazgos: Hallazgo[] = []
  botones: Array<{ ruta: string; boton: string; resultado: string; ok: boolean }> = []
  red: Array<{ rol: string; status: number; url: string }> = []
  consola: Array<{ rol: string; texto: string }> = []
  ux: Array<{ rol: string; medida: string; valor: string }> = []
  oraculo: Array<{ caso: string; esperado: string; ui: string; api: string; ok: boolean }> = []
  private dir = evidenciaDir()

  hallazgo(h: Hallazgo) {
    this.hallazgos.push(h)
    appendFileSync(join(this.dir, 'bitacora.log'), `[${h.sev}] ${h.rol}: ${h.que}${h.evidencia ? ` (${h.evidencia})` : ''}\n`)
  }
  log(texto: string) { appendFileSync(join(this.dir, 'bitacora.log'), `${new Date().toISOString().slice(11, 19)} ${texto}\n`) }

  /** Escucha consola, errores de página y respuestas 4xx/5xx de un contexto. */
  vigilar(ctx: BrowserContext, rol: string) {
    ctx.on('page', (p) => this.vigilarPagina(p, rol))
    for (const p of ctx.pages()) this.vigilarPagina(p, rol)
  }
  private vigilarPagina(p: Page, rol: string) {
    p.on('console', (m) => { if (m.type() === 'error') this.consola.push({ rol, texto: m.text().slice(0, 300) }) })
    p.on('pageerror', (e) => this.consola.push({ rol, texto: `pageerror: ${e.message.slice(0, 300)}` }))
    p.on('response', (r) => {
      const u = new URL(r.url())
      if (r.status() >= 400 && u.hostname === 'localhost') this.red.push({ rol, status: r.status(), url: `${r.request().method()} ${u.pathname}${u.search}` })
    })
  }

  volcar() {
    writeFileSync(join(this.dir, 'bitacora.json'), JSON.stringify(this, null, 2))
  }
}

/** Foto + árbol de accesibilidad (para leer la pantalla sin abrir la imagen). */
export async function foto(page: Page, nombre: string, arbol = true): Promise<string> {
  const dir = evidenciaDir()
  const ruta = join(dir, `${nombre}.png`)
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
  await page.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {})
  await page.screenshot({ path: ruta, fullPage: true }).catch(() => {})
  if (arbol) {
    const snap = await page.locator('body').ariaSnapshot({ timeout: 5_000 }).catch((e) => `(sin árbol: ${e})`)
    mkdirSync(join(dir, 'arbol'), { recursive: true })
    writeFileSync(join(dir, 'arbol', `${nombre}.txt`), `${page.url()}\n${snap}`)
  }
  return ruta
}

export async function login(page: Page, email: string, clave = CLAVE): Promise<void> {
  await page.goto('/login', { waitUntil: 'domcontentloaded' })
  await page.locator('input[type="email"]').first().fill(email)
  await page.locator('input[placeholder="Tu contraseña"]').first().fill(clave)
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45_000 }),
    page.locator('button[type="submit"]').first().click(),
  ])
}

export type Evento = { ryder: string; ph: string; portada: string; slugRyder: string; slugPh: string }

/** Un celular: 390×844, táctil, con la bitácora escuchando consola y red. */
export async function nuevoContexto(browser: Browser, b: Bitacora, rol: string, opts: { video?: boolean; oscuro?: boolean } = {}): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: opts.oscuro ? 'dark' : 'light',
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    ...(opts.video ? { recordVideo: { dir: `${process.env.SIM_LB_EVIDENCIA ?? '.'}/video-${rol}`, size: { width: 390, height: 844 } } } : {}),
  })
  // La app no sigue prefers-color-scheme: lee su preferencia guardada (layout.tsx, 'golfers-theme'). Sin esto las fotos
  // «oscuras» salían en claro.
  if (opts.oscuro) await ctx.addInitScript(() => { try { localStorage.setItem('golfers-theme', 'dark') } catch { /* sin storage */ } })
  b.vigilar(ctx, rol)
  return ctx
}


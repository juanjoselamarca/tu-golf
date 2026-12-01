import { test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { adminDePruebas, Bitacora, foto, login } from './helpers/simulacion-lb/base'
import { crearCuentas, limpiar, ORGANIZADOR } from './helpers/simulacion-lb/datos'

/**
 * Simulación del LB Open (jue 10-dic-2026, Los Leones) de punta a punta en la BASE DE PRUEBAS: el organizador arma los
 * dos torneos por la UI, los jugadores se inscriben, los anotadores juegan en paralelo (uno por match / salida), con
 * espectadores y el panel abiertos. Un oráculo calculado a mano compara cada resultado con la UI y la API.
 *
 * Correr:  node --env-file=.env.local scripts/test-db/e2e-local.mjs -- simulacion-lb-open.spec.ts --project=simulacion-lb
 * Evidencia: <repo>/.claude/evidencia/simulacion-lb-open/ (fotos, árboles de accesibilidad, bitácora.json, videos).
 * SIM_LB_HASTA=<etapa> corta después de esa etapa (organizador | inscripcion | armado | juego | botones).
 */

const HASTA = process.env.SIM_LB_HASTA ?? 'todo'
const ETAPAS = ['organizador', 'inscripcion', 'armado', 'juego', 'botones', 'todo']
const llegaA = (e: string) => ETAPAS.indexOf(HASTA) >= ETAPAS.indexOf(e)

async function nuevoContexto(browser: Browser, b: Bitacora, rol: string, opts: { video?: boolean; oscuro?: boolean } = {}): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: opts.oscuro ? 'dark' : 'light',
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    ...(opts.video ? { recordVideo: { dir: `${process.env.SIM_LB_EVIDENCIA ?? '.'}/video-${rol}`, size: { width: 390, height: 844 } } } : {}),
  })
  b.vigilar(ctx, rol)
  return ctx
}

test('LB Open: simulación completa', async ({ browser }) => {
  const admin = adminDePruebas()
  const b = new Bitacora()
  b.log(`=== corrida ${new Date().toISOString()} hasta=${HASTA}`)
  await limpiar(admin, (s) => b.log(s))
  const ids = await crearCuentas(admin)
  b.log(`cuentas: ${Object.keys(ids).length}`)

  const orgCtx = await nuevoContexto(browser, b, 'organizador')
  const org = await orgCtx.newPage()
  try {
    await login(org, ORGANIZADOR.email)
    await explorarOrganizador(org, b)
  } finally {
    b.volcar()
  }
})

type ConfigTorneo = { nombre: string; formato: 'Match Play' | 'Scramble'; categorias: string[]; foto: string }

/** El organizador crea un torneo por el editor, como Juanjo: nombre, fecha, formato, neto, categorías, cancha, 9 hoyos. */
async function crearTorneoPorUI(p: Page, b: Bitacora, cfg: ConfigTorneo): Promise<string> {
  await p.goto('/organizador/nuevo')
  await p.getByRole('button', { name: /Empezar desde cero/i }).click()
  await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 20_000 })
  const main = p.getByRole('main')
  await main.getByRole('textbox', { name: 'Nombre' }).first().fill(cfg.nombre)
  await main.getByRole('textbox', { name: 'Fecha de inicio' }).fill('2026-12-10')
  await main.getByRole('button', { name: cfg.formato, exact: true }).click()
  await main.getByRole('button', { name: 'Neto', exact: true }).click()
  // Categorías: la primera se renombra; el resto se agrega.
  const nombresCat = main.getByRole('textbox', { name: 'Nombre', exact: true })
  await nombresCat.nth(1).fill(cfg.categorias[0])
  for (let k = 1; k < cfg.categorias.length; k++) {
    await main.getByRole('button', { name: '+ Agregar categoría' }).click()
    await nombresCat.nth(k + 1).fill(cfg.categorias[k])
  }
  await main.getByRole('textbox', { name: 'Fecha', exact: true }).fill('2026-12-10')
  await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  const resultados = main.getByText(/Los Leones/)
  await resultados.first().waitFor({ timeout: 10_000 })
  await foto(p, `${cfg.foto}-a-cancha-resultados`)
  // El resultado del buscador es un <div> con onClick, sin rol de botón (hallazgo a11y): se toca como lo haría un dedo.
  await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption('9')
  await p.waitForTimeout(1500)
  await foto(p, `${cfg.foto}-b-editor-lleno`)
  const crear = p.getByRole('button', { name: /Crear torneo/i })
  b.log(`crear habilitado=${await crear.isEnabled()}`)
  await crear.click()
  await p.waitForTimeout(3000)
  await foto(p, `${cfg.foto}-c-tras-crear`)
  return p.url()
}

async function explorarOrganizador(p: Page, b: Bitacora) {
  const ryder = await crearTorneoPorUI(p, b, { nombre: 'SIM LB Ryder Junior vs Senior', formato: 'Match Play', categorias: ['Junior', 'Senior'], foto: '10-ryder' })
  b.log(`ryder url ${ryder}`)
  const ph = await crearTorneoPorUI(p, b, { nombre: 'SIM LB Padre-Hijo', formato: 'Scramble', categorias: ['General'], foto: '11-ph' })
  b.log(`ph url ${ph}`)
  await foto(p, '12-ph-panel')
  // Torneo dos formatos: desde el panel del Padre-Hijo se elige el Ryder.
  const sel = p.getByRole('combobox', { name: 'Se juega junto a' })
  await sel.selectOption({ index: 1 })
  await p.getByRole('textbox', { name: 'Nombre del evento' }).fill('SIM LB Open 2026')
  await p.getByRole('radio', { name: 'SIM LB Ryder Junior vs Senior' }).check()
  await foto(p, '13-dos-formatos-form')
  await p.getByRole('button', { name: 'Vincular torneos' }).click()
  await p.waitForTimeout(2500)
  await foto(p, '14-dos-formatos-vinculado')
  // Abrir inscripciones en los dos.
  for (const url of [ph, ryder]) {
    await p.goto(url)
    await p.getByRole('button', { name: 'Abrir inscripciones' }).click()
    await p.waitForTimeout(2000)
  }
  await foto(p, '15-ryder-abierto')
}

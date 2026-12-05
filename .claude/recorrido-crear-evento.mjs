// Fotos de «Evento de dos formatos» en Nuevo torneo (5-dic) a 390 px, claro y oscuro.
// Corre con: node --env-file=.env.local scripts/test-db/e2e-local.mjs [--sin-build] --comando -- node .claude/recorrido-crear-evento.mjs
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = `http://localhost:${process.env.E2E_PUERTO || 3000}`
const OUT = 'docs/evidencia/2026-12-05-crear-evento'
mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ headless: true })

for (const modo of ['oscuro', 'claro']) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL: BASE })
  if (modo === 'oscuro') await ctx.addInitScript(() => { try { localStorage.setItem('golfers-theme', 'dark') } catch {} })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message))
  const foto = async (nombre, completa = false) => {
    await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
    await p.waitForTimeout(2000)
    const f = `${OUT}/${nombre}-390-${modo}.png`
    await p.screenshot({ path: f, fullPage: completa })
    console.log('foto', f, p.url())
  }
  foto.elemento = async (loc, nombre) => {
    await p.waitForTimeout(1500)
    await loc.screenshot({ path: `${OUT}/${nombre}-390-${modo}.png` })
  }
  await p.goto('/login')
  await p.locator('input[type="email"]').first().fill('sim-lb-dd-org@golfersplus-test.local')
  await p.locator('input[placeholder="Tu contraseña"]').first().fill('SimLB-2026!pruebas')
  await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 }), p.locator('button[type="submit"]').first().click()])

  // Un torneo del organizador para hacer de «primero».
  await p.goto('/organizador')
  const href = await p.locator('a[href^="/organizador/"][href$="/jugadores"]').first().getAttribute('href', { timeout: 20000 })
  const slug = href.split('/')[2]

  // 1. Arranque: la opción y el nombre.
  await p.goto('/organizador/nuevo')
  // Justo al cargar puede haber dos copias un instante (transición de la navegación; ver BUGS_LB_OPEN): se espera a una.
  await p.getByTestId('nuevo-evento-dos-formatos').first().waitFor({ timeout: 20000 })
  await p.waitForFunction(() => document.querySelectorAll('[data-testid=nuevo-evento-dos-formatos]').length === 1, null, { timeout: 10000 })
  await foto('1-arranque-opcion', true)
  await p.getByTestId('nuevo-evento-dos-formatos').click()
  await p.getByTestId('nuevo-evento-nombre').fill('LB Open 2026')
  await foto('2-nombre-del-evento')
  await p.getByTestId('nuevo-evento-empezar').click()
  await p.waitForURL(/evento=/, { timeout: 20000 })
  await p.getByTestId('nuevo-evento-aviso').waitFor({ timeout: 20000 })
  await foto('3-torneo-1-de-2')

  // 2. Un primero que ya está en otro evento (de corridas anteriores): la pantalla lo dice.
  await p.goto(`/organizador/nuevo?evento=${encodeURIComponent('LB Open 2026')}&eventoCon=${slug}`)
  const problema = await p.getByTestId('nuevo-evento-problema').waitFor({ timeout: 20000 }).then(() => true, () => false)
  console.log('PROBLEMA con un primero ya unido:', problema ? (await p.getByTestId('nuevo-evento-problema').textContent()).slice(0, 80) : 'no (estaba libre)')
  if (problema) await foto('4-problema-ya-en-otro-evento')
  // Problema: el primero no existe → la pantalla lo dice (no abre un torneo suelto).
  await p.goto(`/organizador/nuevo?evento=${encodeURIComponent('LB Open 2026')}&eventoCon=no-existe-xyz`)
  await p.getByTestId('nuevo-evento-problema').waitFor({ timeout: 20000 })
  await foto('10-problema-no-encontrado')
  await flujoCompleto(p, foto)
  await ctx.close()
}
await browser.close()

/** Como Juanjo: evento → Ryder (torneo 1 de 2) → Padre-Hijo con la cancha y la fecha del Ryder → vinculados solos. */
async function flujoCompleto(p, foto) {
  const sufijo = Date.now().toString(36).slice(-4)
  const evento = `SIM Evento ${sufijo}`
  await p.goto('/organizador/nuevo')
  await p.getByTestId('nuevo-evento-dos-formatos').click()
  await p.getByTestId('nuevo-evento-nombre').fill(evento)
  await p.getByTestId('nuevo-evento-empezar').click()
  await p.getByTestId('nuevo-evento-aviso').waitFor({ timeout: 20000 })
  await p.getByRole('button', { name: /Empezar desde cero/i }).click()
  await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 20000 })
  let main = p.getByRole('main')
  await main.getByRole('textbox', { name: 'Nombre' }).first().fill(`${evento} Ryder`)
  await main.getByRole('textbox', { name: 'Fecha de inicio' }).fill('2026-12-10')
  await main.getByRole('button', { name: 'Match Play', exact: true }).click()
  await main.getByRole('button', { name: 'Neto', exact: true }).click()
  await main.getByRole('combobox', { name: '¿Cómo se juega?' }).selectOption({ label: 'Por equipos (copa)' })
  await main.getByRole('textbox', { name: 'Equipo 1', exact: true }).fill('Junior')
  await main.getByRole('textbox', { name: 'Equipo 2', exact: true }).fill('Senior')
  await main.getByRole('textbox', { name: 'Fecha', exact: true }).fill('2026-12-10')
  await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  await main.getByText(/Los Leones/).first().waitFor({ timeout: 10000 })
  await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption({ label: 'Hoyos 1-9' })
  await p.waitForTimeout(1500)
  await p.getByRole('button', { name: /Crear torneo/i }).click()
  await p.waitForURL(/eventoCon=/, { timeout: 30000 })
  await p.getByTestId('nuevo-evento-copiar-primero').waitFor({ timeout: 20000 })
  console.log('FLUJO tras crear el Ryder:', p.url())
  await foto('6-flujo-tras-crear-el-primero')
  const urlDelSegundo = p.url()
  const slugRyder = new URL(urlDelSegundo).searchParams.get('eventoCon')

  // Unión pendiente en el panel del Ryder (como si hubiera fallado): aviso + todo elegido.
  await p.goto(`/organizador/${slugRyder}/jugadores?paso=preparar`)
  await p.getByTestId('dos-formatos-sin-vinculo').waitFor({ timeout: 20000 })
  const candidato = await p.locator('select option:not([value=""])').first().getAttribute('value', { timeout: 5000 }).catch(() => null)
  console.log('FLUJO candidato para la unión pendiente:', candidato ?? 'ninguno libre')
  await p.goto(`/organizador/${slugRyder}/jugadores?paso=preparar&unirCon=${candidato ?? '00000000-0000-4000-8000-000000000000'}&evento=${encodeURIComponent(evento)}`)
  await p.getByTestId('dos-formatos-union-pendiente').waitFor({ timeout: 20000 })
  await p.waitForTimeout(2000)
  await foto.elemento(p.getByTestId('dos-formatos-sin-vinculo'), '11-panel-union-pendiente')
  await p.goto(urlDelSegundo)
  await p.getByTestId('nuevo-evento-copiar-primero').waitFor({ timeout: 20000 })

  await p.getByTestId('nuevo-evento-copiar-primero').click()
  await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 30000 })
  await p.waitForTimeout(2500)
  main = p.getByRole('main')
  const fecha = await main.getByRole('textbox', { name: 'Fecha de inicio' }).inputValue()
  const hoyos = await main.getByRole('combobox', { name: 'Hoyos' }).inputValue().catch(() => '?')
  const cancha = await main.getByText(/Los Leones/).count()
  console.log(`FLUJO segundo precargado: fecha=${fecha} hoyos=${hoyos} cancha_visible=${cancha}`)
  await foto('7-flujo-segundo-precargado', true)
  await main.getByRole('textbox', { name: 'Nombre' }).first().fill(`${evento} Padre-Hijo`)
  await main.getByRole('button', { name: 'Scramble', exact: true }).click()
  await main.getByRole('button', { name: 'Neto', exact: true }).click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption({ label: 'Hoyos 10-18' })
  await p.waitForTimeout(1500)
  await p.getByRole('button', { name: /Crear torneo/i }).click()
  await p.waitForURL((u) => /^\/organizador\/[^/]+\/jugadores/.test(u.pathname), { timeout: 30000 })
  console.log('FLUJO tras crear el Padre-Hijo:', p.url())
  await p.goto(p.url().split('?')[0] + '?paso=preparar')
  await p.waitForTimeout(3000)
  const vinculado = await p.getByText(evento).count()
  const ryderAlLado = await p.getByText(/Ryder/).count()
  console.log(`FLUJO panel del Padre-Hijo: nombre_del_evento_visible=${vinculado} ryder_visible=${ryderAlLado}`)
  await foto('8-flujo-panel-vinculado', true)
  await p.goto('/organizador')
  const enMisTorneos = await p.getByTestId('mis-torneos-evento').filter({ hasText: evento }).first().waitFor({ timeout: 20000 }).then(() => true, () => false)
  console.log(`FLUJO evento en Mis Torneos: ${enMisTorneos}`)
  if (enMisTorneos) await p.getByTestId('mis-torneos-evento').filter({ hasText: evento }).first().scrollIntoViewIfNeeded()
  await foto('9-flujo-mis-torneos')

  // Volver atrás tras crear el segundo: el evento ya está armado.
  await p.goto(urlDelSegundo)
  await p.getByTestId('nuevo-evento-problema').waitFor({ timeout: 20000 })
  console.log('FLUJO volver atrás:', (await p.getByTestId('nuevo-evento-problema').textContent()).slice(0, 80))
  await foto('12-volver-atras-ya-armado')
}

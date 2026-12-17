import { test, expect, type Browser, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto, type Jugador } from './helpers/torneo-por-grupos'
import { JUNIORS, SENIORS } from './helpers/simulacion-lb/datos'

/**
 * Capturas del panel v4 antes de iniciar (pantallas 4, 8 y 10 del diseño del 17-dic) a 390 px, claro y oscuro, al lado
 * del mockup. No prueba nada que no pruebe otro spec: deja la evidencia para la revisión visual. Solo contra la app
 * local y la base de pruebas (`scripts/test-db/e2e-local.mjs`).
 */
const DIR = join(process.cwd(), '.claude', 'capturas-pr2')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4')
const torneos: string[] = []
test.afterAll(async () => { await limpiarTorneos(torneos) })

const TEMAS = ['claro', 'oscuro'] as const
type Tema = typeof TEMAS[number]

async function telefono(browser: Browser, baseURL: string | undefined, tema: Tema): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

const matches = (n: number) => Array.from({ length: n }, (_, i) => ({
  nombre: `Match ${i + 1}`,
  jugadores: [
    { nombre: JUNIORS[i].nombre, indice: JUNIORS[i].indice ?? 20, lado: 0 as const },
    { nombre: SENIORS[i].nombre, indice: SENIORS[i].indice ?? 20, lado: 1 as const },
  ] satisfies Jugador[],
}))

test('panel v4: fotos 390 px claro y oscuro de las pantallas 4, 8 y 10', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  mkdirSync(DIR, { recursive: true })
  const org = await getTestUserId()
  const sembrar = (nombre: string) => sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-panel-v4', nombre, formato: 'match_play', lados: ['Junior', 'Senior'], grupos: matches(6),
  })
  // 4: inscripción abierta, 12 de 16. 8: cupo lleno, 12 de 12. 10: torneo de un evento (la lista la arma el comité).
  const abierta = await sembrar('Copa Navidad Ryder')
  await sinError('cupo 16', adminClient().from('tournaments').update({ max_players: 16 }).eq('id', abierta.tournamentId).select('id'))
  const cerrada = await sembrar('Copa Navidad Ryder')
  await sinError('cupo 12', adminClient().from('tournaments').update({ max_players: 12 }).eq('id', cerrada.tournamentId).select('id'))
  const ryder = await sembrar('LB Open 2026 Ryder')
  const ph = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-panel-v4', nombre: 'LB Open 2026 Padre e Hijo', formato: 'scramble', hoyoInicio: 10,
    grupos: [{ nombre: 'Pareja 1', jugadores: [{ nombre: JUNIORS[0].nombre, indice: 20 }, { nombre: SENIORS[0].nombre, indice: 10 }] }],
  })
  await sinError('evento', adminClient().from('torneos_dos_formatos').insert({
    slug: `e2e-panel-v4-${sufijo()}`, nombre: 'LB Open 2026', organizer_id: org, torneo_primero: ryder.tournamentId, torneo_segundo: ph.tournamentId,
  }).select('id'))

  for (const [n, s] of [['04', abierta], ['08', cerrada], ['10', ryder]] as const) {
    copyFileSync(join(MOCKUP, `v4-${n}.png`), join(DIR, `${n}-mockup.png`))
    for (const tema of TEMAS) {
      const p = await telefono(browser, baseURL, tema)
      await p.goto(`/organizador/${s.slug}/jugadores`)
      await expect(p.getByTestId('panel-para-jugar').getByText(/\d+ de \d+/)).toBeVisible({ timeout: 30_000 })
      await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
      await p.waitForTimeout(900)
      await p.screenshot({ path: join(DIR, `${n}-${tema}.png`) })
      await p.screenshot({ path: join(DIR, `${n}-${tema}-entera.png`), fullPage: true })
      await p.context().close()
    }
  }
})

import { test, expect, type Browser, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto, type Jugador } from './helpers/torneo-por-grupos'

/**
 * Capturas de la invitación pública v4 (pantalla 5 del diseño del 17-dic) a 390 px, claro y oscuro, al lado del mockup,
 * y de cada estado de hoy (cerrada, completa, ya inscrito, sin índice, sin sesión, comité y error de red). El torneo es
 * real (base de pruebas); los estados se fuerzan editando la respuesta real de join-info en el navegador. No prueba
 * nada que no prueben los unitarios: deja la evidencia para la revisión visual. Solo con `scripts/test-db/e2e-local.mjs`.
 */
const DIR = join(process.cwd(), '.claude', 'capturas-invitacion-v4')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4', 'v4-05.png')
const torneos: string[] = []
test.afterAll(async () => { await limpiarTorneos(torneos) })

const TEMAS = ['claro', 'oscuro'] as const
type Tema = typeof TEMAS[number]
type Cuerpo = Record<string, unknown> & { tournament: Record<string, unknown>; capacity: Record<string, unknown> }

async function telefono(browser: Browser, baseURL: string | undefined, tema: Tema, conSesion: boolean, alto = 844): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: alto }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: conSesion ? 'e2e/.auth/user.json' : { cookies: [], origins: [] },
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

const matches = (n: number) => Array.from({ length: n }, (_, i) => ({
  nombre: `Match ${i + 1}`,
  jugadores: [
    { nombre: `Jugador ${2 * i + 1}`, indice: 8 + i, lado: 0 as const },
    { nombre: `Jugador ${2 * i + 2}`, indice: 12 + i, lado: 1 as const },
  ] satisfies Jugador[],
}))

function proximoSabado(): string {
  const hoy = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }) + 'T12:00:00Z')
  hoy.setUTCDate(hoy.getUTCDate() + (((6 - hoy.getUTCDay()) + 7) % 7 || 7))
  return hoy.toISOString().slice(0, 10)
}

/** Cada estado: si va con sesión, qué espera ver y cómo se cambia la respuesta real (null = sin cambios; 'abortar' = sin red). */
const ESTADOS: Array<{ n: string; sesion: boolean; ve: RegExp; cambio: ((c: Cuerpo) => void) | null | 'abortar'; tocar?: 'inscribirme' | 'invitado'; alto?: number }> = [
  // El usuario e2e no tiene índice en la base de pruebas: para la pantalla 5 se le pone uno (si no, ve «Necesitas tu índice»).
  { n: '05', sesion: true, ve: /^Inscribirme$/, cambio: (c) => { (c.profile as Record<string, unknown>).indice = 12.4 } },
  { n: '05-sin-cupo-ni-equipos', sesion: true, ve: /^Inscribirme$/, cambio: (c) => {
    (c.profile as Record<string, unknown>).indice = 12.4
    c.capacity = { full: false, maxPlayers: null, approved: 8 }
    c.invitacion = { equipos: null }
    c.tournament.hole_count = 18
    c.tournament.formato_juego = 'stroke_play'
  } },
  { n: 'cerrada', sesion: true, ve: /cerrad/i, cambio: (c) => { c.tournament.date_start = '2020-01-04' } },
  { n: 'completo', sesion: true, ve: /Torneo completo/, cambio: (c) => { c.capacity = { full: true, maxPlayers: 12, approved: 12 } } },
  { n: 'ya-inscrito', sesion: true, ve: /Ya estás inscrito/, cambio: (c) => { c.alreadyRegistered = true } },
  { n: 'sin-indice', sesion: true, ve: /Necesitas tu índice/, cambio: (c) => { (c.profile as Record<string, unknown>).indice = null } },
  { n: 'comite', sesion: true, ve: /comité/, cambio: (c) => { c.comite = { portada: null } } },
  { n: 'sin-sesion-invitado', sesion: false, ve: /invitado/i, cambio: null },
  // Tocar «Inscribirme» y que el servidor responda con error: el aviso va dentro del pie, sobre el botón, a la vista.
  { n: 'error-tras-inscribirme', sesion: true, ve: /^Inscribirme$/, tocar: 'inscribirme', cambio: (c) => { (c.profile as Record<string, unknown>).indice = 12.4 } },
  // Invitado sin sesión en un teléfono chico (667 px): tras tocar su botón, el error se ve sin hacer scroll.
  { n: 'error-invitado-667', sesion: false, ve: /Inscribirme como invitado/, tocar: 'invitado', alto: 667, cambio: null },
  { n: 'error-de-red', sesion: true, ve: /No pudimos cargar el torneo/, cambio: 'abortar' },
]

const ERROR_FORZADO = 'El torneo se llenó mientras te inscribías.'
const SIN_PIE = new Set(['cerrada', 'completo', 'ya-inscrito', 'sin-indice', 'comite', 'sin-sesion-invitado'])

test('invitación v4: fotos 390 px claro y oscuro de la pantalla 5 y de cada estado', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  mkdirSync(DIR, { recursive: true })
  copyFileSync(MOCKUP, join(DIR, '05-mockup.png'))
  const org = await getTestUserId()
  const admin = adminClient()
  const s = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-invitacion-v4', nombre: 'LB Ryder Cup 2026', formato: 'match_play',
    lados: ['Team Jr.', 'Team Sr.'], grupos: matches(4),
  })
  // 9 hoyos desde el 1, como el mockup: «C.G. Los Leones · Front 9».
  await sinError('fecha y cupo', admin.from('tournaments').update({ date_start: proximoSabado(), max_players: 12, status: 'open', hole_count: 9, hoyo_inicio: 1 }).eq('id', s.tournamentId).select('id'))
  await sinError('sin matches', admin.from('tournament_groups').delete().eq('tournament_id', s.tournamentId).select('id'))
  // El usuario e2e no está inscrito en su propio torneo: así se ve «Inscribirme».
  await sinError('sin el usuario', admin.from('players').delete().eq('tournament_id', s.tournamentId).eq('user_id', org).select('id'))

  for (const e of ESTADOS) {
    for (const tema of TEMAS) {
      const p = await telefono(browser, baseURL, tema, e.sesion, e.alto)
      if (e.cambio === 'abortar') {
        await p.route('**/api/torneos/*/join-info', (r) => r.abort('internetdisconnected'))
      } else if (e.cambio) {
        const cambio = e.cambio
        await p.route('**/api/torneos/*/join-info', async (r) => {
          const res = await r.fetch()
          const cuerpo = (await res.json()) as Cuerpo
          cambio(cuerpo)
          await r.fulfill({ response: res, json: cuerpo })
        })
      }
      if (e.tocar === 'inscribirme') {
        await p.route('**/api/torneos/*/inscribirse', (r) => r.fulfill({
          status: 409, json: { error: 'capacity_full', message: ERROR_FORZADO },
        }))
      } else if (e.tocar === 'invitado') {
        await p.route('**/api/torneos/*/guest-join', (r) => r.fulfill({
          status: 409, json: { error: 'capacity_full', message: ERROR_FORZADO },
        }))
      }
      await p.goto(`/torneo/${s.slug}/unirse`)
      await expect(p.getByText(e.ve).first()).toBeVisible({ timeout: 30_000 })
      await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
      if (e.n === '05') await expect(p.getByText('C.G. Los Leones · Front 9')).toBeVisible()
      if (e.tocar) {
        if (e.tocar === 'invitado') {
          await p.getByLabel(/Tu nombre/).fill('Invitada Prueba')
          await p.getByRole('button', { name: 'Inscribirme como invitado' }).click()
        } else {
          await p.getByRole('button', { name: 'Inscribirme' }).click()
        }
        const alerta = p.getByRole('alert').filter({ hasText: ERROR_FORZADO })
        await expect(alerta).toHaveCount(1)
        if (e.tocar === 'inscribirme') await expect(p.getByTestId('pie-inscripcion').getByRole('alert')).toHaveCount(1)
        // A la vista sin hacer scroll: entera en el viewport y no tapada (el punto central es la alerta misma).
        await expect(alerta).toBeInViewport({ ratio: 1 })
        const tapada = await alerta.evaluate((el) => {
          const r = el.getBoundingClientRect()
          const arriba = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return !(arriba && el.contains(arriba))
        })
        expect(tapada).toBe(false)
      }
      await p.waitForTimeout(700)
      await p.screenshot({ path: join(DIR, `${e.n}-${tema}.png`) })
      if (e.n.startsWith('05') || e.n === 'sin-sesion-invitado') await p.screenshot({ path: join(DIR, `${e.n}-${tema}-entera.png`), fullPage: true })
      // Estados sin pie: con scroll al final, lo último queda sobre la barra y el botón «Jugar».
      if (SIN_PIE.has(e.n)) {
        await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
        await p.waitForTimeout(400)
        await p.screenshot({ path: join(DIR, `${e.n}-${tema}-final.png`) })
      }
      await p.context().close()
    }
  }
})

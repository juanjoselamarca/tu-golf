import { test, expect, type Browser, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_COURSE_ID, adminClient, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto, type Jugador } from './helpers/torneo-por-grupos'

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

/** `n` matches de la copa con «Jugador 1», «Jugador 2»…: los impares del lado A, los pares del B. */
const matches = (n: number) => Array.from({ length: n }, (_, i) => ({
  nombre: `Match ${i + 1}`,
  jugadores: [
    { nombre: `Jugador ${2 * i + 1}`, indice: 8 + i, lado: 0 as const },
    { nombre: `Jugador ${2 * i + 2}`, indice: 12 + i, lado: 1 as const },
  ] satisfies Jugador[],
}))

/** El próximo sábado (AAAA-MM-DD, hora de Chile): el torneo de los mockups se juega un sábado. */
function proximoSabado(): string {
  const hoy = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }) + 'T12:00:00Z')
  hoy.setUTCDate(hoy.getUTCDate() + (((6 - hoy.getUTCDay()) + 7) % 7 || 7))
  return hoy.toISOString().slice(0, 10)
}

test('panel v4: fotos 390 px claro y oscuro de las pantallas 4, 8 y 10', async ({ browser, baseURL }) => {
  test.setTimeout(300_000)
  mkdirSync(DIR, { recursive: true })
  const org = await getTestUserId()
  const admin = adminClient()
  const fecha = proximoSabado()
  const sembrar = async (cupo: number | null, matchesArmados: number) => {
    const s = await sembrarTorneoAbierto({
      organizerId: org, registro: torneos, slugPrefijo: 'e2e-panel-v4', nombre: 'LB Ryder Cup 2026', formato: 'match_play',
      lados: ['Team Jr.', 'Team Sr.'], grupos: matches(matchesArmados),
    })
    await sinError('fecha y cupo', admin.from('tournaments').update({ date_start: fecha, max_players: cupo }).eq('id', s.tournamentId).select('id'))
    return s
  }
  /** Inscritos sin match (la inscripción todavía no cierra): se siembran en matches y se deshacen los matches. */
  const sinMatches = async (s: { tournamentId: string }) => {
    await sinError('sin matches', admin.from('tournament_groups').delete().eq('tournament_id', s.tournamentId).select('id'))
  }

  // 04: inscripción abierta, 8 de 12, sin matches armados.
  const abierta = await sembrar(12, 4)
  await sinMatches(abierta)

  // 08: cerrada, 12 de 12; matches con hora 08:30…09:20 y anotador; Jugador 7 sin tee (los demás con el blanco).
  const cerrada = await sembrar(12, 6)
  const grupos = await sinError('grupos', admin.from('tournament_groups').select('id, sort_order').eq('tournament_id', cerrada.tournamentId).order('sort_order')) as Array<{ id: string; sort_order: number }>
  for (const g of grupos) {
    const min = 30 + 10 * g.sort_order
    const hora = `${String(8 + Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
    await sinError('hora y anotador', admin.from('tournament_groups').update({ tee_time: `${fecha}T${hora}:00-03:00`, anotador_user_id: org }).eq('id', g.id).select('id'))
  }
  const blanco = await sinError('tee blanco', admin.from('course_tees').select('id').eq('course_id', DEFAULT_COURSE_ID).eq('nombre', 'blanco').eq('genero', 'M').limit(1).single()) as { id: string }
  await sinError('sin tee global', admin.from('tournaments').update({ tees: null }).eq('id', cerrada.tournamentId).select('id'))
  await sinError('tee de cada uno', admin.from('players').update({ tee_id: blanco.id }).eq('tournament_id', cerrada.tournamentId).neq('player_name', 'Jugador 7').select('id'))

  // 10: lista del comité (torneo de un evento), 12 inscritos, sin matches armados.
  const ryder = await sembrar(null, 6)
  await sinMatches(ryder)
  const ph = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-panel-v4', nombre: 'LB Open 2026 Padre e Hijo', formato: 'scramble', hoyoInicio: 10,
    grupos: [{ nombre: 'Pareja 1', jugadores: [{ nombre: 'Jugador 1', indice: 20 }, { nombre: 'Jugador 2', indice: 10 }] }],
  })
  await sinError('evento', admin.from('torneos_dos_formatos').insert({
    slug: `e2e-panel-v4-${sufijo()}`, nombre: 'LB Open 2026', organizer_id: org, torneo_primero: ryder.tournamentId, torneo_segundo: ph.tournamentId,
  }).select('id'))

  // Borrador sin inscritos de stroke play individual (sin mockup: la revisión pidió ver el caso vacío), solo en claro.
  const vacio = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-panel-v4', nombre: 'Medal de los sábados', formato: 'match_play', grupos: [],
  })
  await sinError('borrador stroke play', admin.from('tournaments').update({
    format: 'stroke_play', formato_juego: 'stroke_play', status: 'draft', date_start: fecha, max_players: null,
  }).eq('id', vacio.tournamentId).select('id'))

  // Nombres largos (sin mockup): equipos y un jugador sin tee con nombre completo, para ver que todo queda en una línea.
  const largos = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-panel-v4', nombre: 'Copa Interclubes Los Leones contra Prince of Wales', formato: 'match_play',
    lados: ['Club de Golf Los Leones', 'Prince of Wales Country Club'], grupos: matches(6),
  })
  await sinError('fecha largos', admin.from('tournaments').update({ date_start: fecha, max_players: 12, tees: null }).eq('id', largos.tournamentId).select('id'))
  await sinError('nombre largo', admin.from('players').update({ player_name: 'Juan Ignacio Fernández Concha' }).eq('tournament_id', largos.tournamentId).eq('player_name', 'Jugador 7').select('id'))
  await sinError('tee de los demás', admin.from('players').update({ tee_id: blanco.id }).eq('tournament_id', largos.tournamentId).neq('player_name', 'Juan Ignacio Fernández Concha').select('id'))

  const sinMockup = new Set(['borrador-vacio', 'nombres-largos'])
  const fotos = [['04', abierta, TEMAS], ['08', cerrada, TEMAS], ['10', ryder, TEMAS], ['borrador-vacio', vacio, TEMAS], ['nombres-largos', largos, ['claro']]] as const
  for (const [n, s, temas] of fotos) {
    if (!sinMockup.has(n)) copyFileSync(join(MOCKUP, `v4-${n}.png`), join(DIR, `${n}-mockup.png`))
    for (const tema of temas) {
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

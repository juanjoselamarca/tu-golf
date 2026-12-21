import { test, expect, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo,
  type Sembrado, type TarjetaDelGrupo,
} from './helpers/torneo-por-grupos'
import { irAPaso } from './helpers/simulacion-lb/comun'

/**
 * Cerrar un torneo que juega con una tarjeta por grupo, en los dos formatos del LB Open (jue 10-dic-2026):
 * Ryder (match play neto a 9 hoyos, un match por grupo de 2) y Padre-Hijo (scramble neto de parejas a 9 hoyos).
 *
 * Después del último match el comité cierra el torneo: los resultados quedan definitivos y nadie puede corregir un
 * golpe. En estos torneos se anota en la tarjeta del grupo (ronda libre), no en las tarjetas `rounds` del inscrito:
 * `/api/game` rechaza `finalize_round` con 409 `torneo_por_grupos` (LB-11), así que esas `rounds` siguen «en juego»
 * hasta el cierre. Por eso el panel decide si se puede cerrar mirando las tarjetas de grupo (`ultimaRondaCerrada`);
 * cuando miraba las `rounds`, «Cerrar torneo» no aparecía nunca (simulación LB Open, 02-dic). Este spec comprueba,
 * sobre torneos iniciados desde el panel:
 *  - que con un grupo todavía en juego el panel NO ofrezca «Cerrar torneo», y que con todos terminados sí;
 *  - que el cierre hecho con ese botón y su confirmación cierre las `rounds` y el torneo, que las tarjetas de grupo
 *    sigan finalizadas con sus golpes intactos, y que después `/api/game` no acepte un golpe;
 *  - que el panel cerrado ofrezca «Reabrir torneo» y «Ver leaderboard», y ya no el scoring.
 *
 * Todos los jugadores son invitados sin cuenta: así el cierre no escribe nada en el historial del usuario de prueba.
 * El organizador es el usuario de prueba. Todo lo creado cuelga del torneo y se borra en afterAll.
 */

test.describe.configure({ mode: 'serial' })

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => {
  testUserId = await getTestUserId()
})

test.afterAll(async () => {
  await limpiarTorneos(torneos)
})

/** Los Leones, ida (hoyos 1-9): par 4 4 4 5 3 4 3 4 5. Golpes de una vuelta completa, alrededor del par. */
const VUELTA_A = { 1: 4, 2: 5, 3: 4, 4: 5, 5: 3, 6: 4, 7: 3, 8: 5, 9: 5 }
const VUELTA_B = { 1: 5, 2: 5, 3: 5, 4: 6, 5: 4, 6: 5, 7: 4, 8: 5, 9: 6 }
/** Como vuelve de la base (JSONB): las llaves del hoyo son texto. */
const comoJson = (v: Record<number, number>) => Object.fromEntries(Object.entries(v).map(([k, x]) => [String(k), x]))

/**
 * Deja cada grupo con sus 9 hoyos anotados y la tarjeta finalizada, como queda cuando el anotador aprieta
 * «Finalizar» en el último hoyo. En el scramble los golpes van en el equipo (la pareja juega una bola).
 */
async function terminarLosGrupos(tarjetas: TarjetaDelGrupo[], formato: 'match_play' | 'scramble') {
  const admin = adminClient()
  for (const t of tarjetas) {
    if (formato === 'scramble') {
      await sinError('golpes de la pareja', admin.from('ronda_equipos').update({ scores: VUELTA_A }).eq('ronda_id', t.rondaId).select('id'))
    } else {
      const [a, b] = t.jugadores
      await sinError('golpes A', admin.from('ronda_libre_jugadores').update({ scores: VUELTA_A }).eq('ronda_id', t.rondaId).eq('nombre', a.nombre))
      await sinError('golpes B', admin.from('ronda_libre_jugadores').update({ scores: VUELTA_B }).eq('ronda_id', t.rondaId).eq('nombre', b.nombre))
    }
    await sinError('finalizar tarjeta', admin.from('rondas_libres').update({ estado: 'finalizada' }).eq('id', t.rondaId))
  }
}

async function estadoDelTorneo(tournamentId: string) {
  const admin = adminClient()
  const t = await sinError('torneo', admin.from('tournaments').select('status').eq('id', tournamentId).single()) as { status: string }
  const rounds = await sinError('rounds', admin.from('rounds').select('status').eq('tournament_id', tournamentId)) as Array<{ status: string }>
  const tarjetas = await tarjetasDelTorneo(tournamentId)
  return { torneo: t.status, rounds: rounds.map(r => r.status), tarjetas: tarjetas.map(x => x.estado) }
}

const AVISO_FALTAN = 'Cuando se cierren todas las tarjetas, aquí cierras el torneo.'
const AVISO_LISTO = 'Todas las tarjetas están cerradas: ya puedes cerrar el torneo.'

/**
 * Abre el panel en juego y espera a que haya leído si las tarjetas de grupo están cerradas (la consulta de
 * `ultimaRondaCerrada`): sin esa espera, «no hay botón» pasaría en vacío antes de que el panel decida.
 */
async function abrirPanelEnJuego(page: Page, s: Sembrado, nombre: string) {
  const leyoElCierre = page.waitForResponse(
    r => r.url().includes('/rest/v1/tournament_groups') && decodeURIComponent(r.url()).includes('rondas_libres(estado)'),
    { timeout: 30_000 },
  )
  await page.goto(`/organizador/${s.slug}/jugadores`)
  expect(page.url()).not.toContain('/login')
  await expect(page.getByRole('heading', { level: 1, name: nombre, exact: true })).toBeVisible({ timeout: 30_000 })
  // En juego, el panel abre en su pestaña «En juego».
  await expect(page.getByRole('tab', { name: 'En juego', exact: true })).toHaveAttribute('aria-selected', 'true', { timeout: 15_000 })
  expect((await leyoElCierre).status()).toBe(200)
}

/** Con un grupo todavía en juego: el panel explica qué falta y no deja cerrar. */
async function verQueNoSePuedeCerrar(page: Page, s: Sembrado, nombre: string, abierta: string) {
  await abrirPanelEnJuego(page, s, nombre)
  await irAPaso(page, 'Cierre')
  // Cierre lista las tarjetas que faltan (TarjetasPorFinalizar, 10-dic): solo la abierta, con «Ir a En juego».
  const faltan = page.getByRole('tabpanel').getByRole('region', { name: 'Queda 1 tarjeta abierta' })
  await expect(faltan).toBeVisible({ timeout: 15_000 })
  await expect(faltan.getByRole('listitem')).toHaveCount(1)
  await expect(faltan.getByRole('listitem')).toContainText(abierta)
  await expect(faltan.getByRole('button', { name: 'Ir a En juego' })).toBeVisible()
  await expect(page.getByRole('tabpanel').getByText(AVISO_FALTAN)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ver scoring' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cerrar torneo', exact: true })).toHaveCount(0)
}

/** «Cerrar torneo» del panel con su confirmación, como lo hace el comité; espera el panel cerrado. */
async function cerrarDesdeElPanel(page: Page, s: Sembrado, nombre: string) {
  await abrirPanelEnJuego(page, s, nombre)
  await irAPaso(page, 'Cierre')
  await expect(page.getByRole('tabpanel').getByText(AVISO_LISTO)).toBeVisible({ timeout: 15_000 })
  const cerrar = page.getByRole('button', { name: 'Cerrar torneo', exact: true })
  await expect(cerrar).toBeVisible()
  await cerrar.click()
  const dialogo = page.getByRole('dialog')
  await expect(dialogo.getByText('Los resultados serán definitivos')).toBeVisible()
  const cierre = page.waitForResponse(r => r.url().includes('/api/game') && r.request().method() === 'POST')
  await dialogo.getByRole('button', { name: 'Cerrar torneo', exact: true }).click()
  expect((await cierre).status()).toBe(200)
  await expect(page.getByRole('button', { name: 'Reabrir torneo', exact: true })).toBeVisible({ timeout: 30_000 })
}

/** Lo que el panel cerrado ofrece: reabrir y ver el leaderboard; ya no se anota ni se inicia nada. */
async function verPanelCerrado(page: Page, s: Sembrado, nombre: string) {
  await page.goto(`/organizador/${s.slug}/jugadores`)
  expect(page.url()).not.toContain('/login')
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(nombre) })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByRole('button', { name: 'Reabrir torneo' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ver leaderboard' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ver scoring' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cerrar torneo' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Iniciar torneo/ })).toHaveCount(0)
}

/**
 * Un golpe después del cierre no entra por /api/game: el torneo cerrado ya no acepta scores (409
 * `tournament_inactive`; en juego el rechazo era otro, `torneo_por_grupos`). `hole_scores` vacío es solo red de
 * seguridad: en un torneo por grupos nadie escribe ahí.
 */
async function golpeTrasElCierreRechazado(page: Page, s: Sembrado) {
  const admin = adminClient()
  const rounds = await sinError('rounds', admin.from('rounds').select('id').eq('tournament_id', s.tournamentId)) as Array<{ id: string }>
  expect(rounds.length).toBeGreaterThan(0)
  const res = await page.request.post('/api/game', {
    data: { action: 'upsert_score', tournament_id: s.tournamentId, round_id: rounds[0].id, hole_number: 1, strokes: 2 },
  })
  expect(res.status(), await res.text()).toBe(409)
  expect(((await res.json()) as { code?: string }).code).toBe('tournament_inactive')
  const golpes = await sinError('hole_scores', admin.from('hole_scores').select('id').in('round_id', rounds.map(r => r.id))) as unknown[]
  expect(golpes).toEqual([])
}

// ────────────────────────────────────────────────────────────────────────────
// Ryder: match play neto a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('Cerrar torneo — match play neto a 9 hoyos (Ryder)', () => {
  let s: Sembrado
  const NOMBRE = 'E2E Ryder cierre'

  test('se inicia desde el panel; con un match todavía en juego el panel no deja cerrar', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-cerrar',
      nombre: NOMBRE,
      formato: 'match_play',
      grupos: [
        { nombre: 'Match 1', jugadores: [{ nombre: 'E2E Junior Uno', indice: 4 }, { nombre: 'E2E Senior Uno', indice: 14 }] },
        { nombre: 'Match 2', jugadores: [{ nombre: 'E2E Junior Dos', indice: 9.5 }, { nombre: 'E2E Senior Dos', indice: 21.3 }] },
      ],
    })
    await iniciarDesdeElPanel(page, s, 4)
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    expect(tarjetas).toHaveLength(2)
    await terminarLosGrupos(tarjetas.slice(0, 1), 'match_play')
    expect((await estadoDelTorneo(s.tournamentId)).tarjetas).toEqual(['finalizada', 'en_curso'])
    await verQueNoSePuedeCerrar(page, s, NOMBRE, 'Match 2')
  })

  test('con los dos matches terminados el comité cierra desde el panel: rounds cerradas y golpes intactos', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    test.setTimeout(120_000)
    const errores = erroresDePagina(page)
    await terminarLosGrupos((await tarjetasDelTorneo(s.tournamentId)).slice(1), 'match_play')

    const antes = await estadoDelTorneo(s.tournamentId)
    expect(antes.torneo).toBe('in_progress')
    expect(antes.tarjetas).toEqual(['finalizada', 'finalizada'])
    // Las `rounds` del inscrito siguen en juego aunque los matches terminaron: nadie las cierra antes del cierre del
    // torneo. Es el estado que escondía «Cerrar torneo» cuando el panel miraba las `rounds` (LB-25).
    expect(antes.rounds).toHaveLength(4)
    expect(antes.rounds.every(r => r !== 'closed' && r !== 'official'), `rounds: ${antes.rounds.join(',')}`).toBe(true)

    await cerrarDesdeElPanel(page, s, NOMBRE)

    const despues = await estadoDelTorneo(s.tournamentId)
    expect(despues.torneo).toBe('closed')
    expect(despues.tarjetas).toEqual(['finalizada', 'finalizada'])
    expect(despues.rounds).toEqual(['closed', 'closed', 'closed', 'closed'])

    // Los golpes de los matches quedan tal cual se jugaron (el cierre no los toca).
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    const { data: filas } = await adminClient().from('ronda_libre_jugadores').select('nombre, scores')
      .in('ronda_id', tarjetas.map(t => t.rondaId)).order('nombre')
    expect((filas ?? []).map(f => [f.nombre, f.scores])).toEqual([
      ['E2E Junior Dos', comoJson(VUELTA_A)], ['E2E Junior Uno', comoJson(VUELTA_A)],
      ['E2E Senior Dos', comoJson(VUELTA_B)], ['E2E Senior Uno', comoJson(VUELTA_B)],
    ])

    await golpeTrasElCierreRechazado(page, s)
    await verPanelCerrado(page, s, NOMBRE)
    expect(errores).toEqual([])
  })

  test('un segundo cierre (doble toque, reintento) se rechaza y no cambia nada', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    // La misma llamada que hace «Cerrar torneo» del panel (useTournamentLifecycle), con la sesión del organizador.
    const res = await page.request.post('/api/game', {
      data: { action: 'close_tournament', tournament_id: s.tournamentId },
    })
    expect(res.status(), await res.text()).toBe(409)
    expect(((await res.json()) as { error?: string }).error).toBe('Solo se puede cerrar un torneo en curso')
    const otraVez = await estadoDelTorneo(s.tournamentId)
    expect(otraVez.torneo).toBe('closed')
    expect(otraVez.rounds).toEqual(['closed', 'closed', 'closed', 'closed'])
    expect(otraVez.tarjetas).toEqual(['finalizada', 'finalizada'])
  })
})

// ────────────────────────────────────────────────────────────────────────────
// Padre-Hijo: scramble neto de parejas a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('Cerrar torneo — scramble neto de parejas a 9 hoyos (Padre-Hijo)', () => {
  let s: Sembrado
  const NOMBRE = 'E2E Padre-Hijo cierre'

  test('se inicia desde el panel; con una pareja todavía en juego el panel no deja cerrar', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-cerrar',
      nombre: NOMBRE,
      formato: 'scramble',
      grupos: [
        { nombre: 'E2E Pareja Uno', jugadores: [{ nombre: 'E2E Padre Uno', indice: 10 }, { nombre: 'E2E Hijo Uno', indice: 20 }] },
        { nombre: 'E2E Pareja Dos', jugadores: [{ nombre: 'E2E Padre Dos', indice: 0 }, { nombre: 'E2E Hijo Dos', indice: 30 }] },
      ],
    })
    await iniciarDesdeElPanel(page, s, 4)
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    expect(tarjetas).toHaveLength(2)
    await terminarLosGrupos(tarjetas.slice(0, 1), 'scramble')
    expect((await estadoDelTorneo(s.tournamentId)).tarjetas).toEqual(['finalizada', 'en_curso'])
    await verQueNoSePuedeCerrar(page, s, NOMBRE, 'E2E Pareja Dos')
  })

  test('con las dos parejas terminadas el comité cierra desde el panel: rounds cerradas y golpes de equipo intactos', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    test.setTimeout(120_000)
    const errores = erroresDePagina(page)
    await terminarLosGrupos((await tarjetasDelTorneo(s.tournamentId)).slice(1), 'scramble')
    const antes = await estadoDelTorneo(s.tournamentId)
    expect(antes.torneo).toBe('in_progress')
    expect(antes.tarjetas).toEqual(['finalizada', 'finalizada'])
    expect(antes.rounds).toHaveLength(4)
    expect(antes.rounds.every(r => r !== 'closed' && r !== 'official'), `rounds: ${antes.rounds.join(',')}`).toBe(true)

    await cerrarDesdeElPanel(page, s, NOMBRE)

    const despues = await estadoDelTorneo(s.tournamentId)
    expect(despues.torneo).toBe('closed')
    expect(despues.tarjetas).toEqual(['finalizada', 'finalizada'])
    expect(despues.rounds).toEqual(['closed', 'closed', 'closed', 'closed'])

    // La bola de cada pareja: los 9 hoyos siguen en el equipo, sin cambios.
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    const { data: equipos } = await adminClient().from('ronda_equipos').select('nombre, scores')
      .in('ronda_id', tarjetas.map(t => t.rondaId)).order('nombre')
    expect((equipos ?? []).map(e => [e.nombre, e.scores])).toEqual([
      ['E2E Pareja Dos', comoJson(VUELTA_A)], ['E2E Pareja Uno', comoJson(VUELTA_A)],
    ])

    await golpeTrasElCierreRechazado(page, s)
    await verPanelCerrado(page, s, NOMBRE)
    expect(errores).toEqual([])
  })
})

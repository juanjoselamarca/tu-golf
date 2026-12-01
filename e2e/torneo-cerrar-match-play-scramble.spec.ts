import { test, expect, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo,
  type Sembrado, type TarjetaDelGrupo,
} from './helpers/torneo-por-grupos'

/**
 * Cerrar un torneo que juega con una tarjeta por grupo, en los dos formatos del LB Open (jue 10-dic-2026):
 * Ryder (match play neto a 9 hoyos, un match por grupo de 2) y Padre-Hijo (scramble neto de parejas a 9 hoyos).
 *
 * Después del último match el comité cierra el torneo: los resultados quedan definitivos y nadie puede corregir un
 * golpe. En estos torneos se anota en la tarjeta del grupo (ronda libre), no en las tarjetas `rounds` del inscrito:
 * `/api/game` rechaza `finalize_round` con 409 `torneo_por_grupos` (LB-11), así que esas `rounds` siguen «en juego»
 * hasta el cierre. Este spec comprueba, sobre torneos iniciados desde el panel:
 *  - que con los grupos terminados el panel ofrezca «Cerrar torneo» (hoy NO: ver el fixme y LB-25);
 *  - que el cierre (la misma llamada que hace ese botón) congele las tarjetas de grupo y las `rounds`, deje el
 *    torneo cerrado, y que después `/api/game` no acepte un golpe;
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

/** La llamada que hace «Cerrar torneo» del panel (useTournamentLifecycle), con la sesión del organizador. */
async function cerrarComoElPanel(page: Page, s: Sembrado) {
  const res = await page.request.post('/api/game', {
    data: { action: 'close_tournament', tournament_id: s.tournamentId },
  })
  expect(res.status(), await res.text()).toBe(200)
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

/** Un golpe después del cierre no entra por /api/game (congelado: 403 «ya fue cerrado»). */
async function golpeTrasElCierreRechazado(page: Page, s: Sembrado) {
  const { data: round } = await adminClient().from('rounds').select('id').eq('tournament_id', s.tournamentId).limit(1).single()
  expect(round?.id).toBeTruthy()
  const res = await page.request.post('/api/game', {
    data: { action: 'upsert_score', tournament_id: s.tournamentId, round_id: round!.id, hole_number: 1, strokes: 2 },
  })
  expect(res.status()).toBe(403)
  expect(((await res.json()) as { error?: string }).error).toContain('cerrado')
}

// ────────────────────────────────────────────────────────────────────────────
// Ryder: match play neto a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('Cerrar torneo — match play neto a 9 hoyos (Ryder)', () => {
  let s: Sembrado
  const NOMBRE = 'E2E Ryder cierre'

  test('se inicia desde el panel y se terminan los grupos', async ({ page }) => {
    test.setTimeout(120_000)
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
    await terminarLosGrupos(await tarjetasDelTorneo(s.tournamentId), 'match_play')
  })

  // LB-25: «Cerrar torneo» solo aparece si TODAS las `rounds` de la última ronda están cerradas
  // (`ultimaRondaCerrada`), pero en un torneo por grupos nadie las cierra (`finalize_round` → 409 torneo_por_grupos)
  // y la tarjeta del grupo finalizada no las toca. Resultado: el comité no tiene cómo cerrar el Ryder desde el panel.
  test.fixme('con los dos matches terminados, el panel ofrece «Cerrar torneo»', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    await page.goto(`/organizador/${s.slug}/jugadores`)
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`${NOMBRE}.*En curso`) })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Cerrar torneo' })).toBeVisible({ timeout: 15_000 })
  })

  test('antes del cierre, las tarjetas de los matches están finalizadas pero las rounds siguen en juego', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    const errores = erroresDePagina(page)
    const antes = await estadoDelTorneo(s.tournamentId)
    expect(antes.torneo).toBe('in_progress')
    expect(antes.tarjetas).toEqual(['finalizada', 'finalizada'])
    // El estado que hoy esconde «Cerrar torneo» (LB-25). Si un arreglo cierra las rounds al finalizar el grupo, este
    // assert se pone rojo: ahí se saca el fixme de arriba y se ajusta este.
    expect(antes.rounds).toHaveLength(4)
    expect(antes.rounds.every(r => r !== 'closed' && r !== 'official'), `rounds: ${antes.rounds.join(',')}`).toBe(true)

    // El panel en juego: «Ver scoring» sí, «Cerrar torneo» no (el callejón de LB-25, visto en la UI).
    await page.goto(`/organizador/${s.slug}/jugadores`)
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`${NOMBRE}.*En curso`) })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Ver scoring' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Cerrar torneo' })).toHaveCount(0)
    expect(errores).toEqual([])
  })

  test('el cierre congela las tarjetas de los matches y las rounds, y el panel queda cerrado', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    test.setTimeout(90_000)
    const errores = erroresDePagina(page)
    await cerrarComoElPanel(page, s)

    const despues = await estadoDelTorneo(s.tournamentId)
    expect(despues.torneo).toBe('closed')
    expect(despues.tarjetas).toEqual(['finalizada', 'finalizada'])
    expect(despues.rounds).toEqual(['closed', 'closed', 'closed', 'closed'])

    // Los golpes de los matches quedan tal cual se jugaron (el cierre no los toca).
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    const { data: filas } = await adminClient().from('ronda_libre_jugadores').select('nombre, scores')
      .in('ronda_id', tarjetas.map(t => t.rondaId)).order('nombre')
    expect((filas ?? []).map(f => [f.nombre, Object.keys(f.scores ?? {}).length])).toEqual([
      ['E2E Junior Dos', 9], ['E2E Junior Uno', 9], ['E2E Senior Dos', 9], ['E2E Senior Uno', 9],
    ])

    await golpeTrasElCierreRechazado(page, s)
    await verPanelCerrado(page, s, NOMBRE)
    expect(errores).toEqual([])
  })

  test('cerrar dos veces no rompe nada (idempotente: el reintento tras perder la respuesta)', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    await cerrarComoElPanel(page, s)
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

  test('se inicia desde el panel y se terminan los grupos', async ({ page }) => {
    test.setTimeout(120_000)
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
    await terminarLosGrupos(await tarjetasDelTorneo(s.tournamentId), 'scramble')
  })

  // LB-25 (igual que en el Ryder): con las parejas terminadas el panel no ofrece «Cerrar torneo».
  test.fixme('con las dos parejas terminadas, el panel ofrece «Cerrar torneo»', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    await page.goto(`/organizador/${s.slug}/jugadores`)
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`${NOMBRE}.*En curso`) })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('button', { name: 'Cerrar torneo' })).toBeVisible({ timeout: 15_000 })
  })

  test('el cierre congela las tarjetas de las parejas y sus golpes de equipo, y el panel queda cerrado', async ({ page }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    test.setTimeout(90_000)
    const errores = erroresDePagina(page)
    const antes = await estadoDelTorneo(s.tournamentId)
    expect(antes.torneo).toBe('in_progress')
    expect(antes.rounds.every(r => r !== 'closed' && r !== 'official'), `rounds: ${antes.rounds.join(',')}`).toBe(true)

    await cerrarComoElPanel(page, s)

    const despues = await estadoDelTorneo(s.tournamentId)
    expect(despues.torneo).toBe('closed')
    expect(despues.tarjetas).toEqual(['finalizada', 'finalizada'])
    expect(despues.rounds).toEqual(['closed', 'closed', 'closed', 'closed'])

    // La bola de cada pareja: los 9 hoyos siguen en el equipo, sin cambios.
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    const { data: equipos } = await adminClient().from('ronda_equipos').select('nombre, scores')
      .in('ronda_id', tarjetas.map(t => t.rondaId)).order('nombre')
    expect((equipos ?? []).map(e => [e.nombre, e.scores])).toEqual([
      ['E2E Pareja Dos', VUELTA_A], ['E2E Pareja Uno', VUELTA_A],
    ].map(([n, v]) => [n, Object.fromEntries(Object.entries(v as Record<number, number>).map(([k, x]) => [String(k), x]))]))

    await golpeTrasElCierreRechazado(page, s)
    await verPanelCerrado(page, s, NOMBRE)
    expect(errores).toEqual([])
  })
})

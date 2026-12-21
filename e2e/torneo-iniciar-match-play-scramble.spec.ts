import { test, expect } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto as sembrar, tarjetasDelTorneo,
  type Jugador, type Sembrado,
} from './helpers/torneo-por-grupos'
import { tapNav } from './helpers/tap-nav'

/**
 * «Iniciar torneo» desde el panel del organizador, en los dos formatos del LB Open (jue 10-dic-2026):
 *  - Ryder: torneo MATCH PLAY NETO a 9 hoyos, un match por grupo de 2.
 *  - Padre-Hijo: torneo SCRAMBLE NETO de parejas a 9 hoyos.
 *
 * Hasta hoy ningún E2E apretaba «Iniciar torneo»: todos los specs de torneo siembran el grafo ya iniciado. Pero es
 * el botón que el comité aprieta en la cancha, y si la tarjeta de un grupo nace con otro formato, otro modo u
 * otro hándicap, el torneo se juega mal desde el hoyo 1 sin que nadie lo note hasta el final.
 *
 * El spec siembra el torneo en «open» (inscritos aprobados ya en sus grupos, como lo deja el organizador), aprieta
 * el botón y la confirmación como lo haría Juanjo, y después comprueba:
 *  - lo que quedó en la base: torneo en juego, una tarjeta por grupo con el formato, el modo, los 9 hoyos y el
 *    hándicap de cada uno (y, en el scramble, la pareja con su hándicap calculado a mano);
 *  - lo que ve el jugador en el scorer de su match: el estado del match en NETO (un hoyo que en gross gana,
 *    en neto empata porque el rival recibe golpe en el SI 1).
 *
 * El organizador es el usuario de prueba (la sesión del proyecto autenticado); en el match play también juega el
 * grupo 1, así el scorer lo reconoce. Todo lo creado cuelga del torneo y se borra en afterAll.
 */

test.describe.configure({ mode: 'serial' })

const YO = 'Juan Pérez' // nombre del perfil del usuario e2e en la base de pruebas (scripts/test-db/seed.mjs)
const RIVAL = 'E2E Rival Senior'

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => {
  testUserId = await getTestUserId()
})

test.afterAll(async () => {
  await limpiarTorneos(torneos)
})

function sembrarTorneoAbierto(opts: {
  nombre: string
  formato: 'match_play' | 'scramble'
  grupos: Array<{ nombre: string; jugadores: Jugador[] }>
}): Promise<Sembrado> {
  return sembrar({ ...opts, organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-iniciar' })
}

// ────────────────────────────────────────────────────────────────────────────
// Ryder: match play neto a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('Iniciar torneo — match play neto a 9 hoyos (Ryder)', () => {
  let sembrado: Sembrado

  test('cada match nace como tarjeta match play neta de 9 hoyos con el índice inscrito de cada jugador', async ({ page }) => {
    test.setTimeout(120_000)
    const errores = erroresDePagina(page)
    sembrado = await sembrarTorneoAbierto({
      nombre: 'E2E Ryder match play',
      formato: 'match_play',
      grupos: [
        { nombre: 'Match 1', jugadores: [{ nombre: YO, indice: 4, conCuenta: true }, { nombre: RIVAL, indice: 14 }] },
        { nombre: 'Match 2', jugadores: [{ nombre: 'E2E Junior Dos', indice: 9.5 }, { nombre: 'E2E Senior Dos', indice: 21.3 }] },
      ],
    })

    await iniciarDesdeElPanel(page, sembrado, 4)

    const tarjetas = await tarjetasDelTorneo(sembrado.tournamentId)
    expect(tarjetas.map(t => t.grupo)).toEqual(['Match 1', 'Match 2'])
    for (const t of tarjetas) {
      // Un match por grupo de 2: la tarjeta es match play (no la stroke play plana de un grupo de 4), neta, de 9
      // hoyos desde el 1, al 100 % que fijó el torneo, y en juego.
      expect(t, `tarjeta de ${t.grupo}`).toMatchObject({
        formato_juego: 'match_play', modo_juego: 'neto', holes: 9, hoyo_inicio: 1, hcp_pct: 100, estado: 'en_curso',
      })
      // WHS: la tarjeta lleva el índice INSCRITO, marcado como de la inscripción (el mismo con que puntúa el board).
      expect(t.jugadores.every(j => j.handicap_de_inscripcion === true), `marca de inscripción en ${t.grupo}`).toBe(true)
    }
    expect(tarjetas[0].jugadores.map(j => [j.nombre, j.handicap, j.user_id])).toEqual([
      [RIVAL, 14, null],
      [YO, 4, testUserId],
    ])
    expect(tarjetas[1].jugadores.map(j => [j.nombre, j.handicap])).toEqual([
      ['E2E Junior Dos', 9.5],
      ['E2E Senior Dos', 21.3],
    ])
    // Una tarjeta `rounds` de la ronda 1 por inscrito (la que usa el leaderboard y el cierre).
    const { count } = await adminClient().from('rounds').select('id', { count: 'exact', head: true })
      .eq('tournament_id', sembrado.tournamentId).eq('round_number', 1)
    expect(count).toBe(4)

    // El panel ya no ofrece iniciar: el torneo está en juego.
    // Recargado, el panel dice «En curso» y abre las tarjetas de grupo (TarjetasDeGrupo): una por match, con su
    // anotador. Se espera eso antes del toHaveCount(0) para que no pase en vacío con el panel todavía cargando.
    await page.reload()
    // LB-31: el estado va en su propia fila, fuera del h1.
    await expect(page.getByRole('heading', { level: 1, name: /E2E Ryder match play/ })).toBeVisible({ timeout: 30_000 })
    // La pastilla dice «En curso» a secas (sin «●», desde la cabecera común del evento, 10-dic).
    await expect(page.getByText('En curso', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Cambiar anotador de Match [12]$/ })).toHaveCount(2)
    await expect(page.getByRole('button', { name: /^Iniciar torneo/ })).toHaveCount(0)

    expect(errores).toEqual([])
  })

  test('el scorer del match cuenta en neto: el rival recibe golpe en el SI 1 y ese hoyo empata', async ({ page }) => {
    test.skip(!sembrado, 'depende del inicio del test anterior')
    test.setTimeout(90_000)
    const errores = erroresDePagina(page)
    const match1 = (await tarjetasDelTorneo(sembrado.tournamentId))[0]
    const admin = adminClient()

    // Los Leones blanco, ida (CR 36,2 · slope 128 · par 36): CH 9 h de índice 4 = 2·128/113 + 0,2 ≈ 2,5 → 2;
    // de 14 = 7·128/113 + 0,2 ≈ 8,1 → 8. Diferencia 6: el rival recibe un golpe en los 6 hoyos más difíciles de
    // la ida. Los hoyos de abajo se eligieron para que el resultado no dependa de cómo se repartan esos 6:
    //  h1 (SI 13, sin golpe con cualquier reparto) 4 vs 5 → gano · h2 3 vs 5 → gano aunque reciba (5−1 = 4)
    //  h3 (SI 15, sin golpe) 3 vs 4 → gano  ⇒ 3 UP tras el 3.
    //  h4 (SI 1: el primer golpe que recibe, con cualquier reparto) 5 vs 6 → en gross gano; en NETO empata.
    await sinError('mis golpes', admin.from('ronda_libre_jugadores').update({ scores: { 1: 4, 2: 3, 3: 3, 4: 5 } })
      .eq('ronda_id', match1.rondaId).eq('user_id', testUserId))
    await sinError('golpes del rival', admin.from('ronda_libre_jugadores').update({ scores: { 1: 5, 2: 5, 3: 4, 4: 6 } })
      .eq('ronda_id', match1.rondaId).eq('nombre', RIVAL))

    await page.goto(`/ronda-libre/${match1.codigo}/score`)
    expect(page.url()).not.toContain('/login')
    // El scorer reconoce al usuario y abre en el primer hoyo sin anotar, con la tarjeta del match (VS).
    await expect(page.getByText('HOYO 5', { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('VS', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Conceder hoyo' })).toBeVisible()
    await expect(page.getByText(`${YO} 3 UP`)).toBeVisible()

    // Hoyo 4: empate en neto. Si la tarjeta del torneo hubiera nacido gross, diría «Juan Pérez gana» y 4 UP.
    await tapNav(page.getByRole('button', { name: 'Hoyo anterior' }))
    await expect(page.getByText('HOYO 4', { exact: true })).toBeVisible()
    await expect(page.getByText('Empate', { exact: true })).toBeVisible()
    await expect(page.getByText(`${YO} 3 UP`)).toBeVisible()
    await expect(page.getByText(`${YO} 4 UP`)).toHaveCount(0)

    // Hoyo 3: sin golpe para nadie → gano el hoyo.
    await tapNav(page.getByRole('button', { name: 'Hoyo anterior' }))
    await expect(page.getByText(`${YO} gana`)).toBeVisible()

    expect(errores).toEqual([])
  })
})

// ────────────────────────────────────────────────────────────────────────────
// Padre-Hijo: scramble neto de parejas a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('Iniciar torneo — scramble neto de parejas a 9 hoyos (Padre-Hijo)', () => {
  test('cada pareja nace como equipo de su tarjeta scramble con el hándicap de pareja oficial (35 % + 15 %)', async ({ page }) => {
    test.setTimeout(120_000)
    const errores = erroresDePagina(page)
    const s = await sembrarTorneoAbierto({
      nombre: 'E2E Padre-Hijo scramble',
      formato: 'scramble',
      grupos: [
        { nombre: 'E2E Pareja Lamarca', jugadores: [{ nombre: 'E2E Padre Uno', indice: 10 }, { nombre: 'E2E Hijo Uno', indice: 20 }] },
        { nombre: 'E2E Pareja Ross', jugadores: [{ nombre: 'E2E Padre Dos', indice: 0 }, { nombre: 'E2E Hijo Dos', indice: 30 }] },
      ],
    })

    await iniciarDesdeElPanel(page, s, 4)

    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    expect(tarjetas.map(t => t.grupo)).toEqual(['E2E Pareja Lamarca', 'E2E Pareja Ross'])
    for (const t of tarjetas) {
      expect(t, `tarjeta de ${t.grupo}`).toMatchObject({
        formato_juego: 'scramble', modo_juego: 'neto', holes: 9, hoyo_inicio: 1, estado: 'en_curso',
      })
      expect(t.jugadores).toHaveLength(2)
    }

    const admin = adminClient()
    const equipos = await sinError('ronda_equipos', admin.from('ronda_equipos')
      .select('ronda_id, nombre, handicap_equipo, handicap_equipo_juego, scores, ronda_equipo_jugadores(jugador_id)')
      .in('ronda_id', tarjetas.map(t => t.rondaId))) as Array<{
        ronda_id: string; nombre: string; handicap_equipo: number | null; handicap_equipo_juego: number | null
        scores: Record<string, number> | null; ronda_equipo_jugadores: Array<{ jugador_id: string }>
      }>
    // Un equipo por tarjeta (el grupo ES la pareja), con el nombre del grupo, los 2 jugadores y sin golpes.
    expect(equipos).toHaveLength(2)
    const de = (grupo: string) => {
      const t = tarjetas.find(x => x.grupo === grupo)!
      const e = equipos.find(x => x.ronda_id === t.rondaId)
      expect(e, `equipo de ${grupo}`).toBeTruthy()
      return e!
    }
    const lamarca = de('E2E Pareja Lamarca')
    const ross = de('E2E Pareja Ross')
    expect(lamarca.nombre).toBe('E2E Pareja Lamarca')
    expect(ross.nombre).toBe('E2E Pareja Ross')
    expect(lamarca.ronda_equipo_jugadores).toHaveLength(2)
    expect(ross.ronda_equipo_jugadores).toHaveLength(2)
    expect(Object.keys(lamarca.scores ?? {})).toEqual([])

    // Hándicap de pareja oficial (35 % del menor + 15 % del mayor), Los Leones blanco.
    //  En una copa de 9 hoyos el que se muestra (`handicap_equipo`) es el mismo de juego, el de los 9 que se juegan
    //  (excepción de Juanjo 8-dic, `hcpVisibleEnLosHoyosQueSeJuegan`): el de 18 (7 y 5) ya no se guarda ni se ve.
    //  De juego (los 9 de la ida, CR 36,2 · slope 128 · par 36): CH 10 ≈ 5,9 · CH 20 ≈ 11,5 → 2,05 + 1,73 ≈ 3,8 → 4.
    //    CH 0 = 0,2 · CH 30 ≈ 17,2 → 0,07 + 2,58 ≈ 2,6 → 3.
    // El de juego es el que reparte golpes en la vuelta de 9: si quedara el de 18, la pareja jugaría con el doble.
    // Límite conocido: en este tee el de juego WHS coincide con «el de 18 dividido por 2» redondeado para cualquier
    // par de índices entre 0 y 54 (se buscó por fuerza bruta, de a 0,1), así que este assert no distingue esa
    // fórmula equivocada de la correcta. Los unitarios separan el CH de 9 h del «18/2» solo por jugador
    // (course-handicap.test.ts, stroke-index.test.ts); el de pareja a 9 h no tiene un unitario que los distinga.
    expect([lamarca.handicap_equipo, lamarca.handicap_equipo_juego], 'pareja 10 + 20').toEqual([4, 4])
    expect([ross.handicap_equipo, ross.handicap_equipo_juego], 'pareja 0 + 30').toEqual([3, 3])

    expect(errores).toEqual([])
  })
})

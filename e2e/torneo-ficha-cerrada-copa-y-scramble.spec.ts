import { test, expect, type Browser, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { PAR_LEONES } from './helpers/simulacion-lb/oraculo'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo,
  type CopaApi, type Sembrado,
} from './helpers/torneo-por-grupos'

/** La copa de /api/torneo/[slug]/live con lo que dice si está decidida (el tipo del helper trae lo básico). */
type CopaDecidida = CopaApi & {
  sinMarcador: unknown[]
  marcador: CopaApi['marcador'] & { sinEmpezar: number; puntosEnJuego: number; puntosParaGanar: number; decidida: 'A' | 'B' | 'empate' | null }
}

/**
 * Lo que queda publicado DESPUÉS del cierre, en la ficha `/torneo/[slug]` (el link «Ver resultado» de la portada del
 * evento), para los dos formatos del LB Open: Ryder (copa match play neto a 9 hoyos, Junior vs Senior) y Padre-Hijo
 * (scramble neto de parejas a 9 hoyos por el 10).
 *
 * El torneo se cierra con la acción real del comité (`close_tournament` de /api/game, la que llama «Cerrar torneo»
 * del panel; el botón y su confirmación los recorre `torneo-cerrar-match-play-scramble`), no forzando `status` en la
 * base: así se ejercita el cierre completo (rounds cerradas incluidas) y lo que la ficha lee después.
 *  - Ryder: la ficha cuenta el resultado con la copa («Resultado final», «Junior gana la copa», 2 a 1 y cada match
 *    con su resultado), nunca con un podio ni una tabla individual por gross (sería un ganador falso).
 *  - Padre-Hijo: podio de parejas por neto (bruto − hándicap de juego de la pareja) y la tabla en el mismo orden,
 *    también para el espectador sin cuenta (el scramble publica su neto completo, LB-5).
 *
 * Los resultados esperados están calculados a mano en cada bloque. Jugadores invitados sin cuenta (el cierre no
 * escribe en el historial del usuario de prueba); el organizador es el usuario de prueba. Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => {
  testUserId = await getTestUserId()
})

test.afterAll(async () => {
  await limpiarTorneos(torneos)
})

/** El cierre del comité con la sesión del organizador (lo mismo que hace «Cerrar torneo» del panel). */
async function cerrarComoElComite(page: Page, s: Sembrado) {
  const res = await page.request.post('/api/game', { data: { action: 'close_tournament', tournament_id: s.tournamentId } })
  expect(res.status(), await res.text()).toBe(200)
  const admin = adminClient()
  const t = await sinError('torneo', admin.from('tournaments').select('status').eq('id', s.tournamentId).single()) as { status: string }
  expect(t.status).toBe('closed')
  const rounds = await sinError('rounds', admin.from('rounds').select('status').eq('tournament_id', s.tournamentId)) as Array<{ status: string }>
  expect(rounds.length).toBeGreaterThan(0)
  expect(rounds.every(r => r.status === 'closed'), `rounds: ${rounds.map(r => r.status).join(',')}`).toBe(true)
}

/** Un visor sin sesión (el proyecto trae la del organizador): contexto limpio, mismo ancho de teléfono. */
async function abrirComoEspectador(browser: Browser, baseURL: string | undefined, ruta: string) {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errores = erroresDePagina(page)
  await page.goto(ruta)
  return { ctx, page, errores }
}

/** Texto visible normalizado: guiones tipográficos a «-», espacios colapsados. */
const plano = (x: string) => x.replace(/[−–]/g, '-').replace(/\s+/g, ' ').trim()

// ────────────────────────────────────────────────────────────────────────────
// Ryder: copa por equipos, match play neto a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('Ficha cerrada — copa match play neto a 9 hoyos (Ryder)', () => {
  test.describe.configure({ mode: 'serial' })
  let s: Sembrado
  const NOMBRE = 'E2E Ryder ficha cerrada'

  // Los Leones, ida: par 4 4 3 5 4 3 4 4 5. En cada match los dos tienen el mismo índice, tee y género: nadie recibe
  // golpes y el resultado neto es el de los golpes anotados.
  const PAR_IDA = Object.fromEntries(PAR_LEONES.slice(0, 9).map((p, i) => [i + 1, p])) as Record<number, number>
  const GOLPES: Record<string, Record<number, number>> = {
    // Match 1: Junior gana los 5 primeros → 5&4. 1 punto Junior.
    'E2E Junior Uno': { 1: 4, 2: 4, 3: 4, 4: 5, 5: 3 },
    'E2E Senior Uno': { 1: 5, 2: 5, 3: 5, 4: 6, 5: 4 },
    // Match 2: empatan del 1 al 8 y Junior gana el 9 (birdie) → 1 UP. 1 punto Junior.
    'E2E Junior Dos': { ...PAR_IDA, 9: 4 },
    'E2E Senior Dos': PAR_IDA,
    // Match 3: Senior gana el 1 y el 2 y empatan del 3 al 8 → 2 arriba con 1 por jugar: 2&1. 1 punto Senior.
    'E2E Junior Tres': { 1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4 },
    'E2E Senior Tres': { 1: 3, 2: 3, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4 },
  }
  // Copa: Junior 2 – Senior 1. Vale 3 y se gana con 2: Junior gana la copa.

  test('se inicia desde el panel, se juegan los tres matches y el comité cierra', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-ficha',
      nombre: NOMBRE,
      formato: 'match_play',
      lados: ['Junior', 'Senior'],
      grupos: [
        { nombre: 'Match 1', jugadores: [{ nombre: 'E2E Junior Uno', indice: 10, lado: 0 }, { nombre: 'E2E Senior Uno', indice: 10, lado: 1 }] },
        { nombre: 'Match 2', jugadores: [{ nombre: 'E2E Junior Dos', indice: 15, lado: 0 }, { nombre: 'E2E Senior Dos', indice: 15, lado: 1 }] },
        { nombre: 'Match 3', jugadores: [{ nombre: 'E2E Junior Tres', indice: 5, lado: 0 }, { nombre: 'E2E Senior Tres', indice: 5, lado: 1 }] },
      ],
    })
    await iniciarDesdeElPanel(page, s, 6)

    const admin = adminClient()
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    expect(tarjetas.map(t => t.grupo)).toEqual(['Match 1', 'Match 2', 'Match 3'])
    for (const t of tarjetas) {
      for (const j of t.jugadores) {
        expect(GOLPES[j.nombre], `${j.nombre} tiene golpes en el guion`).toBeTruthy()
        const filas = await sinError(`golpes de ${j.nombre}`, admin.from('ronda_libre_jugadores').update({ scores: GOLPES[j.nombre] }).eq('ronda_id', t.rondaId).eq('nombre', j.nombre).select('id')) as unknown[]
        expect(filas, `${j.nombre}: una fila en su tarjeta`).toHaveLength(1)
      }
      await sinError('finalizar tarjeta', admin.from('rondas_libres').update({ estado: 'finalizada' }).eq('id', t.rondaId))
    }
    await cerrarComoElComite(page, s)
  })

  test('la API pública da la copa decidida: Junior 2 – Senior 1, los tres matches cerrados', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del test anterior')
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
    try {
      await expect(async () => {
        const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
        expect(res.status()).toBe(200)
        const copa = (await res.json() as { copa?: CopaDecidida }).copa
        expect(copa, 'la respuesta trae la copa').toBeTruthy()
        expect(copa!.sinMarcador).toEqual([])
        const jr = copa!.lados!.A.nombre === 'Junior' ? 'A' : 'B'
        const sr = jr === 'A' ? 'B' : 'A'
        const m = copa!.marcador!
        expect([m.oficial[jr], m.oficial[sr]], 'oficial: 5&4 y 1 UP para Junior, 2&1 para Senior').toEqual([2, 1])
        expect({ cerrados: m.cerrados, enJuego: m.enJuego, sinEmpezar: m.sinEmpezar }).toEqual({ cerrados: 3, enJuego: 0, sinEmpezar: 0 })
        expect([m.puntosEnJuego, m.puntosParaGanar, m.decidida]).toEqual([3, 2, jr])
        const marcadores = Object.fromEntries(copa!.matches.map(x => [x.grupo, x.marcador.replace(/\s+/g, '').toUpperCase()]))
        expect(marcadores).toEqual({ 'Match 1': '5&4', 'Match 2': '1UP', 'Match 3': '2&1' })
        expect(copa!.matches.map(x => x.estado)).toEqual(['cerrado', 'cerrado', 'cerrado'])
      }).toPass({ timeout: 45_000 })
    } finally {
      await ctx.close()
    }
  })

  test('el espectador sin cuenta ve en la ficha el resultado de la copa, sin podio ni tabla individual', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del test anterior')
    const { ctx, page, errores } = await abrirComoEspectador(browser, baseURL, `/torneo/${s.slug}`)
    try {
      expect(page.url()).not.toContain('/login')
      const resultado = page.getByRole('region', { name: 'Resultado final' })
      await expect(resultado, 'copa definida: «Resultado final», no «Copa sin definir»').toBeVisible({ timeout: 30_000 })
      await expect(page.getByRole('region', { name: 'Copa sin definir' })).toHaveCount(0)

      const marcador = resultado.getByRole('group', { name: 'Marcador de la copa' })
      await expect(marcador.getByLabel('Junior: 2 puntos')).toBeVisible()
      await expect(marcador.getByLabel('Senior: 1 puntos')).toBeVisible()
      await expect(marcador.getByText('Junior gana la copa', { exact: true })).toBeVisible()
      // Cerrada: nada de proyecciones ni de «falta cerrar tarjetas».
      await expect(resultado.getByText(/falta cerrar|Cierre proyectado/i)).toHaveCount(0)

      const matches = resultado.getByRole('list', { name: 'Matches' }).getByRole('listitem')
      await expect(matches).toHaveCount(3)
      const filas = (await matches.allInnerTexts()).map(plano)
      expect(filas[0], 'Match 1').toMatch(/5\s?&\s?4/)
      expect(filas[1], 'Match 2').toMatch(/1\s?UP/i)
      expect(filas[2], 'Match 3').toMatch(/2\s?&\s?1/)
      for (const f of filas) {
        expect(f, 'match terminado: dice quién ganó').toMatch(/Ganó/)
        expect(f, 'con la tarjeta cerrada no queda nada por cerrar').not.toMatch(/Falta cerrar la tarjeta/)
      }

      // Una copa cerrada se cuenta con la copa: ni podio ni tabla individual por gross (un ganador falso).
      await expect(page.getByText('Podio', { exact: true })).toHaveCount(0)
      await expect(page.locator('main table tbody tr')).toHaveCount(0)
      expect(errores).toEqual([])
    } finally {
      await ctx.close()
    }
  })
})

// ────────────────────────────────────────────────────────────────────────────
// Padre-Hijo: scramble neto de parejas a 9 hoyos por el 10
// ────────────────────────────────────────────────────────────────────────────

test.describe('Ficha cerrada — scramble neto de parejas a 9 hoyos por el 10 (Padre-Hijo)', () => {
  test.describe.configure({ mode: 'serial' })
  let s: Sembrado
  const NOMBRE = 'E2E Padre-Hijo ficha cerrada'
  // Golpes de cada pareja en los hoyos 10 a 18 (par 4 3 4 4 3 4 4 5 5 = 36), en ese orden.
  const BRUTO: Record<string, number[]> = {
    'E2E Pareja Uno': [5, 4, 5, 4, 5, 4, 5, 4, 4], // 40
    'E2E Pareja Dos': [4, 4, 5, 4, 4, 4, 4, 4, 4], // 37
    'E2E Pareja Tres': [5, 5, 5, 4, 5, 4, 5, 5, 4], // 42
  }
  /**
   * Hándicap de juego de la pareja con la VUELTA de Los Leones blanco (35 % del menor + 15 % del mayor, CH de 9 =
   * índice/2 · 131/113 − 0,4), el mismo cálculo a mano de `torneo-en-vivo-copa-y-scramble`: Uno (10 y 20) 4 ·
   * Dos (0 y 30) 2 · Tres (28 y 40) 9.
   * Neto: Tres 42 − 9 = 33 (−3) · Dos 37 − 2 = 35 (−1) · Uno 40 − 4 = 36 (E). En bruto el orden sería Dos, Uno, Tres:
   * si la ficha cerrada premiara el bruto, el podio saldría al revés.
   */
  const ESPERADO = [
    { nombre: 'E2E Pareja Tres', neto: '-3' },
    { nombre: 'E2E Pareja Dos', neto: '-1' },
    { nombre: 'E2E Pareja Uno', neto: 'E' },
  ]

  test('se inicia desde el panel, las tres parejas terminan la vuelta y el comité cierra', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-ficha',
      nombre: NOMBRE,
      formato: 'scramble',
      hoyoInicio: 10,
      grupos: [
        { nombre: 'E2E Pareja Uno', jugadores: [{ nombre: 'E2E Padre Uno', indice: 10 }, { nombre: 'E2E Hijo Uno', indice: 20 }] },
        { nombre: 'E2E Pareja Dos', jugadores: [{ nombre: 'E2E Padre Dos', indice: 0 }, { nombre: 'E2E Hijo Dos', indice: 30 }] },
        { nombre: 'E2E Pareja Tres', jugadores: [{ nombre: 'E2E Padre Tres', indice: 28 }, { nombre: 'E2E Hijo Tres', indice: 40 }] },
      ],
    })
    await iniciarDesdeElPanel(page, s, 6)

    const admin = adminClient()
    const tarjetas = await tarjetasDelTorneo(s.tournamentId)
    expect(tarjetas).toHaveLength(3)
    for (const t of tarjetas) {
      expect(BRUTO[t.grupo], `${t.grupo} tiene golpes en el guion`).toBeTruthy()
      const scores = Object.fromEntries(BRUTO[t.grupo].map((g, i) => [10 + i, g]))
      const equipos = await sinError('golpes de la pareja', admin.from('ronda_equipos').update({ scores }).eq('ronda_id', t.rondaId).select('id')) as unknown[]
      expect(equipos, `${t.grupo}: una pareja en su tarjeta`).toHaveLength(1)
      await sinError('finalizar tarjeta', admin.from('rondas_libres').update({ estado: 'finalizada' }).eq('id', t.rondaId))
    }
    await cerrarComoElComite(page, s)
  })

  test('el espectador sin cuenta ve el podio y la tabla de parejas por neto', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del test anterior')
    const { ctx, page, errores } = await abrirComoEspectador(browser, baseURL, `/torneo/${s.slug}`)
    try {
      expect(page.url()).not.toContain('/login')
      // Podio: las tres parejas, en orden de neto y con su neto contra el par.
      const podio = page.getByText('Podio', { exact: true }).locator('..')
      await expect(podio).toBeVisible({ timeout: 30_000 })
      const textoPodio = plano(await podio.innerText())
      const posiciones = ESPERADO.map(e => textoPodio.indexOf(e.nombre))
      expect(posiciones.every(p => p >= 0), `las tres parejas en el podio: ${textoPodio}`).toBe(true)
      expect([...posiciones].sort((a, b) => a - b), `orden por neto: ${textoPodio}`).toEqual(posiciones)
      for (const e of ESPERADO) {
        expect(textoPodio, `${e.nombre}: neto ${e.neto}`).toMatch(new RegExp(`${e.nombre} ${e.neto.replace('-', '\\-')}(?![0-9])`))
      }
      // Ni rastro de un resultado de copa en un scramble.
      await expect(page.getByRole('region', { name: 'Resultado final' })).toHaveCount(0)

      // La tabla, en el mismo orden que el podio.
      const filas = page.locator('main table tbody tr').filter({ hasText: 'E2E Pareja' })
      await expect(filas).toHaveCount(3)
      for (const [i, e] of ESPERADO.entries()) {
        const celdas = (await filas.nth(i).locator('td').allInnerTexts()).map(plano)
        expect(celdas[0], `posición de ${e.nombre}`).toBe(String(i + 1))
        expect(celdas[1], `fila ${i + 1}`).toContain(e.nombre)
        expect(celdas[2], `${e.nombre}: neto`).toBe(e.neto)
      }
      expect(errores).toEqual([])
    } finally {
      await ctx.close()
    }
  })
})

import { test, expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { PAR_LEONES } from './helpers/simulacion-lb/oraculo'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo, type Sembrado,
} from './helpers/torneo-por-grupos'

/**
 * Lo que ve el espectador SIN cuenta en `/torneo/[slug]/en-vivo` (y lo que le entrega `/api/torneo/[slug]/live`, que
 * su navegador consulta por polling) en los dos formatos del LB Open del jue 10-dic-2026:
 *  - Ryder: copa por equipos (match play neto a 9 hoyos, Junior vs Senior). El marcador de la copa suma solo los
 *    matches con la tarjeta cerrada; el que sigue en juego lo refleja el GWI (sin «Cierre proyectado» desde el 10-dic).
 *  - Padre-Hijo: scramble neto de parejas a 9 hoyos saliendo por el 10 (10-18). Sin sesión se ve el
 *    neto de cada pareja (bruto − hándicap de juego de la vuelta), igual que con sesión: el torneo publica su neto
 *    completo (decisión LB-5) y el hándicap es de la pareja, no el índice de nadie.
 *
 * Los dos torneos se inician desde el panel (cada grupo nace con su tarjeta) y los golpes se escriben en la tarjeta
 * del grupo, donde los deja el anotador. El resultado esperado está calculado a mano en cada test.
 * Jugadores invitados sin cuenta; el organizador es el usuario de prueba. Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => {
  testUserId = await getTestUserId()
})

test.afterAll(async () => {
  await limpiarTorneos(torneos)
})

/** Un visor sin sesión (el proyecto trae la del organizador): contexto limpio, mismo dispositivo. */
async function comoEspectador<T>(browser: Browser, baseURL: string | undefined, fn: (ctx: { request: APIRequestContext; abrir: (ruta: string) => Promise<{ page: Page; errores: string[] }> }) => Promise<T>): Promise<T> {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport: { width: 390, height: 844 } })
  try {
    return await fn({
      request: ctx.request,
      abrir: async (ruta) => {
        const page = await ctx.newPage()
        // Se escucha antes de cargar: un error al hidratar la página también cuenta.
        const errores = erroresDePagina(page)
        await page.goto(ruta)
        return { page, errores }
      },
    })
  } finally {
    await ctx.close()
  }
}

type Lado = 'A' | 'B'
interface MatchApi {
  grupo: string
  a: { nombre: string; lado: Lado | null }
  b: { nombre: string; lado: Lado | null }
  estado: string
  marcador: string
  lider: 'a' | 'b' | null
  jugados: number
  hoyos: Array<{ numero: number; recibeA: number; recibeB: number }>
}
interface CopaApi {
  lados: Record<Lado, { nombre: string }> | null
  marcador: {
    oficial: Record<Lado, number>; proyectado: Record<Lado, number>
    cerrados: number; enJuego: number; sinEmpezar: number; puntosEnJuego: number; puntosParaGanar: number; decidida: string | null
  } | null
  sinMarcador: unknown[]
  matches: MatchApi[]
}
interface EquipoApi {
  name: string; team_scores_per_hole: number[]; team_total: number; vs_par: number; thru: number; modo?: string
  gross_total?: number; hcp_equipo?: number; hoyos?: Array<{ numero: number; gross: number | null }>
  players?: Array<{ name: string; handicap_index?: number }>
}
interface LiveApi { tournament: { modo?: string }; teams?: EquipoApi[]; copa?: CopaApi }

const sinEspacios = (x: string) => x.replace(/\s+/g, '').toUpperCase()

/**
 * Las rutas del en vivo comparten su armado unos segundos (`/neto`: 10 s en el servidor, y sirve el anterior mientras
 * rearma; el panel del organizador ya lo pidió al iniciar). Un golpe recién escrito puede tardar ese rato en verse:
 * se reintenta hasta este plazo, que es más que la edad máxima de un armado (30 s).
 */
const ESPERA_DEL_ARMADO_MS = 45_000

// ────────────────────────────────────────────────────────────────────────────
// Ryder: copa por equipos, match play neto a 9 hoyos
// ────────────────────────────────────────────────────────────────────────────

test.describe('En vivo — copa por equipos, match play neto a 9 hoyos (Ryder)', () => {
  // Los tests de este bloque comparten un torneo: van en orden y, si uno falla, el resto del bloque no corre.
  test.describe.configure({ mode: 'serial' })
  let s: Sembrado
  const NOMBRE = 'E2E Ryder en vivo'

  // Los Leones, ida: par 4 4 3 5 4 3 4 4 5 (PAR_LEONES, la fuente de los specs del LB). En cada match los dos tienen el mismo índice, tee y género: nadie recibe
  // golpes y el resultado neto es el de los golpes anotados (el reparto de golpes lo cubre el spec de iniciar).
  const PAR_IDA = Object.fromEntries(PAR_LEONES.slice(0, 9).map((p, i) => [i + 1, p])) as Record<number, number>
  const GOLPES: Record<string, Record<number, number>> = {
    // Match 1: Junior gana los 5 primeros → 5 arriba con 4 por jugar: 5&4. Tarjeta cerrada → 1 punto Junior.
    'E2E Junior Uno': { 1: 4, 2: 4, 3: 4, 4: 5, 5: 3 },
    'E2E Senior Uno': { 1: 5, 2: 5, 3: 5, 4: 6, 5: 4 },
    // Match 2: los 9 empatados → AS. Tarjeta cerrada → ½ para cada uno.
    'E2E Junior Dos': PAR_IDA,
    'E2E Senior Dos': PAR_IDA,
    // Match 3: Senior gana el 1 y empatan el 2 y el 3 → Senior 1 UP tras 3. Sigue en juego: no suma al oficial.
    'E2E Junior Tres': { 1: 5, 2: 4, 3: 4 },
    'E2E Senior Tres': { 1: 4, 2: 4, 3: 4 },
  }

  test('se inicia desde el panel y se anotan los tres matches', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-envivo',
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
        await sinError(`golpes de ${j.nombre}`, admin.from('ronda_libre_jugadores').update({ scores: GOLPES[j.nombre] }).eq('ronda_id', t.rondaId).eq('nombre', j.nombre))
      }
    }
    // Los dos primeros matches terminaron y su anotador cerró la tarjeta; el tercero sigue en la cancha.
    for (const t of tarjetas.slice(0, 2)) {
      await sinError('finalizar tarjeta', admin.from('rondas_libres').update({ estado: 'finalizada' }).eq('id', t.rondaId))
    }
  })

  test('la API pública trae la copa: Junior 1½ – Senior ½ oficial y 1½ – 1½ si terminara ahora', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    await comoEspectador(browser, baseURL, async ({ request }) => {
      await expect(async () => {
        const res = await request.get(`/api/torneo/${s.slug}/live`)
        expect(res.status()).toBe(200)
        const body = await res.json() as LiveApi
        const copa = body.copa
        expect(copa, 'la respuesta trae la copa').toBeTruthy()
        expect(copa!.sinMarcador, 'ningún motivo deja la copa sin marcador').toEqual([])
        expect(copa!.lados && [copa!.lados.A.nombre, copa!.lados.B.nombre].sort()).toEqual(['Junior', 'Senior'])
        const jr: Lado = copa!.lados!.A.nombre === 'Junior' ? 'A' : 'B'
        const sr: Lado = jr === 'A' ? 'B' : 'A'
        const m = copa!.marcador!
        expect([m.oficial[jr], m.oficial[sr]], 'oficial: 1 (5&4) + ½ (AS) vs ½').toEqual([1.5, 0.5])
        expect([m.proyectado[jr], m.proyectado[sr]], 'si terminara ahora: Senior suma el match 3').toEqual([1.5, 1.5])
        expect({ cerrados: m.cerrados, enJuego: m.enJuego, sinEmpezar: m.sinEmpezar }).toEqual({ cerrados: 2, enJuego: 1, sinEmpezar: 0 })
        // 3 matches a 1 punto: la copa vale 3 y se gana con 2. Con 1½ nadie la tiene todavía.
        expect([m.puntosEnJuego, m.puntosParaGanar, m.decidida]).toEqual([3, 2, null])

        const match = (grupo: string) => {
          const x = copa!.matches.find(y => y.grupo === grupo)
          expect(x, `${grupo} está en la copa`).toBeTruthy()
          return x!
        }
        const ladoDelLider = (x: MatchApi) => (x.lider ? x[x.lider].lado : null)
        const nadieRecibe = (x: MatchApi) => x.hoyos.reduce((n, h) => n + h.recibeA + h.recibeB, 0)

        const m1 = match('Match 1')
        expect([m1.estado, sinEspacios(m1.marcador), ladoDelLider(m1), m1.jugados]).toEqual(['cerrado', '5&4', jr, 5])
        const m2 = match('Match 2')
        expect([m2.estado, sinEspacios(m2.marcador), m2.lider, m2.jugados]).toEqual(['cerrado', 'AS', null, 9])
        const m3 = match('Match 3')
        expect([m3.estado, sinEspacios(m3.marcador), ladoDelLider(m3), m3.jugados]).toEqual(['en_juego', '1UP', sr, 3])
        for (const x of [m1, m2, m3]) {
          expect(x.hoyos.map(h => h.numero), `${x.grupo}: los 9 de la ida`).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
          expect(nadieRecibe(x), `${x.grupo}: mismo índice, nadie recibe golpes`).toBe(0)
          expect([x.a.lado, x.b.lado].sort(), `${x.grupo}: un jugador de cada lado`).toEqual(['A', 'B'])
        }
      }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
    })
  })

  test('el espectador sin cuenta ve el marcador de la copa y abre un match', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    await comoEspectador(browser, baseURL, async ({ abrir }) => {
      const { page, errores } = await abrir(`/torneo/${s.slug}/en-vivo`)
      // Ruta pública: sin sesión no manda al login (LB-14).
      expect(page.url()).toContain(`/torneo/${s.slug}/en-vivo`)

      const marcador = page.getByRole('group', { name: 'Marcador de la copa' })
      await expect(marcador).toBeVisible({ timeout: 30_000 })
      await expect(marcador.getByLabel('Junior: 1½ puntos')).toBeVisible()
      await expect(marcador.getByLabel('Senior: ½ puntos')).toBeVisible()
      // Titular del mockup y GWI cara a cara en lugar de «Cierre proyectado» (Juanjo 10-dic).
      // Mientras se juega no hay titular («Junior lidera 1½ a ½» repetía las tiras, Juanjo 10-dic): lo dicen los puntos.
      await expect(marcador.getByText(/lidera/)).toHaveCount(0)
      await expect(marcador.getByTestId('proyeccion-de-la-copa')).toHaveCount(0)
      await expect(page.getByTestId('gwi-de-la-copa')).toBeVisible()

      const matches = page.getByRole('list', { name: 'Matches' }).getByRole('listitem')
      await expect(matches).toHaveCount(3)
      const fila = (uno: string, otro: string) => page.getByRole('button', { name: new RegExp(`^(${uno} contra ${otro}|${otro} contra ${uno})\\.`) })
      await expect(fila('E2E Junior Uno', 'E2E Senior Uno')).toHaveAccessibleName(/E2E Junior Uno gana 5\s?&\s?4/)
      await expect(fila('E2E Junior Dos', 'E2E Senior Dos')).toHaveAccessibleName(/\. Empate/)
      await expect(fila('E2E Junior Tres', 'E2E Senior Tres')).toHaveAccessibleName(/E2E Senior Tres 1 UP/i)

      // Abrir el match en juego: resultado parcial y el hoyo a hoyo.
      const tres = fila('E2E Junior Tres', 'E2E Senior Tres')
      await tres.click()
      await expect(tres).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('button', { name: 'Ver hoyo a hoyo' })).toBeVisible()
      expect(errores).toEqual([])
    })
  })
})

// ────────────────────────────────────────────────────────────────────────────
// Padre-Hijo: scramble neto de parejas a 9 hoyos por el 10
// ────────────────────────────────────────────────────────────────────────────

test.describe('En vivo — scramble neto de parejas a 9 hoyos por el 10 (Padre-Hijo)', () => {
  // Los tests de este bloque comparten un torneo: van en orden y, si uno falla, el resto del bloque no corre.
  test.describe.configure({ mode: 'serial' })
  let s: Sembrado
  const NOMBRE = 'E2E Padre-Hijo en vivo'
  // Golpes de cada pareja en los hoyos 10 a 18 (par 4 3 4 4 3 4 4 5 5 = 36), en ese orden.
  const BRUTO: Record<string, number[]> = {
    'E2E Pareja Uno': [5, 4, 5, 4, 5, 4, 5, 4, 4], // 40
    'E2E Pareja Dos': [4, 4, 5, 4, 4, 4, 4, 4, 4], // 37
    'E2E Pareja Tres': [5, 5, 5, 4, 5, 4, 5, 5, 4], // 42
  }
  const suma = (v: number[]) => v.reduce((a, b) => a + b, 0)
  /**
   * Hándicap de pareja oficial (35 % del menor + 15 % del mayor), Los Leones blanco, calculado a mano.
   *  De juego, con la VUELTA (CR 35,6 · slope 131 · par 36): CH de 9 = índice/2 · 131/113 − 0,4.
   *    Uno (10 y 20): 5,40 y 11,19 → 1,89 + 1,68 = 3,57 → 4.
   *    Dos (0 y 30): −0,40 y 16,99 → −0,14 + 2,55 = 2,41 → 2. (Con la ida daría 3, y «el de 18 dividido por 2», 2,5 → 3:
   *      esta pareja es la que distingue la vuelta de las otras dos cuentas.)
   *    Tres (28 y 40): 15,83 y 22,79 → 5,54 + 3,42 = 8,96 → 9.
   *  El que se muestra es ESE MISMO (copa de 9 hoyos del LB Open, excepción de Juanjo 8-dic,
   *  `hcpVisibleEnLosHoyosQueSeJuegan`): `handicap_equipo` = `handicap_equipo_juego`. El de 18 (Uno 7 · Dos 5 · Tres 18)
   *  ya no aparece en la copa: si volviera, el espectador vería un hándicap que no es el que la pareja juega.
   */
  const HCP: Record<string, { juego: number; visible: number }> = {
    'E2E Pareja Uno': { juego: 4, visible: 4 },
    'E2E Pareja Dos': { juego: 2, visible: 2 },
    'E2E Pareja Tres': { juego: 9, visible: 9 },
  }
  // Neto: Tres 42 − 9 = 33 (−3) · Dos 37 − 2 = 35 (−1) · Uno 40 − 4 = 36 (E). En bruto el orden sería Dos, Uno, Tres.
  const ORDEN_NETO = ['E2E Pareja Tres', 'E2E Pareja Dos', 'E2E Pareja Uno']
  const PAR_VUELTA = 36

  test('se inicia desde el panel: cada pareja sale por el 10 y se anotan los 9 hoyos', async ({ page }) => {
    test.setTimeout(150_000)
    s = await sembrarTorneoAbierto({
      organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-envivo',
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
      expect(t, `tarjeta de ${t.grupo}`).toMatchObject({ formato_juego: 'scramble', modo_juego: 'neto', holes: 9, hoyo_inicio: 10 })
      const scores = Object.fromEntries(BRUTO[t.grupo].map((g, i) => [10 + i, g]))
      const eq = await sinError('golpes de la pareja', admin.from('ronda_equipos').update({ scores }).eq('ronda_id', t.rondaId)
        .select('nombre, handicap_equipo, handicap_equipo_juego')) as Array<{ nombre: string; handicap_equipo: number | null; handicap_equipo_juego: number | null }>
      expect(eq).toHaveLength(1)
      expect([eq[0].handicap_equipo, eq[0].handicap_equipo_juego], `${t.grupo}: hándicap de pareja que se muestra y de juego (los dos, de la vuelta)`)
        .toEqual([HCP[t.grupo].visible, HCP[t.grupo].juego])
    }
  })

  test('la API pública da el neto de cada pareja en los hoyos 10-18 (bruto − hándicap de juego) y el orden neto', async ({ browser, baseURL, request }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    const verificar = (body: LiveApi, visor: string) => {
      expect(body.teams, `${visor}: las 3 parejas`).toHaveLength(3)
      for (const [nombre, golpes] of Object.entries(BRUTO)) {
        const e = body.teams!.find(t => t.name === nombre)
        expect(e, `${visor}: ${nombre} está en la tabla`).toBeTruthy()
        const neto = suma(golpes) - HCP[nombre].juego
        expect(e!.team_scores_per_hole, `${visor} · ${nombre}: golpes por hoyo`).toEqual(golpes)
        expect(e!.hoyos?.map(h => h.numero), `${visor} · ${nombre}: juega la vuelta`).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
        expect(
          { modo: e!.modo, thru: e!.thru, bruto: e!.gross_total, hcp: e!.hcp_equipo, neto: e!.team_total, vsPar: e!.vs_par },
          `${visor} · ${nombre}: neto = bruto − hándicap de juego; el hándicap que se muestra es el de los 9 que se juegan`,
        ).toEqual({ modo: 'neto', thru: 9, bruto: suma(golpes), hcp: HCP[nombre].visible, neto, vsPar: neto - PAR_VUELTA })
        // El hándicap es de la pareja: el índice de cada jugador no viaja en sus filas.
        expect(e!.players, `${visor} · ${nombre}: sus dos jugadores`).toHaveLength(2)
        for (const j of e!.players ?? []) expect(j.handicap_index, `${visor} · ${j.name}: sin índice personal`).toBeUndefined()
      }
      expect(body.teams!.map(t => t.name), `${visor}: orden por neto`).toEqual(ORDEN_NETO)
    }

    // Sin sesión: el scramble publica su neto completo (decisión LB-5: «Neto, igual que el Ryder»).
    await comoEspectador(browser, baseURL, async ({ request: anonimo }) => {
      await expect(async () => {
        const res = await anonimo.get(`/api/torneo/${s.slug}/live`)
        expect(res.status()).toBe(200)
        const body = await res.json() as LiveApi
        expect(body.tournament.modo).toBe('neto')
        verificar(body, 'sin sesión')
      }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
    })
    // Con sesión (el organizador): la misma tabla.
    await expect(async () => {
      const res = await request.get(`/api/torneo/${s.slug}/neto`)
      expect(res.status()).toBe(200)
      verificar(await res.json() as LiveApi, 'con sesión')
    }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
  })

  test('el espectador sin cuenta ve las tres parejas en orden de neto', async ({ browser, baseURL }) => {
    test.skip(!s, 'depende del inicio del test anterior')
    await comoEspectador(browser, baseURL, async ({ abrir }) => {
      const { page, errores } = await abrir(`/torneo/${s.slug}/en-vivo`)
      expect(page.url()).toContain(`/torneo/${s.slug}/en-vivo`)
      // La tabla (no el filtro de grupos, que también lista los nombres): una fila por pareja, en orden de neto.
      const filas = page.locator('main table tbody tr').filter({ hasText: 'E2E Pareja' })
      await expect(filas).toHaveCount(3, { timeout: 30_000 })
      const esperado = [
        { nombre: 'E2E Pareja Tres', neto: '-3', bruto: '+6' },   // 42 − 9 = 33 contra par 36
        { nombre: 'E2E Pareja Dos', neto: '-1', bruto: '+1' },    // 37 − 2 = 35
        { nombre: 'E2E Pareja Uno', neto: 'E', bruto: '+4' },     // 40 − 4 = 36
      ]
      for (const [i, e] of esperado.entries()) {
        const celdas = (await filas.nth(i).locator('td').allInnerTexts()).map(t => t.replace(/[−–]/g, '-').trim())
        expect(celdas[0], `posición de ${e.nombre}`).toBe(String(i + 1))
        expect(celdas[1], `fila ${i + 1}`).toContain(e.nombre)
        expect(celdas.slice(2), `${e.nombre}: neto, bruto contra el par y hoyos jugados`).toEqual([e.neto, e.bruto, 'F'])
      }
      // Al abrir una pareja, su tarjeta muestra los golpes en los hoyos que jugó: 10 a 18, no 1 a 9.
      await filas.nth(0).click()
      const tarjeta = page.getByTestId('tarjeta-del-equipo')
      await expect(tarjeta).toBeVisible()
      await expect(tarjeta.getByLabel('42 golpes')).toBeVisible()
      await expect(tarjeta.getByRole('group', { name: 'Hoyos 10 a 18' })).toBeVisible()
      expect(errores).toEqual([])
    })
  })
})

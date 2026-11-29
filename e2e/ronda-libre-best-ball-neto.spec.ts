import { test, expect, type APIRequestContext, type Locator, type Page } from '@playwright/test'
import { adminClient, cleanupRondaFixture, DEFAULT_COURSE_ID, DEFAULT_COURSE_NAME, sinError } from './helpers/ronda-fixture'

/**
 * Ronda libre BEST BALL NETO — /ronda-libre/[codigo]
 *
 * ronda-libre-equipos-leaderboard cubre Best Ball y Scramble en GROSS y ronda-libre-neto-leaderboard cubre el neto
 * INDIVIDUAL; ningún E2E afirmaba el neto de un equipo de Best Ball (arrastre del 24-nov). Este spec crea la ronda por
 * la API REAL (la misma que llama el wizard, con la sesión del usuario e2e), carga los golpes con la service key y
 * verifica que la clasificación sale de la cadena completa:
 *
 *   índice → course handicap WHS del tee de la ronda (slope/113 + CR − par, un redondeo; al 100 %: la ronda libre no
 *   tiene porcentaje, decisión de producto 23-oct) → golpes por STROKE INDEX → neto de cada jugador por hoyo →
 *   el equipo toma la MEJOR bola NETA del hoyo (y, aparte, la mejor gross para la columna Gross) → orden por neto.
 *
 * Los números se calculan ACÁ a mano (no se importa el motor). Los jugadores están elegidos para que cada atajo
 * equivocado cambie el resultado:
 *  - jugar con el ÍNDICE redondeado en vez del course handicap: Ana (17,0 → CH 19) pierde el 2º golpe del hoyo 4
 *    (SI 1) y Los Robles quedan en E, no en −1;
 *  - repartir golpes por número de hoyo en vez de SI: Caro (CH 9) recibiría en los hoyos 1 y 3 y Los Coigües
 *    bajarían a −4;
 *  - sumar las dos bolas, o tomar el neto del jugador con mejor gross: cambia el total;
 *  - tomar el gross en el hoyo que anotó un solo jugador (el 5, solo Ana): Los Robles quedan en E;
 *  - ordenar por gross: el orden se da vuelta (Robles +2 · Coigües +3 en gross).
 *
 * Corre contra la app local + base de pruebas (`e2e-local.mjs`); borra sus rondas en afterAll.
 */

/** Los Leones en la base de pruebas: par y SI de los hoyos 1-5 (se verifican antes de afirmar). */
const PAR_1_A_5 = [4, 4, 3, 5, 4]
const SI_1_A_5 = [13, 7, 15, 1, 11]
const TEE_BLANCO = { slope: 129, rating: 71.6, par: 72 }

const rondasCreadas: string[] = []

interface Jugador {
  nombre: string
  indice: number
}

async function crearBestBallNeto(
  request: APIRequestContext,
  jugadores: Jugador[],
  equipos: { nombre: string; jugadorIndices: number[] }[],
): Promise<{ id: string; codigo: string }> {
  const res = await request.post('/api/ronda-libre/create', {
    data: {
      course_id: DEFAULT_COURSE_ID,
      course_name: DEFAULT_COURSE_NAME,
      tees: 'blanco',
      holes: 18,
      fecha: new Date().toISOString().slice(0, 10),
      hoyo_inicio: 1,
      formato_juego: 'best_ball',
      modo_juego: 'neto',
      admin_mode: true,
      jugadores: jugadores.map((j, i) => ({ nombre: j.nombre, handicap: j.indice, user_id: null, tees: 'blanco', is_guest: i > 0 })),
      equipos,
    },
  })
  const body = await res.json()
  expect(res.status(), `create best ball neto: ${JSON.stringify(body)}`).toBe(200)
  rondasCreadas.push(body.ronda_id)
  return { id: body.ronda_id, codigo: body.codigo }
}

async function anotar(rondaId: string, nombre: string, golpes: number[]): Promise<void> {
  const scores = Object.fromEntries(golpes.map((g, i) => [String(i + 1), g]))
  const filas = await sinError(
    `scores de ${nombre}`,
    adminClient().from('ronda_libre_jugadores').update({ scores }).eq('ronda_id', rondaId).eq('nombre', nombre).select('id'),
  )
  expect(filas, `jugador ${nombre} en la ronda`).toHaveLength(1)
}

/** Course handicap WHS 18 hoyos al 100 %, escrito a mano. */
function ch(indice: number): number {
  return Math.round(indice * (TEE_BLANCO.slope / 113) + (TEE_BLANCO.rating - TEE_BLANCO.par))
}

/** Golpes recibidos en un hoyo de SI `si` con course handicap `c` en 18 hoyos (WHS 6.2). */
function golpesEnHoyo(c: number, si: number): number {
  return Math.floor(c / 18) + (si <= c % 18 ? 1 : 0)
}

function fmt(n: number): string {
  return n === 0 ? 'E' : n > 0 ? `+${n}` : String(n)
}

/** Mejor bola por hoyo (neto y gross por separado) vs par de los hoyos que anotó alguien, a mano. */
function equipoVsPar(miembros: { indice: number; golpes: number[] }[]): { neto: number; gross: number; thru: number } {
  let neto = 0
  let gross = 0
  let thru = 0
  for (let h = 0; h < PAR_1_A_5.length; h++) {
    const conGolpe = miembros.filter(m => m.golpes[h] != null)
    if (conGolpe.length === 0) continue
    thru++
    neto += Math.min(...conGolpe.map(m => m.golpes[h] - golpesEnHoyo(ch(m.indice), SI_1_A_5[h]))) - PAR_1_A_5[h]
    gross += Math.min(...conGolpe.map(m => m.golpes[h])) - PAR_1_A_5[h]
  }
  return { neto, gross, thru }
}

/** La tarjeta de clasificación de equipos: la caja más interna con el rótulo del formato y la columna Thru. */
function tablaDeEquipos(page: Page): Locator {
  return page
    .locator('div')
    .filter({ has: page.getByText('Best Ball', { exact: true }) })
    .filter({ has: page.getByText('Thru', { exact: true }) })
    .last()
}

function filaDe(tabla: Locator, equipo: string): Locator {
  return tabla.locator(':scope > div').filter({ hasText: equipo })
}

/**
 * Cabecera de columnas de la tabla (2ª hija: la 1ª es el título con el badge del modo). textContent y no innerText:
 * la cabecera va en mayúsculas por CSS y innerText devolvería "POS".
 */
async function cabecera(tabla: Locator): Promise<string[]> {
  return (await tabla.locator(':scope > div').nth(1).locator(':scope > span').allTextContents()).map(t => t.trim())
}

/** Celdas de la fila en neto: posición, equipo (+ jugadores), neto, gross, thru. */
async function celdas(fila: Locator): Promise<string[]> {
  const grid = fila.locator(':scope > div').first()
  return (await grid.locator(':scope > *').allInnerTexts()).map(t => t.trim())
}

test.describe('Ronda libre Best Ball neto — clasificación', () => {
  test.beforeAll(async () => {
    const hoyos = await sinError(
      'par y SI de Los Leones',
      adminClient().from('course_holes').select('numero, par, stroke_index').eq('course_id', DEFAULT_COURSE_ID).order('numero'),
    )
    expect((hoyos ?? []).reduce((a, h) => a + h.par, 0), 'par total de Los Leones (18 hoyos)').toBe(TEE_BLANCO.par)
    // Si la cancha de pruebas cambia, los netos de abajo dejan de ser ciertos: fallar acá, no en un número raro.
    const primeros = (hoyos ?? []).slice(0, PAR_1_A_5.length)
    expect(primeros.map(h => h.par), 'par de Los Leones hoyos 1-5').toEqual(PAR_1_A_5)
    expect(primeros.map(h => h.stroke_index), 'SI de Los Leones hoyos 1-5').toEqual(SI_1_A_5)
    const tee = await sinError(
      'tee blanco de Los Leones',
      adminClient().from('course_tees').select('slope, rating, par_total').eq('course_id', DEFAULT_COURSE_ID).eq('nombre', 'blanco').single(),
    )
    expect([tee?.slope, Number(tee?.rating), tee?.par_total], 'slope, CR y par del tee blanco').toEqual([
      TEE_BLANCO.slope,
      TEE_BLANCO.rating,
      TEE_BLANCO.par,
    ])
  })

  test.afterAll(async () => {
    for (const id of rondasCreadas) await cleanupRondaFixture(id)
  })

  test('mejor bola NETA por hoyo con course handicap WHS y SI; orden por neto, columna Gross aparte', async ({ page }) => {
    // CH = round(índice × 129/113 − 0,4): Ana 17,0 → 19,01 → 19 · Beto 2,0 → 1,88 → 2 · Caro 8,0 → 8,73 → 9 ·
    // Dani 25,0 → 28,14 → 28. Ningún valor queda cerca de ,5: el redondeo no es frontera.
    const robles = [
      // Ana anota además el hoyo 5 (sola): cuenta para el equipo con SU neto (5 − 1 golpe en SI 11 = 4, E), no con
      // su gross (+1). Si el motor tomara el gross en un hoyo de una sola bola, Los Robles quedarían en E.
      { nombre: 'Ana Roble', indice: 17.0, golpes: [5, 5, 4, 6, 5] },
      { nombre: 'Beto Roble', indice: 2.0, golpes: [4, 4, 3, 6] },
    ]
    const coigues = [
      { nombre: 'Caro Coigüe', indice: 8.0, golpes: [4, 6, 3, 6] },
      { nombre: 'Dani Coigüe', indice: 25.0, golpes: [5, 6, 3, 6] },
    ]
    expect([...robles, ...coigues].map(j => ch(j.indice)), 'course handicaps a mano').toEqual([19, 2, 9, 28])

    // A mano (par 4, 4, 3, 5, 4 · SI 13, 7, 15, 1, 11):
    //   Robles  neto: Ana 4,4,3,4,4 · Beto 4,4,3,5 → mejor 4,4,3,4,4 = 19 vs 20 = −1 · gross 4,4,3,6,5 → +2 · Thru 5
    //   Coigües neto: Caro 4,5,3,5 · Dani 4,4,2,4 → mejor 4,4,2,4 = 14 vs 16 = −2 · gross 4,6,3,6 → +3 · Thru 4
    const esperadoRobles = equipoVsPar(robles)
    const esperadoCoigues = equipoVsPar(coigues)
    expect(esperadoRobles, 'Robles a mano').toEqual({ neto: -1, gross: 2, thru: 5 })
    expect(esperadoCoigues, 'Coigües a mano').toEqual({ neto: -2, gross: 3, thru: 4 })

    const jugadores = [...robles, ...coigues]
    const { id, codigo } = await crearBestBallNeto(page.request, jugadores, [
      { nombre: 'Los Robles', jugadorIndices: [0, 1] },
      { nombre: 'Los Coigües', jugadorIndices: [2, 3] },
    ])

    // La API grabó a cada jugador con su índice y a los equipos sin hándicap propio (Best Ball juega cada bola).
    const filasJugadores = await sinError(
      'jugadores de la ronda',
      adminClient().from('ronda_libre_jugadores').select('nombre, handicap').eq('ronda_id', id),
    )
    for (const j of jugadores) {
      const fila = (filasJugadores ?? []).find(f => f.nombre === j.nombre)
      expect(Number(fila?.handicap), `índice guardado de ${j.nombre}`).toBe(j.indice)
    }
    const equipos = await sinError(
      'equipos de la ronda',
      adminClient().from('ronda_equipos').select('nombre, handicap_equipo').eq('ronda_id', id),
    )
    expect((equipos ?? []).map(e => e.nombre).sort()).toEqual(['Los Coigües', 'Los Robles'])
    for (const e of equipos ?? []) expect(e.handicap_equipo, `Best Ball sin hándicap de equipo (${e.nombre})`).toBeNull()

    for (const j of jugadores) await anotar(id, j.nombre, j.golpes)

    const pageErrors: string[] = []
    page.on('pageerror', e => pageErrors.push(e.message))
    await page.goto(`/ronda-libre/${codigo}`, { waitUntil: 'domcontentloaded' })

    const tabla = tablaDeEquipos(page)
    await expect(tabla).toBeVisible({ timeout: 20_000 })
    // En neto la tabla trae las dos columnas: Neto (la que ordena) y Gross; el badge del título dice «Neto».
    await expect.poll(() => cabecera(tabla)).toEqual(['Pos', 'Equipo', 'Neto', 'Gross', 'Thru'])
    await expect(tabla.getByText('Neto', { exact: true })).toHaveCount(2)

    const filaCoigues = filaDe(tabla, 'Los Coigües')
    const filaRobles = filaDe(tabla, 'Los Robles')
    await expect(filaCoigues).toHaveCount(1)
    await expect(filaRobles).toHaveCount(1)

    // expect.poll: la vista puede repintar (datos públicos → con sesión) justo en la lectura.
    await expect
      .poll(async () => {
        const [pos, equipo, neto, gross, thru] = await celdas(filaCoigues)
        return [pos, equipo.includes('Caro Coigüe · Dani Coigüe'), neto, gross, thru]
      })
      .toEqual(['1', true, fmt(esperadoCoigues.neto), fmt(esperadoCoigues.gross), String(esperadoCoigues.thru)])
    await expect
      .poll(async () => {
        const [pos, equipo, neto, gross, thru] = await celdas(filaRobles)
        return [pos, equipo.includes('Ana Roble · Beto Roble'), neto, gross, thru]
      })
      .toEqual(['2', true, fmt(esperadoRobles.neto), fmt(esperadoRobles.gross), String(esperadoRobles.thru)])

    // El líder por neto va arriba en el DOM, aunque en gross vaya atrás.
    const texto = await tabla.innerText()
    expect(texto.indexOf('Los Coigües')).toBeLessThan(texto.indexOf('Los Robles'))

    // Tocar el equipo abre las tarjetas de sus jugadores; volver a tocar la cierra.
    await filaCoigues.getByRole('button').first().click()
    await expect(filaCoigues.getByText('Caro Coigüe').nth(1)).toBeVisible()
    await expect(filaCoigues.getByText('Dani Coigüe').nth(1)).toBeVisible()
    await filaCoigues.getByRole('button').first().click()
    await expect(filaCoigues.getByText('Dani Coigüe')).toHaveCount(1)

    expect(pageErrors, 'errores JS en la vista de la ronda').toEqual([])
  })
})

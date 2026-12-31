import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test'
import { erroresDePagina } from './helpers/torneo-por-grupos'
import { anotarLoCompartido, compartir } from './helpers/compartir-imagen'
import { adminClient, cleanupRondaFixture, DEFAULT_COURSE_ID, DEFAULT_COURSE_NAME, getTestUserId, sinError } from './helpers/ronda-fixture'

/**
 * Skins de ronda libre (gross y neto, con pozo) — /ronda-libre/[codigo]
 *
 * Ningún E2E cubría el Skins: es el único formato de ronda libre que reparte PLATA, y un arrastre mal contado le
 * cambia a quién le paga cada uno. Este spec crea la ronda por la API REAL (la misma del wizard, con la sesión del
 * usuario e2e y las reglas del skins), carga los golpes con la service key y verifica lo que ve el grupo:
 *
 *  - Cerrada: titular, encabezado, skins y detalle de cada jugador, y la liquidación del pozo peso a peso.
 *  - «Hoyo a hoyo»: el arrastre (empate → el siguiente vale más) y el reparto del último hoyo.
 *  - En curso: lo que vale el hoyo que viene después de dos empates seguidos.
 *  - Neto (abajo, `GOLPES_NETO`): golpes de hándicap, validación y último empate que se pierde.
 *
 * Los esperados se calculan ACÁ a mano (no con el motor: un test que llama al código que prueba no discrimina).
 * La ronda está armada para que cada atajo equivocado cambie el resultado:
 *  - Arrastre que no acumula (cada hoyo vale 1): Caro ganaría 1 en el 6 y Ana quedaría segunda.
 *  - La X de Caro en el 4 contada como «sin anotar»: el 4 queda abierto, no hay liquidación («Quedaron hoyos sin
 *    resolver»).
 *  - Empate del último hoyo que se pierde en vez de repartirse: Beto 3, Caro 3 → «Empate entre…».
 *  - Pozo repartido sin el resto mayor: los cobros sumarían $29.999.
 *
 * Corre contra la app local + base de pruebas (`e2e-local.mjs`); borra sus rondas en afterAll.
 */

/** Los Leones en la base de pruebas: par de los hoyos 1-9 (se verifica contra la base antes de afirmar). */
const PAR_1_A_9 = [4, 4, 3, 5, 4, 3, 4, 4, 5]

const X = 'X' as const
type Golpe = number | typeof X

/**
 * Hoyo:   1  2  3  4  5  6  7  8  9
 * Ana:    4  4  4  6  4  4  5  5  5
 * Beto:   5  4  3  6  5  4  4  5  5
 * Caro:   5  5  4  X  4  3  5  5  6
 *
 * 1 Ana (vale 1) · 2 empate Ana/Beto → arrastre · 3 Beto (vale 2) · 4 empate Ana/Beto, Caro levantó → arrastre ·
 * 5 empate Ana/Caro → arrastre · 6 Caro (vale 3) · 7 Beto (vale 1) · 8 los tres 5 → arrastre ·
 * 9 Ana y Beto 5 (vale 2): último hoyo, se reparte 1 y 1.
 * Skins: Ana 1+1 = 2 · Beto 2+1+1 = 4 · Caro 3. Total 9.
 */
const GOLPES: Record<string, Golpe[]> = {
  'Ana Pérez': [4, 4, 4, 6, 4, 4, 5, 5, 5],
  'Beto Rojas': [5, 4, 3, 6, 5, 4, 4, 5, 5],
  'Caro Soto': [5, 5, 4, X, 4, 3, 5, 5, 6],
}
const NOMBRES = Object.keys(GOLPES)

/**
 * Neto al 80 % con validación (con arrastre, el ganador necesita par neto o mejor en el hoyo siguiente) y último empate
 * que se pierde. Tee blanco, 9 hoyos: CH = índice/2 × 128/113 + (36,2 − 36).
 *   Ana 6,0 → 3,60 · Beto 17,0 → 9,83 · Caro 24,0 → 13,79. Al 80 %: 3, 8 y 11. A la diferencia del más bajo: 0, 5 y 8.
 * SI de los hoyos 1-9 [13, 7, 15, 1, 11, 17, 3, 9, 5], en orden de dificultad: 4, 7, 9, 2, 8, 5, 1, 3, 6.
 * Beto recibe en 4, 7, 9, 2 y 8; Caro en todos menos el 6.
 *
 * Neto:  1  2  3  4  5  6  7  8  9
 * Ana:   4  4  3  6  4  4  4  5  5
 * Beto:  5  4  4  5  4  3  4  4  5
 * Caro:  4  5  2  6  5  4  3  5  6
 *
 * 1 empate Ana/Caro · 2 empate Ana/Beto (valía 2) · 3 Caro (valía 3), pero hace 6 netos en el 4 (par 5) y no valida ·
 * 4 Beto (vale 4), valida con 4 en el 5 · 5 empate Ana/Beto · 6 Beto (vale 2), valida con 5 golpes y 4 netos en el 7
 * · 7 Caro (vale 1, sin arrastre no necesita validar) · 8 Beto (vale 1) · 9 empate Ana/Beto: se pierde.
 * Skins: Beto 7 · Caro 1 · Ana 0 = 8. Pozo $30.000 → skin a $3.750.
 *
 * Qué cambia cada error: en gross Ana gana el 1; sin el 80 % (golpes 0, 6 y 10), o con el hándicap entero en vez de la
 * diferencia, Caro hace 5 netos en el 4, valida y cobra los 3 del hoyo 3; sin validación también los cobra; validando
 * con golpes en vez de netos, Beto no valida el 6.
 */
const INDICES = { 'Ana Pérez': 6, 'Beto Rojas': 17, 'Caro Soto': 24 }
const SI_1_A_9 = [13, 7, 15, 1, 11, 17, 3, 9, 5]
const GOLPES_NETO: Record<string, Golpe[]> = {
  'Ana Pérez': [4, 4, 3, 6, 4, 4, 4, 5, 5],
  'Beto Rojas': [5, 5, 4, 6, 4, 3, 5, 5, 6],
  'Caro Soto': [5, 6, 3, 7, 6, 4, 4, 6, 7],
}
const REGLAS_NETO = { modo: 'neto', hcpPct: 80, validacion: true, empateUltimoHoyo: 'se_pierde', indices: INDICES } as const

const POZO_POR_JUGADOR = 10_000
/**
 * Pozo $30.000 / 9 skins. Resto mayor: Ana 2/9 → 6.666,67 · Beto 4/9 → 13.333,33 · Caro 3/9 → 10.000.
 * Pisos 6.666 + 13.333 + 10.000 = 29.999; el peso que falta va al resto más grande (Ana, ,67).
 */
const COBRA = { ana: 6_667, beto: 13_333, caro: 10_000 }
/** Pesos chilenos como los escribe la app: «$13.333». */
const pesos = (n: number) => `$${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`

const rondasCreadas: string[] = []
/** Usuario e2e agregado como probador por este spec (se saca en afterAll); `null` si ya podía crear skins. */
let probadorAgregado: string | null = null

/**
 * Skins se crea solo con permiso de la Timba (admin o fila en `timba_probadores`, base de pruebas). Si el usuario e2e
 * no lo tiene, el spec lo agrega y lo saca al final: el permiso no es lo que se prueba acá.
 */
async function asegurarPermisoDeSkins(): Promise<void> {
  const userId = await getTestUserId()
  const ya = await sinError('probador e2e', adminClient().from('timba_probadores').select('user_id').eq('user_id', userId))
  if ((ya ?? []).length > 0) return
  await sinError('agregar probador e2e', adminClient().from('timba_probadores').insert({ user_id: userId }).select('user_id'))
  probadorAgregado = userId
}

/** Lo que cambia entre los skins de este spec; sin opciones, gross con reparto del último hoyo. */
interface OpcionesDelSkins {
  modo?: 'gross' | 'neto'
  hcpPct?: number
  empateUltimoHoyo?: 'repartir' | 'se_pierde'
  validacion?: boolean
  /** Índice de cada jugador; ausente = sin hándicap. */
  indices?: Record<string, number>
}

function pedirSkins(request: APIRequestContext, o: OpcionesDelSkins = {}): Promise<APIResponse> {
  const modo = o.modo ?? 'gross'
  return request.post('/api/ronda-libre/create', {
    data: {
      course_id: DEFAULT_COURSE_ID,
      course_name: DEFAULT_COURSE_NAME,
      tees: 'blanco',
      holes: 9,
      fecha: new Date().toISOString().slice(0, 10),
      hoyo_inicio: 1,
      formato_juego: 'skins',
      modo_juego: modo,
      admin_mode: true,
      jugadores: NOMBRES.map((nombre, i) => ({ nombre, handicap: o.indices?.[nombre] ?? null, user_id: null, tees: 'blanco', is_guest: i > 0 })),
      reglas_juego: {
        version: 1,
        modo,
        hcpPct: o.hcpPct ?? 100,
        empateUltimoHoyo: o.empateUltimoHoyo ?? 'repartir',
        validacion: o.validacion ?? false,
        pozoPorJugador: POZO_POR_JUGADOR,
        puntitos: [],
      },
    },
  })
}

async function crearSkins(request: APIRequestContext, o: OpcionesDelSkins = {}): Promise<{ id: string; codigo: string }> {
  const res = await pedirSkins(request, o)
  const body = await res.json()
  expect(res.status(), `create skins: ${JSON.stringify(body)}`).toBe(200)
  rondasCreadas.push(body.ronda_id)
  return { id: body.ronda_id, codigo: body.codigo }
}

/**
 * Golpes de los hoyos 1..hasta de cada jugador (`hastaPor` pisa el tope de alguno); la X va en `fuera_del_hoyo`,
 * nunca dentro de `scores`.
 */
async function anotar(rondaId: string, hasta: number, hastaPor: Record<string, number> = {}, tarjetas = GOLPES): Promise<void> {
  for (const nombre of NOMBRES) {
    const golpes = tarjetas[nombre].slice(0, hastaPor[nombre] ?? hasta)
    const scores: Record<string, number> = {}
    const fuera: Record<string, true> = {}
    golpes.forEach((g, i) => {
      if (g === X) fuera[String(i + 1)] = true
      else scores[String(i + 1)] = g
    })
    const filas = await sinError(
      `golpes de ${nombre}`,
      adminClient().from('ronda_libre_jugadores').update({ scores, fuera_del_hoyo: fuera }).eq('ronda_id', rondaId).eq('nombre', nombre).select('id'),
    )
    expect(filas, `jugador ${nombre} en la ronda`).toHaveLength(1)
  }
}

/**
 * Skins del usuario e2e que dejó una corrida cortada antes de su afterAll (solo este spec los crea). Sale por
 * `cleanupRondaFixture`, que borra la ronda en cascada: borrar primero los jugadores de un skins con golpes lo
 * rechaza la base (SKINS_CONGELADO).
 */
async function barrerSkinsHuerfanos(creadorId: string): Promise<void> {
  const viejos = await sinError(
    'skins huérfanos',
    adminClient().from('rondas_libres').select('id').eq('creador_id', creadorId).eq('formato_juego', 'skins'),
  )
  for (const r of viejos ?? []) await cleanupRondaFixture(r.id)
}

async function cerrar(rondaId: string): Promise<void> {
  await sinError('cerrar la ronda', adminClient().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', rondaId).select('id'))
}

test.describe('Ronda libre: Skins con pozo', () => {
  test.beforeAll(async () => {
    // La ronda está diseñada sobre estos pares: si la base cambia, el diseño de los hoyos deja de valer.
    const hoyos = await sinError(
      'pares de Los Leones',
      adminClient().from('course_holes').select('numero, par, stroke_index').eq('course_id', DEFAULT_COURSE_ID).lte('numero', 9).order('numero'),
    )
    expect((hoyos ?? []).map(h => h.stroke_index), 'SI de los hoyos 1-9 de Los Leones').toEqual(SI_1_A_9)
    expect((hoyos ?? []).map(h => h.par), 'par de los hoyos 1-9 de Los Leones').toEqual(PAR_1_A_9)
    const tee = await sinError(
      'tee blanco de Los Leones',
      adminClient().from('course_tees').select('front_slope_rating, front_course_rating').eq('course_id', DEFAULT_COURSE_ID).eq('nombre', 'blanco').single(),
    )
    expect(tee, 'slope y rating de la ida, tee blanco').toEqual({ front_slope_rating: 128, front_course_rating: 36.2 })
    // Corridas cortadas antes de su afterAll dejan sus skins (solo este spec crea skins con el usuario e2e).
    await barrerSkinsHuerfanos(await getTestUserId())
    await asegurarPermisoDeSkins()
  })

  test.afterAll(async () => {
    try {
      for (const id of rondasCreadas) await cleanupRondaFixture(id)
      // Por si la API creó la ronda que el test del jugador sin índice espera rechazada.
      await barrerSkinsHuerfanos(await getTestUserId())
    } finally {
      if (probadorAgregado) await sinError('sacar probador e2e', adminClient().from('timba_probadores').delete().eq('user_id', probadorAgregado).select('user_id'))
    }
  })

  test('cerrada: gana Beto con 4 skins y la liquidación cuadra peso a peso', async ({ page, request }) => {
    const errores = erroresDePagina(page)
    await anotarLoCompartido(page)
    const ronda = await crearSkins(request)

    // Lo que guardó la creación: el orden de los jugadores del skins es el del grupo.
    const guardada = await sinError(
      'reglas guardadas',
      adminClient().from('rondas_libres').select('formato_juego, reglas_juego').eq('id', ronda.id).single(),
    )
    expect(guardada?.formato_juego).toBe('skins')
    const reglas = guardada?.reglas_juego as { config: { pozoPorJugador: number; empateUltimoHoyo: string }; jugadorIds: string[] }
    expect(reglas.config.pozoPorJugador).toBe(POZO_POR_JUGADOR)
    expect(reglas.config.empateUltimoHoyo).toBe('repartir')
    const filasJugadores = await sinError(
      'jugadores de la ronda',
      adminClient().from('ronda_libre_jugadores').select('id, nombre').eq('ronda_id', ronda.id),
    )
    const nombrePorId = new Map((filasJugadores ?? []).map(j => [j.id, j.nombre]))
    expect(reglas?.jugadorIds.map(id => nombrePorId.get(id)), 'jugadorIds en el orden del grupo').toEqual(NOMBRES)

    await anotar(ronda.id, 9)
    await cerrar(ronda.id)

    await page.goto(`/ronda-libre/${ronda.codigo}`)
    const resultado = page.getByRole('region', { name: 'Resultado final' })
    await expect(resultado).toBeVisible({ timeout: 20_000 })

    // La imagen sale, y el mensaje que la acompaña lleva la liquidación.
    const imagen = await compartir(page, ronda.codigo, 'Resultado', 'skins-resultado')
    expect(imagen.text).toContain('Beto')
    await compartir(page, ronda.codigo, 'Foto', 'skins-foto')
    await page.reload()
    await expect(resultado).toBeVisible({ timeout: 20_000 })

    await expect(resultado.getByText('Skins · Gross · Pozo $30.000', { exact: true })).toBeVisible()
    await expect(resultado.getByRole('heading', { level: 2 })).toHaveText('Ganó Beto')
    await expect(resultado.getByText('Con 4 skins.', { exact: true })).toBeVisible()

    // Ranking: puesto, nombre, de dónde salen los skins y el total, en orden.
    const filas = resultado.getByRole('list', { name: 'Skins', exact: true }).getByRole('listitem')
    await expect(filas).toHaveCount(3)
    const ranking = (await filas.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
    expect(ranking[0]).toMatch(/^1 Beto Hoyos 3 y 7 · reparto del 9 \(1\) 4 skins$/)
    expect(ranking[1]).toMatch(/^2 Caro Hoyo 6 3 skins$/)
    expect(ranking[2]).toMatch(/^3 Ana Hoyo 1 · reparto del 9 \(1\) 2 skins$/)

    // Liquidación: valor del skin, y por jugador lo que cobra y su neto (de más a menos).
    await expect(resultado.getByRole('heading', { name: 'Liquidación' })).toBeVisible()
    await expect(resultado.getByText('Pozo $30.000 · 3 × $10.000 · skin a $3.333', { exact: true })).toBeVisible()
    const liquidacion = resultado.getByRole('region', { name: 'Liquidación' }).getByRole('listitem')
    await expect(liquidacion).toHaveCount(3)
    const lineas = (await liquidacion.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
    expect(lineas).toEqual([
      `Beto Cobra ${pesos(COBRA.beto)} Gana ${pesos(COBRA.beto - POZO_POR_JUGADOR)}`,
      `Caro Cobra ${pesos(COBRA.caro)} Queda igual`,
      `Ana Cobra ${pesos(COBRA.ana)} Pierde ${pesos(POZO_POR_JUGADOR - COBRA.ana)}`,
    ])

    // Hoyo a hoyo: los arrastres y el reparto, como los oye un lector de pantalla.
    await resultado.getByRole('button', { name: 'Hoyo a hoyo' }).click()
    await expect(page.getByRole('button', { name: 'Volver al resultado' })).toBeVisible()
    const hoyo = (n: number) => page.getByRole('listitem', { name: new RegExp(`^Hoyo ${n}:`) })
    await expect(hoyo(1)).toHaveAccessibleName(/^Hoyo 1: lo ganó Ana( Pérez)?$/)
    await expect(hoyo(2)).toHaveAccessibleName('Hoyo 2: empate, pasa al siguiente')
    await expect(hoyo(3)).toHaveAccessibleName(/^Hoyo 3: lo ganó Beto( Rojas)?, valía 2 skins$/)
    await expect(hoyo(4)).toHaveAccessibleName('Hoyo 4: empate, pasa al siguiente')
    await expect(hoyo(5)).toHaveAccessibleName('Hoyo 5: empate, pasa al siguiente, valía 2 skins')
    await expect(hoyo(6)).toHaveAccessibleName(/^Hoyo 6: lo ganó Caro( Soto)?, valía 3 skins$/)
    await expect(hoyo(7)).toHaveAccessibleName(/^Hoyo 7: lo ganó Beto( Rojas)?$/)
    await expect(hoyo(8)).toHaveAccessibleName('Hoyo 8: empate, pasa al siguiente')
    await expect(hoyo(9)).toHaveAccessibleName(/^Hoyo 9: se reparte entre Ana( Pérez)? y Beto( Rojas)?, valía 2 skins$/)

    expect(errores, `errores de cliente: ${errores.join(' | ')}`).toEqual([])
  })

  test('en curso: tras dos empates seguidos el hoyo 6 vale 3 skins, lo lleva Ana y no hay liquidación', async ({ page, request }) => {
    const errores = erroresDePagina(page)
    const ronda = await crearSkins(request)
    // Hasta el 5 los tres; en el 6 solo anotó Ana (4): el hoyo está en juego y lo lleva ella.
    await anotar(ronda.id, 5, { 'Ana Pérez': 6 })

    await page.goto(`/ronda-libre/${ronda.codigo}`)
    const hoyo6 = page.getByRole('listitem', { name: /^Hoyo 6:/ })
    await expect(hoyo6).toHaveAccessibleName(
      /^Hoyo 6: en juego, vale 3 skins\. Mejor gross hasta ahora: 4, lo lleva Ana( Pérez)?$/, { timeout: 20_000 },
    )
    await expect(page.getByRole('listitem', { name: /^Hoyo 5:/ })).toHaveAccessibleName('Hoyo 5: empate, pasa al siguiente, valía 2 skins')
    await expect(page.getByRole('listitem', { name: /^Hoyo 3:/ })).toHaveAccessibleName(/^Hoyo 3: lo ganó Beto( Rojas)?, valía 2 skins$/)
    await expect(page.getByRole('listitem', { name: /^Hoyo 9:/ })).toHaveAccessibleName('Hoyo 9: por jugar')
    await expect(page.getByRole('listitem', { name: /^Hoyo 7:/ })).toHaveAccessibleName('Hoyo 7: por jugar')

    // Sin cerrar no hay resultado final ni liquidación.
    await expect(page.getByRole('region', { name: 'Resultado final' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Liquidación' })).toHaveCount(0)

    expect(errores, `errores de cliente: ${errores.join(' | ')}`).toEqual([])
  })

  test('neto cerrada: golpes por hándicap, el que no valida no cobra y el último empate se pierde', async ({ page, request }) => {
    const errores = erroresDePagina(page)
    const ronda = await crearSkins(request, REGLAS_NETO)
    await anotar(ronda.id, 9, {}, GOLPES_NETO)
    await cerrar(ronda.id)

    await page.goto(`/ronda-libre/${ronda.codigo}`)
    const resultado = page.getByRole('region', { name: 'Resultado final' })
    await expect(resultado).toBeVisible({ timeout: 20_000 })
    await expect(resultado.getByText('Skins · Neto · Pozo $30.000', { exact: true })).toBeVisible()
    await expect(resultado.getByRole('heading', { level: 2 })).toHaveText('Ganó Beto')
    await expect(resultado.getByText('Con 7 skins.', { exact: true })).toBeVisible()

    const filas = resultado.getByRole('list', { name: 'Skins', exact: true }).getByRole('listitem')
    await expect(filas).toHaveCount(3)
    expect((await filas.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())).toEqual([
      '1 Beto Hoyos 4, 6 y 8 7 skins',
      '2 Caro Hoyo 7 1 skin',
      '3 Ana 0 skins',
    ])

    await expect(resultado.getByText('Pozo $30.000 · 3 × $10.000 · skin a $3.750', { exact: true })).toBeVisible()
    const liquidacion = resultado.getByRole('region', { name: 'Liquidación' }).getByRole('listitem')
    await expect(liquidacion).toHaveCount(3)
    expect((await liquidacion.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())).toEqual([
      'Beto Cobra $26.250 Gana $16.250',
      'Caro Cobra $3.750 Pierde $6.250',
      'Ana Cobra $0 Pierde $10.000',
    ])

    await resultado.getByRole('button', { name: 'Hoyo a hoyo' }).click()
    await expect(page.getByRole('button', { name: 'Volver al resultado' })).toBeVisible()
    const hoyo = (n: number) => page.getByRole('listitem', { name: new RegExp(`^Hoyo ${n}:`) })
    await expect(hoyo(1)).toHaveAccessibleName('Hoyo 1: empate, pasa al siguiente')
    await expect(hoyo(2)).toHaveAccessibleName('Hoyo 2: empate, pasa al siguiente, valía 2 skins')
    await expect(hoyo(3)).toHaveAccessibleName('Hoyo 3: el ganador no validó, pasa al siguiente, valía 3 skins')
    await expect(hoyo(4)).toHaveAccessibleName(/^Hoyo 4: lo ganó Beto( Rojas)?, valía 4 skins$/)
    await expect(hoyo(5)).toHaveAccessibleName('Hoyo 5: empate, pasa al siguiente')
    await expect(hoyo(6)).toHaveAccessibleName(/^Hoyo 6: lo ganó Beto( Rojas)?, valía 2 skins$/)
    await expect(hoyo(7)).toHaveAccessibleName(/^Hoyo 7: lo ganó Caro( Soto)?$/)
    await expect(hoyo(8)).toHaveAccessibleName(/^Hoyo 8: lo ganó Beto( Rojas)?$/)
    await expect(hoyo(9)).toHaveAccessibleName('Hoyo 9: nadie lo cobra')

    expect(errores, `errores de cliente: ${errores.join(' | ')}`).toEqual([])
  })

  test('neto en curso: el hoyo con arrastre queda por validar y el mejor neto descuenta los golpes', async ({ page, request }) => {
    const errores = erroresDePagina(page)
    const ronda = await crearSkins(request, REGLAS_NETO)
    // Tres hoyos completos; en el 4 solo anotó Beto: 6 golpes, 5 netos.
    await anotar(ronda.id, 3, { 'Beto Rojas': 4 }, GOLPES_NETO)

    await page.goto(`/ronda-libre/${ronda.codigo}`)
    const hoyo = (n: number) => page.getByRole('listitem', { name: new RegExp(`^Hoyo ${n}:`) })
    await expect(hoyo(3)).toHaveAccessibleName(/^Hoyo 3: Caro( Soto)? lo gana si valida en el siguiente, valía 3 skins$/, { timeout: 20_000 })
    await expect(hoyo(4)).toHaveAccessibleName(/Mejor neto hasta ahora: 5, lo lleva Beto( Rojas)?$/)
    await expect(page.getByRole('region', { name: 'Resultado final' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Liquidación' })).toHaveCount(0)

    expect(errores, `errores de cliente: ${errores.join(' | ')}`).toEqual([])
  })

  test('neto con un jugador sin índice: la API lo rechaza, dice quién es y no deja una ronda a medias', async ({ request }) => {
    const deSkins = async () => (await sinError(
      'skins del usuario e2e',
      adminClient().from('rondas_libres').select('id').eq('creador_id', await getTestUserId()).eq('formato_juego', 'skins'),
    ) ?? []).map(r => r.id).sort()
    const antes = await deSkins()
    const res = await pedirSkins(request, { ...REGLAS_NETO, indices: { 'Ana Pérez': 6, 'Beto Rojas': 17 } })
    expect(res.status()).toBe(400)
    expect((await res.json()).error).toBe('Falta el índice de Caro Soto.')
    expect(await deSkins()).toEqual(antes)
  })
})

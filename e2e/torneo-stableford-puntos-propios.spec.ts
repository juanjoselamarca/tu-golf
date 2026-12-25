import { test, expect } from '@playwright/test'
import { adminDePruebas, simulacionHabilitada } from './helpers/simulacion-lb/base'
import { confirmarInicio } from './helpers/torneo-por-grupos'
import { getTestUserId } from './helpers/ronda-fixture'
import { tapNav } from './helpers/tap-nav'
import { borrarTorneosDePrueba, capturar, fechaEn, listaParaPegar, PREFIJO_TOQUES } from './helpers/crear-torneo-toques'
import { entrarAlEditorDesdeCero, irAlPaso, llenarTorneoPorElEditor } from './helpers/organizador-editor'

/**
 * Stableford con puntos propios de punta a punta (19-dic-2026): crear el torneo con su tabla, inscribir, armar grupos,
 * iniciarlo, anotar un hoyo y ver en el leaderboard los puntos de la tabla del torneo, no los oficiales.
 *
 * La tabla elegida no coincide con la oficial en NINGÚN resultado (y lleva negativos): cualquier golpe anotado da otro
 * puntaje con la oficial, así que un camino que la perdiera en el medio (publicar, iniciar, el scorer, el en vivo) se ve.
 *
 * Solo contra la app local y la base de pruebas (`scripts/test-db/e2e-local.mjs`), con las dos migraciones
 * 20261219120000 y 20261219130000 aplicadas.
 */
test.describe.configure({ mode: 'serial' })
test.skip(!simulacionHabilitada(), 'solo contra la app local y la base de pruebas (scripts/test-db/e2e-local.mjs)')
test.setTimeout(6 * 60_000)

const NOMBRE = `${PREFIJO_TOQUES} Stableford propios`
// Oficial R&A: 5 / 4 / 3 / 2 / 1 / 0. Esta difiere en cada fila.
const PROPIA = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 0, double_or_worse: -1 }
const OFICIAL = { albatross_or_better: 5, eagle: 4, birdie: 3, par: 2, bogey: 1, double_or_worse: 0 }
type Tabla = typeof PROPIA

/** Puntos Stableford gross de un hoyo con la tabla dada. */
function puntos(golpes: number, par: number, t: Tabla): number {
  const d = golpes - par
  if (d <= -3) return t.albatross_or_better
  if (d === -2) return t.eagle
  if (d === -1) return t.birdie
  if (d === 0) return t.par
  if (d === 1) return t.bogey
  return t.double_or_worse
}

/** Cada fila del en vivo (`JugadorEnVivo`: `name`, `points_total`), donde esté anidada. */
function filasConPuntos(x: unknown, out: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> {
  if (Array.isArray(x)) for (const v of x) filasConPuntos(v, out)
  else if (x && typeof x === 'object') {
    const o = x as Record<string, unknown>
    if (typeof o.name === 'string' && 'thru' in o) out.push(o)
    for (const v of Object.values(o)) filasConPuntos(v, out)
  }
  return out
}

let slug = ''
let torneoId = ''

test.beforeAll(async () => { await borrarTorneosDePrueba(adminDePruebas()) })
test.afterAll(async () => { await borrarTorneosDePrueba(adminDePruebas()) })

test('crear un Stableford con puntos propios guarda la tabla del torneo', async ({ page }) => {
  await entrarAlEditorDesdeCero(page)
  await llenarTorneoPorElEditor(page, { nombre: NOMBRE, fecha: fechaEn(5), formato: 'Stableford', modo: 'Gross', hoyos: '18 hoyos' })
  await irAlPaso(page, 'como')
  await page.getByRole('radio', { name: 'Propios', exact: true }).click()
  // De abajo hacia arriba: cada paso deja la tabla creciente salvo el par que se está subiendo.
  for (const [label, valor] of [
    ['Doble bogey o peor', PROPIA.double_or_worse], ['Bogey', PROPIA.bogey], ['Par', PROPIA.par],
    ['Birdie', PROPIA.birdie], ['Eagle', PROPIA.eagle], ['Albatros o mejor', PROPIA.albatross_or_better],
  ] as const) {
    await page.getByLabel(label, { exact: true }).fill(String(valor))
  }
  await capturar(page, 'stableford-propios-crear')

  const crear = page.getByRole('button', { name: /Crear torneo/ })
  await expect(crear).toBeEnabled({ timeout: 20_000 })
  await crear.click()
  await page.waitForURL(/\/organizador\/[^/]+\/jugadores/, { timeout: 60_000 })

  const { data, error } = await adminDePruebas().from('tournaments').select('id, slug, format, stableford_points')
    .eq('organizer_id', await getTestUserId()).eq('name', NOMBRE)
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  const t = data![0] as { id: string; slug: string; format: string; stableford_points: unknown }
  expect(t.format).toBe('stableford')
  expect(t.stableford_points).toEqual(PROPIA)
  slug = t.slug
  torneoId = t.id
})

test('iniciar copia la tabla a cada tarjeta; anotar un hoyo suma con ella en el leaderboard', async ({ page }) => {
  test.skip(!slug, 'depende del torneo creado arriba')
  await page.goto(`/organizador/${slug}/jugadores?paso=inscritos`)
  await page.locator('#alta-lista').waitFor({ timeout: 30_000 })
  await page.locator('#alta-lista').fill(listaParaPegar(0, 8))
  await expect(page.getByText('Leyendo los tees de la cancha…')).toHaveCount(0, { timeout: 30_000 })
  const tees = page.getByRole('radiogroup', { name: 'Tee de salida' })
  if (await tees.count() && !(await tees.locator('[aria-checked="true"], :checked').count())) await tees.getByRole('radio').first().click()
  await page.getByRole('button', { name: 'Agregar 8 jugadores' }).click()
  await expect(page.getByRole('heading', { name: '8 inscritos' })).toBeVisible({ timeout: 120_000 })
  await page.getByRole('button', { name: /^Armar \d+ grupos?$/ }).click()
  await expect(page.getByText(/grupos? armados?, con hora de salida\./).first()).toBeVisible({ timeout: 60_000 })

  await page.goto(`/organizador/${slug}/jugadores`)
  await page.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const confirmar = page.getByRole('dialog', { name: 'Revisar' }).getByRole('button', { name: 'Iniciar torneo', exact: true })
  await expect(confirmar).toBeEnabled({ timeout: 20_000 })
  await confirmarInicio(page, slug, confirmar)
  await expect.poll(async () => {
    const { data } = await adminDePruebas().from('tournaments').select('status').eq('id', torneoId).single()
    return (data as { status: string } | null)?.status
  }, { timeout: 90_000 }).toBe('in_progress')

  // Cada tarjeta de grupo lleva la tabla del torneo (la copia del inicio, fijada por el servidor).
  const { data: grupos } = await adminDePruebas().from('tournament_groups').select('ronda_libre_id').eq('tournament_id', torneoId)
  const idsDeTarjetas = (grupos ?? []).map((g) => (g as { ronda_libre_id: string | null }).ronda_libre_id).filter((id): id is string => !!id)
  expect(idsDeTarjetas.length).toBeGreaterThan(0)
  const { data: tarjetas } = await adminDePruebas().from('rondas_libres').select('stableford_points').in('id', idsDeTarjetas)
  expect((tarjetas ?? []).length).toBe(idsDeTarjetas.length)
  for (const r of tarjetas ?? []) expect((r as { stableford_points: unknown }).stableford_points).toEqual(PROPIA)

  // El organizador toma la tarjeta de un grupo (los inscritos son invitados sin cuenta) y anota el hoyo 1.
  await page.goto(`/organizador/${slug}/scoring`)
  await page.locator('button[aria-label^="Cambiar anotador de"], button[aria-label^="Elegir anotador de"]').first().click()
  await page.getByRole('button', { name: /Tomar la tarjeta/ }).first().click()
  await page.getByRole('button', { name: 'Tomar la tarjeta', exact: true }).last().click()
  await page.getByRole('button', { name: 'Cerrar' }).first().click({ timeout: 10_000 }).catch(() => {})
  await page.getByRole('link', { name: 'Anotar', exact: true }).first().click({ timeout: 20_000 })
  await page.waitForURL(/\/ronda-libre\/[^/]+\/score-grupo/, { timeout: 20_000 })
  const sinAnotar = page.getByText(/^Par \d+, sin anotar$/).first()
  await expect(sinAnotar).toBeAttached({ timeout: 20_000 })
  const par = Number((await sinAnotar.textContent())!.match(/^Par (\d+)/)![1])
  await page.getByRole('button', { name: '+', exact: true }).first().click()
  await page.getByRole('button', { name: '−', exact: true }).first().click()
  await capturar(page, 'stableford-propios-anotar')
  await tapNav(page.getByRole('button', { name: /^Siguiente/ }))

  // Lo anotado, leído de la base: el jugador y sus golpes en el hoyo 1.
  let anotado: { nombre: string; golpes: number } | null = null
  await expect.poll(async () => {
    const { data, error } = await adminDePruebas().from('ronda_libre_jugadores').select('nombre, scores').in('ronda_id', idsDeTarjetas)
    expect(error).toBeNull()
    for (const j of (data ?? []) as Array<{ nombre: string; scores: Record<string, number | null> | null }>) {
      const g = j.scores?.['1']
      if (typeof g === 'number') { anotado = { nombre: j.nombre, golpes: g }; return true }
    }
    return false
  }, { timeout: 30_000, message: 'el hoyo 1 llega a la base' }).toBe(true)
  const { nombre, golpes } = anotado!
  const esperados = puntos(golpes, par, PROPIA)
  expect(esperados, 'la tabla elegida no coincide con la oficial en ningún resultado').not.toBe(puntos(golpes, par, OFICIAL))

  // El en vivo arma con hasta 30 s de caché: se espera a que el jugador figure con el hoyo jugado y sus puntos propios.
  await expect.poll(async () => {
    const res = await page.request.get(`/api/torneo/${slug}/live`)
    if (!res.ok()) return `HTTP ${res.status()}`
    const filas = filasConPuntos(await res.json()).filter((f) => f.name === nombre && f.thru === 1)
    return filas.length ? filas.map((f) => f.points_total) : 'sin fila'
  }, { timeout: 90_000, intervals: [3000], message: 'el leaderboard suma con la tabla del torneo' }).toContainEqual(esperados)

  // La vista pública lo nombra: «puntos propios», y el jugador figura.
  await page.goto(`/torneo/${slug}`)
  await expect(page.getByText(nombre).first()).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/puntos propios/).first()).toBeVisible()
  // La fila del board escribe los PUNTOS propios (sin signo) bajo la cabecera PUNTOS, también en la vista Gross del
  // toggle: un Stableford nunca se clasifica por golpes contra el par.
  await expect(page.getByText('PUNTOS', { exact: true }).first()).toBeVisible()
  const fila = page.getByText(nombre, { exact: true }).first().locator('xpath=..')
  await expect(fila.getByTestId('celda-puntaje')).toHaveText(String(esperados))
  await capturar(page, 'stableford-propios-leaderboard')

  // La pantalla en vivo también lo nombra en su cabecera (`puntosPropios` del payload).
  await page.goto(`/torneo/${slug}/en-vivo`)
  await expect(page.getByText(/puntos propios/).first()).toBeVisible({ timeout: 30_000 })
  await capturar(page, 'stableford-propios-en-vivo')
})

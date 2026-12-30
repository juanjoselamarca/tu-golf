import { test, expect, devices, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { adminClient, createEphemeralUserConCredenciales, deleteEphemeralUser, sinError } from './helpers/ronda-fixture'
import { entrarComo } from './helpers/scramble-club-fixture'
import { esperarStreaming } from './helpers/streaming'

/**
 * Importar un CSV de verdad: archivo → lectura → revisión → guardado → historial, sin simular ninguna API.
 *
 * `import-csv-flow.spec.ts` responde él mismo por `/api/import/csv` y `/api/import/confirm`: prueba la pantalla, pero
 * si el servidor leyera mal una fecha o calculara mal un diferencial, seguiría en verde. Aquí el archivo lo lee el
 * servidor y se mira la fila que quedó en la base. Cada caso usa una cuenta efímera, que se borra con sus rondas.
 *
 * Los valores esperados están calculados a mano, no con las funciones de la app. Los de 18 hoyos siguen WHS; el de 9
 * sigue la aproximación de la app (diferencial de la vuelta × 2), que no es el método WHS vigente.
 *
 *   node --env-file=.env.local scripts/test-db/e2e-local.mjs -- import-csv-de-verdad.spec.ts --project=mobile-chromium-auth
 */

// Nombre oficial del catálogo: la cancha se vincula por igualdad y el test no crea canchas nuevas.
const CANCHA = 'C.G. Los Leones - Los Leones (VARONES)'
const CANCHA_ID = 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26'
// Tee blanco de varones en el catálogo.
const CR = 71.6
const SLOPE = 129
const PARES = [4, 4, 3, 5, 4, 3, 4, 4, 5, 4, 3, 4, 4, 3, 4, 4, 5, 5]

const suma = (golpes: number[]) => golpes.reduce((a, b) => a + b, 0)
const porPosicion = (pares: number[]) => Object.fromEntries(pares.map((p, i) => [String(i + 1), p]))

/** Bogey en todos los hoyos (90), salvo un 11 en el hoyo 1: gross 96. */
const CON_DESASTRE = [11, 5, 4, 6, 5, 4, 5, 5, 6, 5, 4, 5, 5, 4, 5, 5, 6, 6]
const BOGEY = PARES.map(p => p + 1)
/** Solo la vuelta: hoyos 10 al 18. Distintos entre sí para notar un corrimiento. */
const BACK9 = [5, 3, 6, 4, 4, 5, 7, 5, 6]

const ENCABEZADO = ['Date', 'Course', 'Total', ...PARES.map((_, i) => `Hole ${i + 1}`), 'Putts', 'Fairways Hit', 'GIR']
/** Fila del CSV; `hoyos` va del 1 al 18 y null es una celda vacía. */
const fila = (fecha: string, total: number, hoyos: (number | null)[], stats: string[] = ['', '', '']) =>
  [fecha, `"${CANCHA}"`, String(total), ...hoyos.map(h => (h == null ? '' : String(h))), ...stats].join(',')
/** Como lo guarda Excel en Windows: BOM y CRLF. */
const csv = (...filas: string[]) => Buffer.from('\uFEFF' + [ENCABEZADO.join(','), ...filas].join('\r\n') + '\r\n', 'utf8')

const VACIOS_9 = Array<null>(9).fill(null)
const FILA_DESASTRE = fila('05/10/2026', 96, CON_DESASTRE, ['34', '6', '3'])
const FILA_BACK9 = fila('25/10/2026', suma(BACK9), [...VACIOS_9, ...BACK9])

const creados: string[] = []
const contextos: BrowserContext[] = []

/** Socio varón que sale de blancas, recién creado y ya dentro de la app. */
async function socioNuevo(browser: Browser, baseURL: string | undefined) {
  const cuenta = await createEphemeralUserConCredenciales('e2e-csv')
  creados.push(cuenta.id)
  const perfil = await sinError('perfil', adminClient().from('profiles')
    .update({ genero: 'M', default_tee_color: 'blanco' }).eq('id', cuenta.id).select('id'))
  expect(perfil, 'la cuenta nueva tiene perfil').toHaveLength(1)
  const ctx = await browser.newContext({
    ...devices['Pixel 5'],
    viewport: { width: 390, height: 844 },
    baseURL,
    storageState: { cookies: [], origins: [] },
  })
  contextos.push(ctx)
  const page = await ctx.newPage()
  await entrarComo(page, cuenta)
  return { id: cuenta.id, page }
}

/** Sube el archivo desde la guía de CSV y espera la revisión. */
async function subir(page: Page, archivo: Buffer, rondas: number) {
  await page.goto('/importar?source=csv')
  await esperarStreaming(page)
  await page.locator('input[type="file"][accept*=".csv"]').first()
    .setInputFiles({ name: 'mis-rondas.csv', mimeType: 'text/csv', buffer: archivo })
  await expect(page.getByRole('heading', { name: `Revisar ${rondas} ${rondas === 1 ? 'ronda' : 'rondas'}` })).toBeVisible({ timeout: 20_000 })
}

/** Lo que quedó guardado, de la más antigua a la más nueva. */
async function guardadas(userId: string) {
  return (await sinError('historical_rounds', adminClient().from('historical_rounds')
    .select('id, played_at, course_id, tee_color, course_rating, slope_rating, diferencial, adjusted_gross, par_per_hole, scores, total_gross, holes_played, import_source, metadata, privacy, formato_juego, modo_juego')
    .eq('user_id', userId).order('played_at'))) ?? []
}

test.describe('Importar un CSV de verdad', () => {
  test.afterAll(async () => {
    await Promise.allSettled(contextos.map(ctx => ctx.close()))
    const errores = (await Promise.all(creados.map(deleteEphemeralUser))).flat()
    expect(errores, 'las cuentas efímeras se borran con sus rondas').toEqual([])
  })

  test('lo aceptado queda en la base con su fecha, par, tope y diferencial, y se ve en el historial', async ({ browser, baseURL }) => {
    test.setTimeout(120_000)
    const { id, page } = await socioNuevo(browser, baseURL)

    await subir(page, csv(
      FILA_DESASTRE,
      FILA_BACK9,
      fila('03/11/2026', 90, BOGEY),
      fila('08/11/2026', 91, [6, ...BOGEY.slice(1)]),
      fila('12/11/2026', 88, Array<null>(18).fill(null)),
    ), 4)

    // La fila 6 trae solo el total: se dice cuál es, no se descarta callada.
    await expect(page.getByRole('alert').filter({ hasText: 'No importamos 1 fila del archivo (fila 6:' })).toBeVisible()

    // Ronda del 3-nov: el jugador corrige el hoyo 2 (5 → 7). El total sube de 90 a 92.
    await page.getByRole('button', { name: 'Ver scorecard' }).nth(2).click()
    page.once('dialog', d => void d.accept('7'))
    await page.getByRole('button', { name: 'Hoyo 2: 5 golpes. Corregir' }).click()
    await expect(page.getByRole('button', { name: 'Hoyo 2: 7 golpes. Corregir' })).toBeVisible()
    await expect(page.getByText('92', { exact: true })).toBeVisible()

    // Ronda del 8-nov: descartada.
    await page.getByRole('button', { name: 'Descartar' }).nth(3).click()
    await expect(page.getByText('1 descartada')).toBeVisible()

    await page.getByRole('button', { name: 'Importar 3 rondas' }).click()
    await expect(page.getByRole('heading', { name: '3 tarjetas guardadas' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('Ya tienes 3 rondas en tu historial.')).toBeVisible()

    const filas = await guardadas(id)
    // 05/10 es ambigua; 25/10 decide que el archivo viene en día/mes. Si no, sería el 10 de mayo.
    expect(filas.map(f => f.played_at)).toEqual(['2026-10-05', '2026-10-25', '2026-11-03'])
    for (const f of filas) {
      expect(f).toMatchObject({
        course_id: CANCHA_ID, tee_color: 'blanco', import_source: 'csv',
        privacy: 'private', formato_juego: 'stroke_play', modo_juego: 'gross',
      })
    }

    // El 11 en el hoyo 1 (par 4) cuenta como 9: sin índice, el tope es par + 5. 96 → 94.
    // (94 − 71,6) × 113 / 129 = 19,62 (la columna guarda centésimas). Con el gross sin topar daría 21,37.
    expect(filas[0]).toMatchObject({
      total_gross: 96, scores: CON_DESASTRE, holes_played: 18, par_per_hole: porPosicion(PARES),
      course_rating: CR, slope_rating: SLOPE, adjusted_gross: 94, diferencial: 19.62,
      metadata: { putts: 34, fairways: 6, gir: 3 },
    })

    // Back 9: guarda los golpes con su número de hoyo y el par del 10 al 18, no el de la ida.
    // Su diferencial va en el fixme de abajo: hoy sale con el rating de la ida (#1274).
    expect(filas[1]).toMatchObject({
      total_gross: 45, scores: BACK9, holes_played: 9, par_per_hole: porPosicion(PARES.slice(9)),
      adjusted_gross: 45,
      metadata: { hoyos: [10, 11, 12, 13, 14, 15, 16, 17, 18] },
    })

    // La corrección manda en todo: (92 − 71,6) × 113 / 129 = 17,87.
    expect(filas[2]).toMatchObject({
      total_gross: 92, scores: [5, 7, ...BOGEY.slice(2)], holes_played: 18, adjusted_gross: 92, diferencial: 17.87,
    })

    await page.goto('/perfil/historial')
    await esperarStreaming(page)
    const tarjeta = (i: number) => page.locator(`#round-card-${filas[i].id}`)
    for (const [i, gross, vsPar, fecha] of [[0, '96', '+24', /^0?5 oct/i], [1, '45', '+9', /^25 oct/i], [2, '92', '+20', /^0?3 nov/i]] as const) {
      await expect(tarjeta(i)).toContainText(CANCHA)
      await expect(tarjeta(i).getByText(gross, { exact: true })).toBeVisible()
      await expect(tarjeta(i).getByText(vsPar, { exact: true })).toBeVisible()
      await expect(tarjeta(i).getByText(fecha)).toBeVisible()
    }
    await expect(page.locator('[id^="round-card-"]')).toHaveCount(3)
  })

  test('subir de nuevo el mismo archivo no duplica rondas, y una tanda mixta guarda solo la nueva', async ({ browser, baseURL }) => {
    test.setTimeout(120_000)
    const { id, page } = await socioNuevo(browser, baseURL)

    await subir(page, csv(FILA_DESASTRE, FILA_BACK9), 2)
    await page.getByRole('button', { name: 'Importar 2 rondas' }).click()
    await expect(page.getByRole('heading', { name: '2 tarjetas guardadas' })).toBeVisible({ timeout: 30_000 })
    const primera = await guardadas(id)
    expect(primera).toHaveLength(2)

    await subir(page, csv(FILA_DESASTRE, FILA_BACK9), 2)
    await page.getByRole('button', { name: 'Importar 2 rondas' }).click()
    await expect(page.getByText('Estas tarjetas ya estaban en tu historial. No se guardó nada nuevo.')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('link', { name: 'Ver mi historial' })).toHaveAttribute('href', '/perfil/historial')
    expect(await guardadas(id), 'nada cambió en la base').toEqual(primera)

    await subir(page, csv(FILA_DESASTRE, FILA_BACK9, fila('03/11/2026', 90, BOGEY)), 3)
    await page.getByRole('button', { name: 'Importar 3 rondas' }).click()
    await expect(page.getByRole('heading', { name: 'Tarjeta guardada' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('2 ya estaban en tu historial.')).toBeVisible()
    const despues = await guardadas(id)
    expect(despues.slice(0, 2)).toEqual(primera)
    expect(despues.map(f => [f.played_at, f.total_gross])).toEqual([['2026-10-05', 96], ['2026-10-25', 45], ['2026-11-03', 90]])
  })

  // Bug de la app, issue #1274: el resolver de ratings siempre entrega los de la ida. Hoy guarda 15,54, un diferencial
  // más bajo que el real. Quitar el fixme al arreglarlo.
  test.fixme('back 9: el diferencial sale del rating de la vuelta, no del de la ida', async ({ browser, baseURL }) => {
    const { id, page } = await socioNuevo(browser, baseURL)
    await subir(page, csv(FILA_BACK9), 1)
    await page.getByRole('button', { name: 'Importar 1 ronda' }).click()
    await expect(page.getByRole('heading', { name: 'Tarjeta guardada' })).toBeVisible({ timeout: 30_000 })
    // Vuelta 35,6 / 131: (45 − 35,6) × 113 / 131 × 2 = 16,22. Con la ida (36,2 / 128) da 15,54.
    expect((await guardadas(id)).map(f => f.diferencial)).toEqual([16.22])
  })

  // Bug de la app (30-dic-2026): `FilaDeHoyos` (TarjetaRevision.tsx) siempre pinta desde el hoyo 1. Un back 9 sale con
  // nueve «?» y OUT 0 bajo un total de 45, y tocar un «?» agrega un décimo hoyo que deja la ronda sin poder guardarse.
  // La barra de hoyos de la misma tarjeta (`HoleBar`) también lee del 1 al 9 y sale vacía: hay que arreglar las dos.
  // Guardar sin tocar nada sí funciona (primer test). Quitar el fixme al arreglarlo.
  test.fixme('back 9 en la revisión: se ven los golpes del 10 al 18', async ({ browser, baseURL }) => {
    const { page } = await socioNuevo(browser, baseURL)
    await subir(page, csv(FILA_BACK9), 1)
    await page.getByRole('button', { name: 'Ver scorecard' }).click()
    for (const [i, golpes] of BACK9.entries()) {
      await expect(page.getByRole('button', { name: `Hoyo ${i + 10}: ${golpes} golpes. Corregir` })).toBeVisible()
    }
    await expect(page.getByRole('button', { name: /sin golpes/ })).toHaveCount(0)
  })
})

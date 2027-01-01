import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { adminClient, cleanupRondaFixture, DEFAULT_COURSE_ID, sinError } from './helpers/ronda-fixture'
import { abrirHoja, anotarLoCompartido, CAPTURAS, compartir, guardar, loCompartido } from './helpers/compartir-imagen'
import { erroresDePagina } from './helpers/torneo-por-grupos'

/**
 * Compartir una ronda libre — /ronda-libre/[codigo] (#1294)
 *
 *  - Terminada: la hoja ofrece dos imágenes reales (JPEG 1080×1350), la foto propia las rehace, y lo que recibe el
 *    teléfono es la elegida + el link.
 *  - En juego: solo el link, sin nombres ni golpes que quedarían viejos en el chat.
 *
 * Lo que recibiría WhatsApp se lee reemplazando `navigator.share`. Con CAPTURAS=<carpeta> guarda las imágenes.
 */
const rondas: string[] = []

interface Escena { sinCancha?: boolean; formato: string; modo: 'gross' | 'neto'; holes: 9 | 18; jugadores: { nombre: string; indice: number; golpes: number[] }[]; equipos?: { nombre: string; jugadorIndices: number[] }[] }

const VUELTA = {
  max: [5, 4, 3, 5, 5, 3, 4, 5, 5, 4, 4, 4, 5, 3, 4, 5, 4, 5],
  juan: [5, 5, 4, 6, 4, 3, 5, 5, 6, 5, 4, 3, 6, 4, 5, 4, 5, 5],
  pedro: [6, 5, 4, 6, 5, 4, 5, 5, 6, 5, 5, 4, 7, 4, 5, 5, 5, 6],
  ana: [5, 5, 3, 6, 5, 4, 5, 6, 5, 5, 6, 4, 6, 3, 5, 5, 5, 6],
}
const J = {
  max: { nombre: 'Max Undurraga', indice: 8, golpes: VUELTA.max }, juan: { nombre: 'Juan Lamarca', indice: 14, golpes: VUELTA.juan },
  pedro: { nombre: 'Pedro Fuentes', indice: 20, golpes: VUELTA.pedro }, ana: { nombre: 'Ana Pérez', indice: 17, golpes: VUELTA.ana },
}

/** Un nombre que no dice el club, como las rondas guardadas solo con el recorrido: el club solo puede salir de la ficha. */
const NOMBRE_EN_LA_RONDA = 'Recorrido de prueba (VARONES)'
const CLUB = 'C.G. Los Leones'

async function crear(request: APIRequestContext, e: Escena, terminada: boolean): Promise<string> {
  const res = await request.post('/api/ronda-libre/create', {
    data: {
      course_id: e.sinCancha ? null : DEFAULT_COURSE_ID, course_name: NOMBRE_EN_LA_RONDA, tees: 'blanco', holes: e.holes, hoyo_inicio: 1,
      fecha: new Date().toISOString().slice(0, 10), formato_juego: e.formato, modo_juego: e.modo, admin_mode: true,
      jugadores: e.jugadores.map((j, i) => ({ nombre: j.nombre, handicap: j.indice, user_id: null, tees: 'blanco', is_guest: i > 0 })),
      ...(e.equipos && { equipos: e.equipos }),
    },
  })
  const body = await res.json()
  expect(res.status(), JSON.stringify(body)).toBe(200)
  rondas.push(body.ronda_id)
  const db = adminClient()
  await Promise.all(e.jugadores.map(j => sinError(`golpes de ${j.nombre}`, db.from('ronda_libre_jugadores')
    .update({ scores: Object.fromEntries(j.golpes.slice(0, terminada ? e.holes : 5).map((g, i) => [i + 1, g])) })
    .eq('ronda_id', body.ronda_id).eq('nombre', j.nombre).select('id'))))
  await sinError('nombre y estado', db.from('rondas_libres').update({ course_name: NOMBRE_EN_LA_RONDA, ...(terminada && { estado: 'finalizada' }) }).eq('id', body.ronda_id).select('id'))
  return body.codigo
}

/** La página que abre el link: la tabla cabe a lo ancho y el «+» abre la tarjeta con hoyo y par. */
async function retratarLaTabla(page: Page, nombre: string) {
  const pantalla = page.viewportSize()!
  if (CAPTURAS) await page.setViewportSize({ ...pantalla, height: 1900 })
  const primera = page.getByTestId('fila-del-resultado').first()
  await expect(primera).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => page.locator('img').first().evaluate(i => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  if (CAPTURAS) guardar(`pagina-${nombre}.png`, await page.screenshot())
  await primera.getByRole('button').first().click()
  await expect(primera.getByText('Hoyo', { exact: true }).first()).toBeVisible()
  await expect(primera.getByText('Par', { exact: true }).first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'sin scroll hacia el lado').toBeLessThanOrEqual(0)
  if (CAPTURAS) guardar(`pagina-${nombre}-abierta.png`, await page.screenshot())
  await primera.getByRole('button').first().click()
  if (CAPTURAS) await page.setViewportSize(pantalla)
}

test.describe('Ronda libre: compartir', () => {
  test.afterAll(async () => { for (const id of rondas) await cleanupRondaFixture(id) })

  test('terminada: las dos imágenes, la foto propia y el link', async ({ page, request }) => {
    const errores = erroresDePagina(page)
    await anotarLoCompartido(page)
    const codigo = await crear(request, { formato: 'stroke_play', modo: 'neto', holes: 18, jugadores: [J.max, J.juan, J.pedro, J.ana] }, true)
    await page.goto(`/ronda-libre/${codigo}`)
    await retratarLaTabla(page, 'cuatro')
    const tabla = await compartir(page, codigo, 'Resultado', 'cuatro-resultado')
    const foto = await compartir(page, codigo, 'Foto', 'cuatro-foto')
    expect(foto.base64).not.toBe(tabla.base64)

    const hoja = page.getByRole('dialog')
    if (!(await hoja.isVisible())) await abrirHoja(page)
    await hoja.getByLabel('Elegir mi foto').setInputFiles('public/eventos/galeria/08-bandera-mar.webp')
    await expect(hoja.getByRole('button', { name: 'Quitarla' })).toBeVisible()
    await expect(hoja.getByRole('button', { name: 'Compartir imagen' })).toBeEnabled()
    const propia = await compartir(page, codigo, 'Foto', 'cuatro-foto-propia')
    expect(propia.base64).not.toBe(foto.base64)
    expect(errores).toEqual([])
  })

  test('en juego: solo el link, sin nombres ni golpes', async ({ page, request }) => {
    await anotarLoCompartido(page)
    const codigo = await crear(request, { formato: 'stroke_play', modo: 'neto', holes: 18, jugadores: [J.max, J.juan] }, false)
    await page.goto(`/ronda-libre/${codigo}`)
    await expect(page.getByRole('button', { name: 'Compartir en vivo' })).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Compartir en vivo' }).scrollIntoViewIfNeeded()
    if (CAPTURAS) guardar('en-juego.png', await page.screenshot())
    await page.getByRole('button', { name: 'Compartir en vivo' }).click()
    const c = await loCompartido(page)
    expect(c.tipo).toBeUndefined()
    expect(c.url).toContain(`/ronda-libre/${codigo}`)
    expect(c.text).toContain(`en ${CLUB}.`)
    // La vista previa que arma el chat con el link, también.
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', `En vivo · ${CLUB}`)
    expect(c.text).not.toMatch(/Max|Juan|\d/)
  })

  test('cerré mi tarjeta pero la ronda sigue abierta: solo el link, sin imagen ni ganador', async ({ page, request }) => {
    await anotarLoCompartido(page)
    const codigo = await crear(request, { formato: 'stroke_play', modo: 'gross', holes: 18, jugadores: [J.max, J.juan] }, false)
    await page.goto(`/ronda-libre/${codigo}?finished=true`)
    await abrirHoja(page)
    const c = await loCompartido(page)
    expect(c.tipo).toBeUndefined()
    expect(c.text).not.toMatch(/Max|Juan|\d/)
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('match play cerrado sin el par de la cancha: ni tabla ni imagen con un ganador por golpes', async ({ page, request }) => {
    const codigo = await crear(request, { sinCancha: true, formato: 'match_play', modo: 'gross', holes: 18, jugadores: [J.max, J.juan] }, true)
    await page.goto(`/ronda-libre/${codigo}`)
    await expect(page.getByRole('button', { name: 'Copiar enlace de la ronda' })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('heading', { name: 'Resultado final' })).toBeVisible()
    await expect(page.getByTestId('fila-del-resultado')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Compartir/ })).toHaveCount(0)
    if (CAPTURAS) guardar('pagina-match-sin-cancha.png', await page.screenshot())
  })

  const CASOS: Record<string, Escena> = {
    empate: { formato: 'stroke_play', modo: 'gross', holes: 18, jugadores: [J.max, { ...J.juan, golpes: VUELTA.max }, J.pedro] },
    match: { formato: 'match_play', modo: 'neto', holes: 18, jugadores: [J.max, J.juan] },
    nueve: { formato: 'stableford', modo: 'neto', holes: 9, jugadores: [J.max, J.juan, J.ana] },
    parejas: {
      formato: 'best_ball', modo: 'gross', holes: 18, jugadores: [J.max, J.juan, J.pedro, J.ana],
      equipos: [{ nombre: 'Equipo 1', jugadorIndices: [0, 1] }, { nombre: 'Equipo 2', jugadorIndices: [2, 3] }],
    },
    solo: { formato: 'stroke_play', modo: 'gross', holes: 18, jugadores: [J.max] },
  }
  test('tema oscuro: la hoja con mi foto puesta', async ({ page, request }) => {
    await page.addInitScript(() => localStorage.setItem('golfers-theme', 'dark'))
    await anotarLoCompartido(page)
    const codigo = await crear(request, { formato: 'stroke_play', modo: 'gross', holes: 18, jugadores: [J.max, J.juan] }, true)
    await page.goto(`/ronda-libre/${codigo}`)
    await retratarLaTabla(page, 'oscuro')
    await compartir(page, codigo, 'Resultado', 'oscuro-resultado')
    const hoja = page.getByRole('dialog')
    if (!(await hoja.isVisible())) await abrirHoja(page)
    await hoja.getByLabel('Elegir mi foto').setInputFiles('public/eventos/galeria/08-bandera-mar.webp')
    await expect(hoja.getByRole('button', { name: 'Quitarla' })).toBeVisible()
    await compartir(page, codigo, 'Foto', 'oscuro-foto-propia')
  })

  for (const [nombre, escena] of Object.entries(CASOS)) {
    test(`terminada (${nombre}): sale la imagen`, async ({ page, request }) => {
      await anotarLoCompartido(page)
      const codigo = await crear(request, escena, true)
      await page.goto(`/ronda-libre/${codigo}`)
      if (escena.formato !== 'match_play') await retratarLaTabla(page, nombre)
      // Texto e imagen quedan fijos al abrir la hoja: el club tiene que estar desde el primer toque.
      expect((await compartir(page, codigo, 'Resultado', `${nombre}-resultado`)).text).toContain(CLUB)
      await compartir(page, codigo, 'Foto', `${nombre}-foto`)
    })
  }
})

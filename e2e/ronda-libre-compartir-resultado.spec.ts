import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { adminClient, cleanupRondaFixture, DEFAULT_COURSE_ID, DEFAULT_COURSE_NAME, sinError } from './helpers/ronda-fixture'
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
const CAPTURAS = process.env.CAPTURAS
const rondas: string[] = []

interface Escena { formato: string; modo: 'gross' | 'neto'; holes: 9 | 18; jugadores: { nombre: string; indice: number; golpes: number[] }[]; equipos?: { nombre: string; jugadorIndices: number[] }[] }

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

async function crear(request: APIRequestContext, e: Escena, terminada: boolean): Promise<string> {
  const res = await request.post('/api/ronda-libre/create', {
    data: {
      course_id: DEFAULT_COURSE_ID, course_name: DEFAULT_COURSE_NAME, tees: 'blanco', holes: e.holes, hoyo_inicio: 1,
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
  if (terminada) await sinError('cerrar', db.from('rondas_libres').update({ estado: 'finalizada' }).eq('id', body.ronda_id).select('id'))
  return body.codigo
}

interface Compartido { text?: string; url?: string; tipo?: string; base64?: string; ancho?: number; alto?: number }

/** Reemplaza la hoja del teléfono por una que anota lo que recibió. */
async function anotarLoCompartido(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { compartido?: unknown }
    Object.assign(navigator, {
      canShare: () => true,
      share: async (d: ShareData) => {
        const f = d.files?.[0]
        if (!f) { w.compartido = { text: d.text, url: d.url }; return }
        const bmp = await createImageBitmap(f)
        const bytes = new Uint8Array(await f.arrayBuffer())
        let s = ''
        for (const b of bytes) s += String.fromCharCode(b)
        w.compartido = { text: d.text, url: d.url, tipo: f.type, base64: btoa(s), ancho: bmp.width, alto: bmp.height }
      },
    })
  })
}
async function loCompartido(page: Page): Promise<Compartido> {
  await page.waitForFunction(() => !!(window as unknown as { compartido?: unknown }).compartido)
  return page.evaluate(() => {
    const w = window as unknown as { compartido?: unknown }
    const c = w.compartido
    w.compartido = undefined
    return c as Compartido
  })
}
const abrirHoja = (page: Page) => page.getByRole('button', { name: /^Compartir/ }).first().click()
function guardar(nombre: string, datos: Buffer | string) {
  if (!CAPTURAS) return
  mkdirSync(CAPTURAS, { recursive: true })
  writeFileSync(join(CAPTURAS, nombre), datos)
}

/** Comparte la variante pedida desde la hoja y devuelve lo que le llegó al teléfono. */
async function compartir(page: Page, codigo: string, variante: 'Resultado' | 'Foto', nombre: string): Promise<Compartido> {
  const hoja = page.getByRole('dialog')
  if (!(await hoja.isVisible())) await abrirHoja(page)
  await expect(hoja.getByRole('button', { name: variante, exact: true }).locator('img')).toBeVisible({ timeout: 20_000 })
  await hoja.getByRole('button', { name: variante, exact: true }).click()
  if (CAPTURAS) guardar(`hoja-${nombre}.png`, await page.screenshot())
  await hoja.getByRole('button', { name: 'Compartir imagen' }).click()
  const c = await loCompartido(page)
  expect(c).toMatchObject({ tipo: 'image/jpeg', ancho: 1080, alto: 1350 })
  expect(c.text).toContain(`/ronda-libre/${codigo}`)
  guardar(`${nombre}.jpg`, Buffer.from(c.base64!, 'base64'))
  return c
}

test.describe('Ronda libre: compartir', () => {
  test.afterAll(async () => { for (const id of rondas) await cleanupRondaFixture(id) })

  test('terminada: las dos imágenes, la foto propia y el link', async ({ page, request }) => {
    const errores = erroresDePagina(page)
    await anotarLoCompartido(page)
    const codigo = await crear(request, { formato: 'stroke_play', modo: 'neto', holes: 18, jugadores: [J.max, J.juan, J.pedro, J.ana] }, true)
    await page.goto(`/ronda-libre/${codigo}`)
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
    if (CAPTURAS) guardar('en-juego.png', await page.screenshot({ fullPage: true }))
    await page.getByRole('button', { name: 'Compartir en vivo' }).click()
    const c = await loCompartido(page)
    expect(c.tipo).toBeUndefined()
    expect(c.url).toContain(`/ronda-libre/${codigo}`)
    expect(c.text).not.toMatch(/Max|Juan|\d/)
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
  for (const [nombre, escena] of Object.entries(CASOS)) {
    test(`terminada (${nombre}): sale la imagen`, async ({ page, request }) => {
      await anotarLoCompartido(page)
      const codigo = await crear(request, escena, true)
      await page.goto(`/ronda-libre/${codigo}`)
      await compartir(page, codigo, 'Resultado', `${nombre}-resultado`)
      await compartir(page, codigo, 'Foto', `${nombre}-foto`)
    })
  }
})

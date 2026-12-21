import { test, expect } from '@playwright/test'
import { adminClient, cleanupRondaFixture, createRondaFixture, getTestUserId, sinError } from './helpers/ronda-fixture'

/**
 * Scorer de grupo, match play decidido antes del último hoyo (LB Open, 2-dic-2026). En el Ryder a 9 hoyos un 4&3
 * termina en el 6: la tarjeta no decía el resultado ni ofrecía Finalizar, y el anotador tenía que pasar por el 7, 8 y 9
 * («No se juega») para llegar a cerrar. Protege:
 * - el aviso «Match terminado · X gana 4&3» y «Finalizar match» a mano, sin «Siguiente» hacia hoyos que no se juegan;
 * - que cerrar desde ahí deja la ronda finalizada sin inventar golpes en el 7, 8 y 9.
 * Con E2E_SHOTS=1 guarda capturas a 390 px (tema claro y oscuro) en .claude/shots/.
 */

const ANA = 'Anita Prueba'
const BRUNO = 'Bruno Prueba'

test.describe.configure({ mode: 'serial' })

let testUserId: string
const creadas: string[] = []

test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => {
  for (const id of creadas) await cleanupRondaFixture(id).catch(() => {})
})

function hoyos(desde: number, hasta: number, golpes: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (let h = desde; h <= hasta; h++) out[String(h)] = golpes
  return out
}

async function crearMatchDecidido(): Promise<{ id: string; codigo: string }> {
  // Anita gana del 1 al 4 (4 contra 5) y empatan el 5 y el 6: 4 arriba con 3 por jugar → 4&3 en el 6.
  const ronda = await createRondaFixture({
    creadorUserId: testUserId, creadorName: ANA, formato_juego: 'match_play', modo_juego: 'gross', holes: 9,
    adminMode: true, scores: hoyos(1, 6, 4),
  })
  creadas.push(ronda.id)
  await sinError('insert Bruno', adminClient().from('ronda_libre_jugadores').insert({
    ronda_id: ronda.id, user_id: null, nombre: BRUNO, handicap: null, tees: 'blanco',
    scores: { ...hoyos(1, 4, 5), ...hoyos(5, 6, 4) }, is_guest: true,
  }))
  return { id: ronda.id, codigo: ronda.codigo }
}

test('match decidido 4&3: la tarjeta dice el resultado y se cierra sin recorrer los hoyos que no se juegan', async ({ page }) => {
  const errores: string[] = []
  page.on('pageerror', e => errores.push(e.message))
  const { id, codigo } = await crearMatchDecidido()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/ronda-libre/${codigo}/score-grupo`, { waitUntil: 'domcontentloaded' })
  expect(page.url()).not.toContain('/login')

  const aviso = page.getByRole('status').filter({ hasText: 'Match terminado' })
  await expect(aviso).toBeVisible({ timeout: 20_000 })
  await expect(aviso).toContainText(`${ANA} gana 4&3`)
  const finalizar = page.getByRole('button', { name: 'Finalizar match' })
  await expect(finalizar).toBeVisible()

  // El 7, 8 y 9 no se juegan: no hay «Siguiente» hacia ellos.
  await expect(page.getByRole('button', { name: /Siguiente/ })).toHaveCount(0)
  if (process.env.E2E_SHOTS) {
    await page.screenshot({ path: '.claude/shots/match-decidido-claro.png' })
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
    await page.screenshot({ path: '.claude/shots/match-decidido-oscuro.png' })
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'))
  }

  // Revisión Fable 02-dic: en el 7 (fuera del match) no hay golpes que anotar: − / + deshabilitados y un «—» en lugar
  // del par propuesto (desde la fila compacta del 10-dic, sin el rótulo «No se juega»: lo dice la cabecera del match).
  await page.locator('[data-hoyo="7"]').click()
  await expect(page.getByText('HOYO 7', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Match/ })).toHaveAccessibleName(/gan[óo] 4\s?&\s?3/i)
  await expect(page.getByText(/sin anotar/), 'ningún jugador con el par propuesto para anotar').toHaveCount(0)
  await expect(page.getByRole('button', { name: '+', exact: true })).toHaveCount(2)
  for (const boton of await page.getByRole('button', { name: '+', exact: true }).all()) await expect(boton).toBeDisabled()

  // Corrigiendo un hoyo que el match sí jugó: «Siguiente» vuelve (secundario) junto a «Finalizar match».
  await page.locator('[data-hoyo="5"]').click()
  await expect(page.getByRole('button', { name: /Siguiente/ })).toBeVisible()
  await expect(finalizar).toBeVisible()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/match-decidido-corrigiendo.png' })
  await page.locator('[data-hoyo="7"]').click()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/match-decidido-hoyo7.png' })

  await finalizar.click()
  await expect(page.getByText('¿Finalizar el match?')).toBeVisible()
  await expect(page.getByText(`${ANA} gana 4&3`).last()).toBeVisible()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/match-decidido-hoja.png' })
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click()

  await expect.poll(async () => {
    const r = await sinError('estado', adminClient().from('rondas_libres').select('estado').eq('id', id).single())
    return r?.estado
  }, { timeout: 20_000 }).toBe('finalizada')
  const filas = await sinError('scores', adminClient().from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', id))
  for (const f of (filas ?? []) as Array<{ nombre: string; scores: Record<string, number> }>) {
    expect(Object.keys(f.scores).filter(k => Number(k) >= 7), `${f.nombre}: sin golpes inventados en el 7, 8 y 9`).toEqual([])
  }
  expect(errores).toEqual([])
})

test('revisión Fable 02-dic: hoyo saltado antes del cierre → «Falta anotar el hoyo 3», sin golpes inventados', async ({ page }) => {
  // Anita gana el 1, 2, 4, 5 y 6; el 3 quedó sin anotar: el motor cierra el match pero no se da por decidido.
  const ronda = await createRondaFixture({
    creadorUserId: testUserId, creadorName: ANA, formato_juego: 'match_play', modo_juego: 'gross', holes: 9,
    adminMode: true, scores: { 1: 4, 2: 4, 4: 4, 5: 4, 6: 4 },
  })
  creadas.push(ronda.id)
  await sinError('insert Bruno', adminClient().from('ronda_libre_jugadores').insert({
    ronda_id: ronda.id, user_id: null, nombre: BRUNO, handicap: null, tees: 'blanco',
    scores: { 1: 5, 2: 5, 4: 5, 5: 5, 6: 5 }, is_guest: true,
  }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/ronda-libre/${ronda.codigo}/score-grupo`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-hoyo="7"]').click()
  const falta = page.getByRole('status').filter({ hasText: 'Falta anotar el hoyo 3' })
  await expect(falta).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('Match terminado')).toHaveCount(0)
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/match-hueco-hoyo7.png' })
  // «Siguiente» desde el 7 no le pone par a nadie en un hoyo que no se juega.
  const sig = page.getByRole('button', { name: /Siguiente/ })
  await expect(sig).toBeVisible()
  await sig.click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Ir al hoyo 3' }).click()
  await expect(page.getByText('Falta anotar el hoyo 3')).toBeVisible()
  await page.waitForTimeout(1500)
  const filas = await sinError('scores', adminClient().from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', ronda.id))
  for (const f of (filas ?? []) as Array<{ nombre: string; scores: Record<string, number> }>) {
    expect(Object.keys(f.scores ?? {}).filter(k => Number(k) >= 7), `${f.nombre}: sin par inventado en el 7 y 8`).toEqual([])
  }
})

test('tarjeta individual: match decidido 4&3 → resultado, «Finalizar match» y hoja con el resultado', async ({ page }) => {
  const ronda = await createRondaFixture({
    creadorUserId: testUserId, creadorName: ANA, formato_juego: 'match_play', modo_juego: 'gross', holes: 9,
    scores: hoyos(1, 6, 4),
  })
  creadas.push(ronda.id)
  await sinError('insert Bruno', adminClient().from('ronda_libre_jugadores').insert({
    ronda_id: ronda.id, user_id: null, nombre: BRUNO, handicap: null, tees: 'blanco',
    scores: { ...hoyos(1, 4, 5), ...hoyos(5, 6, 4) }, is_guest: true,
  }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/ronda-libre/${ronda.codigo}/score`, { waitUntil: 'domcontentloaded' })
  const aviso = page.getByRole('status').filter({ hasText: 'Match terminado' })
  await expect(aviso).toBeVisible({ timeout: 20_000 })
  await expect(aviso).toContainText(`${ANA} gana 4&3`)
  const finalizar = page.getByRole('button', { name: 'Finalizar match' })
  await expect(finalizar).toBeVisible()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/individual-match-decidido.png' })
  await finalizar.click()
  await expect(page.getByText('¿Finalizar el match?')).toBeVisible()
  await expect(page.getByText(`${ANA} gana 4&3`).last()).toBeVisible()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/individual-match-hoja.png' })
})

test('tarjeta individual con el 3 sin anotar: «Siguiente» en el 7 no guarda par', async ({ page }) => {
  const ronda = await createRondaFixture({
    creadorUserId: testUserId, creadorName: ANA, formato_juego: 'match_play', modo_juego: 'gross', holes: 9,
    scores: { 1: 4, 2: 4, 4: 4, 5: 4, 6: 4 },
  })
  creadas.push(ronda.id)
  await sinError('insert Bruno', adminClient().from('ronda_libre_jugadores').insert({
    ronda_id: ronda.id, user_id: null, nombre: BRUNO, handicap: null, tees: 'blanco',
    scores: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5 }, is_guest: true,
  }))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/ronda-libre/${ronda.codigo}/score`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('status').filter({ hasText: 'Falta anotar el hoyo 3' })).toBeVisible({ timeout: 20_000 })
  await page.locator('[data-hoyo="7"]').first().click()
  const sig = page.getByRole('button', { name: 'Siguiente hoyo' })
  await expect(sig).toBeVisible()
  if (process.env.E2E_SHOTS) await page.screenshot({ path: '.claude/shots/individual-hueco-hoyo7.png' })
  await sig.click()
  await page.waitForTimeout(2000)
  const filas = await sinError('scores', adminClient().from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', ronda.id))
  for (const f of (filas ?? []) as Array<{ nombre: string; scores: Record<string, number> }>) {
    expect(Object.keys(f.scores ?? {}).filter(k => Number(k) >= 7), `${f.nombre}: sin par inventado en el 7`).toEqual([])
  }
})

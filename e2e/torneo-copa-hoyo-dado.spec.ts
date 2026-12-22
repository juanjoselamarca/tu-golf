import { test, expect, type Locator, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { PAR_LEONES } from './helpers/simulacion-lb/oraculo'
import {
  anotar, erroresDePagina, estadoDeLaRonda, golpesGuardados, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto,
  tarjetaDeJugadorDelMatch, tarjetasDelTorneo, type CopaApi, type HoyoDeMatchApi, type Sembrado,
} from './helpers/torneo-por-grupos'
import { tapNav } from './helpers/tap-nav'

/**
 * «Gana el hoyo» (hoyo dado, Regla 3.2b) en un match de la copa del LB Open (Ryder Junior vs Senior, jue 10-dic-2026),
 * tocado por el anotador en la tarjeta del match, como en la cancha. Hasta hoy el hoyo dado del scorer de grupo solo lo
 * recorría la simulación (que no corre en el CI); el spec del scorer individual (`scorer-match-play`) cubre «Conceder
 * hoyo», que es otra pantalla. Lo que se protege:
 *  1. Un toque sobre un hoyo vacío: el rival queda con CONCEDE (-1) en la base, el que gana sin golpes, y la cabecera
 *     del match lo dice («Valdés gana el hoyo · iguales»).
 *  2. Sobre golpes ya anotados del rival pide un 2º toque («toca otra vez») y recién ahí los reemplaza por CONCEDE.
 *  3. Deshacer (tocar de nuevo el «✓ Ganó el hoyo») devuelve los golpes que el CONCEDE había reemplazado.
 *  4. El hoyo dado sobrevive a la recarga y al cierre: el match termina 1 UP con los 9 hoyos jugados. Si el dado se
 *     contara como no jugado, o el deshacer dejara el CONCEDE, el resultado sería 2 UP: el caso lo discrimina.
 *  5. El espectador sin cuenta (`/api/torneo/[slug]/live`) ve el hoyo 2 concedido por el Junior, sin golpes, el 3
 *     empatado con sus golpes, el match cerrado 1 UP y la copa 1–0.
 *  6. Y en su pantalla (`/torneo/[slug]/en-vivo`, tabla hoyo a hoyo de la copa a 390 px): el 2 como «dio el hoyo» /
 *     «le dieron el hoyo» (no como un hoyo sin anotar) y el 3 con los golpes de los dos.
 * Mismo índice: nadie recibe golpes. El anotador asignado es el organizador (usuario de prueba). Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

/** El armado compartido de `/live` puede tardar hasta 30 s en mostrar un golpe nuevo. */
const ESPERA_DEL_ARMADO_MS = 45_000
const CONCEDE = -1

const JR = 'E2E Tomás Ortúzar'
const SR = 'E2E Pedro Valdés'

// Hoyo 1: Junior par, Senior bogey → Junior 1 UP. Hoyo 2: el Junior se lo da al Senior (sin golpes) → iguales.
// Hoyo 3: los dos par; el Senior se lo da al Junior (2 toques) y se deshace → empate con sus golpes → iguales.
// Hoyo 4: Senior bogey → Junior 1 UP. Hoyos 5 a 9: los dos par → Junior gana 1 UP.
const GOLPES_JR: Record<number, number> = { 1: PAR_LEONES[0], 3: PAR_LEONES[2], 4: PAR_LEONES[3], 5: PAR_LEONES[4], 6: PAR_LEONES[5], 7: PAR_LEONES[6], 8: PAR_LEONES[7], 9: PAR_LEONES[8] }
const GOLPES_SR: Record<number, number> = { ...GOLPES_JR, 1: PAR_LEONES[0] + 1, 4: PAR_LEONES[3] + 1 }

const regionDelMatch = (page: Page) => page.getByRole('region', { name: /^Match/ })

/** La tarjeta de un jugador dentro de la tarjeta del match (la que tiene los controles de anotar). */
const tarjetaDe = (page: Page, nombre: string): Locator => tarjetaDeJugadorDelMatch(page, regionDelMatch(page), nombre)

/** La píldora «Gana el hoyo» de un jugador (en cualquiera de sus tres estados: libre, por confirmar, ganado). */
const chipDe = (page: Page, nombre: string) => tarjetaDe(page, nombre).getByRole('button', { name: /Gana el hoyo|Ganó/ })

const comoTexto = (g: Record<number, number>) => Object.fromEntries(Object.entries(g).map(([h, x]) => [String(h), x]))

test('Ryder: «Gana el hoyo» en la tarjeta del match — un toque, dos sobre golpes, deshacer, recarga, cierre y /live', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000)
  const errores = erroresDePagina(page)

  const s: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-dado',
    nombre: 'E2E Ryder hoyo dado', formato: 'match_play', lados: ['Junior', 'Senior'],
    grupos: [{ nombre: 'Match 1', jugadores: [{ nombre: JR, indice: 10, lado: 0 }, { nombre: SR, indice: 10, lado: 1 }] }],
  })
  const grupos = await sinError('anotador', adminClient().from('tournament_groups').update({ anotador_user_id: testUserId })
    .eq('tournament_id', s.tournamentId).select('id')) as unknown[]
  expect(grupos).toHaveLength(1)

  await iniciarDesdeElPanel(page, s, 2)
  const [t] = await tarjetasDelTorneo(s.tournamentId)
  expect([t.formato_juego, t.modo_juego, t.holes, t.hoyo_inicio, t.estado]).toEqual(['match_play', 'neto', 9, 1, 'en_curso'])

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/ronda-libre/${t.codigo}/score-grupo`, { waitUntil: 'domcontentloaded' })
  const match = regionDelMatch(page)
  await expect(match, 'la tarjeta del match está en la pantalla del anotador').toBeVisible({ timeout: 30_000 })
  const siguiente = page.getByRole('button', { name: /^Siguiente/ })

  // Hoyo 1: golpes normales → Junior 1 UP.
  await anotar(tarjetaDe(page, JR), GOLPES_JR[1], PAR_LEONES[0])
  await anotar(tarjetaDe(page, SR), GOLPES_SR[1], PAR_LEONES[0])
  await expect(match).toHaveAccessibleName(/^Match.*: Junior 1 UP$/)
  await tapNav(siguiente)

  // Hoyo 2, vacío: un solo toque. El Senior gana el hoyo y el match vuelve a iguales.
  await chipDe(page, SR).click()
  await expect(chipDe(page, SR), 'un toque basta si no reemplaza golpes').toHaveAttribute('aria-pressed', 'true')
  await expect(chipDe(page, SR)).toHaveText(/Ganó/)
  await expect(match).toHaveAccessibleName(/Valdés gana el hoyo · AS$/)
  await expect.poll(async () => (await golpesGuardados(t.rondaId))[JR]?.['2'], { timeout: 20_000, message: 'el Junior queda con CONCEDE en el 2' })
    .toBe(CONCEDE)
  expect((await golpesGuardados(t.rondaId))[SR]?.['2'], 'el que gana el hoyo dado no inventa golpes').toBeUndefined()
  await tapNav(siguiente)

  // Hoyo 3: los dos par. «Gana el hoyo» del Junior reemplazaría los golpes del Senior: pide un 2º toque.
  await anotar(tarjetaDe(page, JR), GOLPES_JR[3], PAR_LEONES[2])
  await anotar(tarjetaDe(page, SR), GOLPES_SR[3], PAR_LEONES[2])
  await expect.poll(async () => (await golpesGuardados(t.rondaId))[SR]?.['3'], { timeout: 20_000 }).toBe(GOLPES_SR[3])
  await chipDe(page, JR).click()
  await expect(tarjetaDe(page, JR).getByRole('button', { name: 'Gana el hoyo: toca otra vez para confirmar' }),
    'el 1er toque sobre golpes anotados no los borra: pide confirmar').toBeVisible()
  // Sin red entre los dos toques: el pendiente vence a los 2 s (anti-toque) y una lectura lenta de la base lo haría
  // vencer. Que el 1er toque no aplicó el CONCEDE ya lo prueba la etiqueta «toca otra vez».
  await chipDe(page, JR).click()
  await expect(chipDe(page, JR)).toHaveAttribute('aria-pressed', 'true')
  await expect(match).toHaveAccessibleName(/Ortúzar gana el hoyo · 1 UP$/)
  await expect.poll(async () => (await golpesGuardados(t.rondaId))[SR]?.['3'], { timeout: 20_000, message: 'confirmado: el Senior queda con CONCEDE' })
    .toBe(CONCEDE)

  // Deshacer: tocar de nuevo el «✓ Ganó el hoyo» devuelve los golpes que el CONCEDE había reemplazado.
  await chipDe(page, JR).click()
  await expect(chipDe(page, JR)).toHaveAttribute('aria-pressed', 'false')
  await expect(match).toHaveAccessibleName(/: AS$/)
  await expect.poll(async () => (await golpesGuardados(t.rondaId))[SR]?.['3'], { timeout: 20_000, message: 'deshacer devuelve el par del Senior' })
    .toBe(GOLPES_SR[3])
  expect((await golpesGuardados(t.rondaId))[JR]?.['3']).toBe(GOLPES_JR[3])

  // Recarga en medio de la ronda: el hoyo 2 sigue dado al Senior.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(match).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('HOYO 4', { exact: true }), 'tras recargar abre en el primer hoyo sin anotar').toBeVisible()
  await expect(match, 'tras recargar el match sigue iguales').toHaveAccessibleName(/: AS$/)
  const anterior = page.getByRole('button', { name: '← Anterior', exact: true })
  await tapNav(anterior)
  await tapNav(anterior)
  await expect(page.getByText('HOYO 2', { exact: true })).toBeVisible()
  await expect(chipDe(page, SR), 'el hoyo dado sobrevive a la recarga').toHaveAttribute('aria-pressed', 'true')
  await expect(match).toHaveAccessibleName(/Valdés gana el hoyo · AS$/)
  await tapNav(siguiente)
  await tapNav(siguiente)

  // Hoyos 4 a 9.
  for (let h = 4; h <= 9; h++) {
    await anotar(tarjetaDe(page, JR), GOLPES_JR[h], PAR_LEONES[h - 1])
    await anotar(tarjetaDe(page, SR), GOLPES_SR[h], PAR_LEONES[h - 1])
    if (h < 9) await tapNav(siguiente)
  }

  // Lo guardado: el 2 es CONCEDE del Junior y no existe para el Senior; el 3, los golpes de los dos.
  await expect.poll(() => golpesGuardados(t.rondaId), { timeout: 20_000, message: 'golpes del match' }).toEqual({
    [JR]: comoTexto({ ...GOLPES_JR, 2: CONCEDE }),
    [SR]: comoTexto(GOLPES_SR),
  })

  const final = page.getByRole('region', { name: /^Match.*: Junior ganó 1 UP$/ })
  await expect(final, 'con el hoyo dado contado como perdido el match termina 1 UP (no 2 UP)').toBeVisible({ timeout: 20_000 })
  await final.getByRole('button', { name: /^Finalizar match/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(t.rondaId), { timeout: 20_000, message: 'la tarjeta del match queda cerrada' }).toBe('finalizada')

  // El espectador sin cuenta.
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
  try {
    await expect(async () => {
      const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
      expect(res.status()).toBe(200)
      const copa = (await res.json()).copa as CopaApi
      expect(copa?.matches).toHaveLength(1)
      const m = copa.matches[0]
      const jr = m.a.nombre === JR ? 'a' : 'b'
      const sr = jr === 'a' ? 'b' : 'a'
      const g = (h: HoyoDeMatchApi, x: 'a' | 'b') => (x === 'a' ? h.golpesA : h.golpesB)
      const porNumero = Object.fromEntries(m.hoyos.map(h => [h.numero, h]))

      expect(porNumero[2].resultado, 'el hoyo 2 lo concedió el Junior').toBe(jr === 'a' ? 'conceded_a' : 'conceded_b')
      expect([g(porNumero[2], jr), g(porNumero[2], sr)], 'el hoyo dado no muestra golpes').toEqual([null, null])
      expect(porNumero[3].resultado, 'el 3 (dado y deshecho) quedó empatado').toBe('halved')
      expect([g(porNumero[3], jr), g(porNumero[3], sr)]).toEqual([GOLPES_JR[3], GOLPES_SR[3]])
      expect(m.hoyos.reduce((n, h) => n + h.recibeA + h.recibeB, 0), 'mismo índice: nadie recibe').toBe(0)

      const ganador = m.lider && m[m.lider].nombre
      expect([m.estado, m.marcador.replace(/\s+/g, ''), ganador, m.jugados]).toEqual(['cerrado', '1UP', JR, 9])
      const ladoJr = copa.lados.A.nombre === 'Junior' ? 'A' : 'B'
      const ladoSr = ladoJr === 'A' ? 'B' : 'A'
      expect([copa.marcador.oficial[ladoJr], copa.marcador.oficial[ladoSr], copa.marcador.cerrados, copa.marcador.enJuego]).toEqual([1, 0, 1, 0])
    }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })

    // 6. Lo mismo, en la pantalla del espectador (CopaRyder → tabla hoyo a hoyo de la copa, a 390 px). La API ya está
    //    bien: esto protege que el hoyo dado se PINTE como dado («—» para el que lo dio, ✓ para el que lo gana) y no
    //    como un hoyo sin anotar, y que el 3 (dado y deshecho) muestre los golpes de los dos.
    const visor = await ctx.newPage()
    const erroresDelVisor = erroresDePagina(visor)
    await visor.setViewportSize({ width: 390, height: 844 })
    await visor.goto(`/torneo/${s.slug}/en-vivo`)
    expect(visor.url(), 'ruta pública: sin sesión no manda al login').toContain(`/torneo/${s.slug}/en-vivo`)
    const fila = visor.getByRole('list', { name: 'Matches' }).getByRole('listitem').getByRole('button', { name: /Ortúzar contra .*Valdés|Valdés contra .*Ortúzar/ })
    await expect(fila, 'la fila del match dice quién ganó y por cuánto').toHaveAccessibleName(/Ortúzar gana 1 UP/i, { timeout: 30_000 })
    if ((await fila.getAttribute('aria-expanded')) !== 'true') await fila.click()
    await expect(fila).toHaveAttribute('aria-expanded', 'true')
    const verHoyos = visor.getByRole('button', { name: 'Ver hoyo a hoyo' })
    await expect(verHoyos, '«Ver hoyo a hoyo» se puede tocar con guante').toBeVisible()
    expect((await verHoyos.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await verHoyos.click()

    const hoyo = (n: number) => visor.getByRole('row').filter({ has: visor.getByRole('rowheader', { name: new RegExp(`^${n}\\s*Par`) }) })
    await expect(hoyo(1).getByRole('img', { name: `Ortúzar: ${GOLPES_JR[1]}, ganó el hoyo` }), 'hoyo 1: el Junior gana con par').toBeVisible()
    await expect(hoyo(1).getByRole('img', { name: `Valdés: ${GOLPES_SR[1]}` })).toBeVisible()
    await expect(hoyo(2).getByRole('img', { name: 'Ortúzar: dio el hoyo' }), 'hoyo 2: el Junior lo dio').toBeVisible()
    await expect(hoyo(2).getByRole('img', { name: 'Valdés: le dieron el hoyo' }), 'hoyo 2: el Senior lo gana sin golpes').toBeVisible()
    await expect(hoyo(2)).toContainText('AS')
    await expect(hoyo(3).getByRole('img', { name: `Ortúzar: ${GOLPES_JR[3]}` }), 'hoyo 3: el dado deshecho vuelve a sus golpes').toBeVisible()
    await expect(hoyo(3).getByRole('img', { name: `Valdés: ${GOLPES_SR[3]}` })).toBeVisible()
    await expect(hoyo(9)).toContainText('1UP')
    expect(erroresDelVisor).toEqual([])
  } finally {
    await ctx.close()
  }
  expect(errores).toEqual([])
})

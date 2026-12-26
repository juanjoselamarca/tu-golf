import { test, expect, type Locator, type Page } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { PAR_LEONES } from './helpers/simulacion-lb/oraculo'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo, type Sembrado,
} from './helpers/torneo-por-grupos'
import { tapNav } from './helpers/tap-nav'

/**
 * El eslabón «anotar» de la cadena crear → iniciar → ANOTAR → en vivo → cerrar, en los dos formatos del LB Open
 * (jue 10-dic-2026), tocando la tarjeta del grupo como lo hace el anotador en la cancha (los otros specs de torneo
 * escriben los golpes directo en la base):
 *  - Ryder: match play neto a 9 hoyos (1-9) en copa Junior vs Senior. El anotador anota hoyo a hoyo desde el par gris
 *    y «+», el match se decide 4&3 en el 6 y lo cierra con «Finalizar match» sin pasar por el 7, 8 y 9.
 *  - Padre-Hijo: scramble neto de parejas a 9 hoyos saliendo por el 10 (10-18). La tarjeta arranca en el 10, se
 *    anotan los nueve hoyos y se finaliza.
 * Se verifica lo que quedó guardado (golpe a golpe, sin hoyos inventados) y lo que le llega al espectador sin cuenta
 * por `/api/torneo/[slug]/live`, con el resultado calculado a mano. El anotador asignado del grupo es el organizador
 * (usuario de prueba, como el comité del LB Open): la tarjeta nace a su nombre y anota a los dos. Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

/** Igual que en el en vivo: el armado compartido de `/live` puede tardar hasta 30 s en mostrar un golpe nuevo. */
const ESPERA_DEL_ARMADO_MS = 45_000

/**
 * Anota `golpes` en una tarjeta sin nada en ese hoyo: parte del par gris («Par N, sin anotar» para el lector) y toca
 * «+» o «−»; el par se guarda explícito con «+» y «−». Devuelve el par que mostraba la tarjeta,
 * para comparar con el par real de la cancha.
 */
async function anotar(card: Locator, golpes: number): Promise<number> {
  const sinAnotar = card.getByText(/^Par \d+, sin anotar$/)
  await expect(sinAnotar).toBeAttached({ timeout: 20_000 })
  const par = Number((await sinAnotar.innerText()).match(/\d+/)?.[0])
  const dif = golpes - par
  const toques = dif === 0 ? ['+', '−'] : Array.from({ length: Math.abs(dif) }, () => (dif > 0 ? '+' : '−'))
  for (const t of toques) await card.getByRole('button', { name: t, exact: true }).click()
  return par
}

async function siguiente(page: Page) {
  await tapNav(page.getByRole('button', { name: /^Siguiente/ }))
}

async function abrirTarjeta(page: Page, codigo: string) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/ronda-libre/${codigo}/score-grupo`, { waitUntil: 'domcontentloaded' })
  // Ya hidratada (scorer listo para anotar), sigue en la tarjeta: nada lo sacó a otra pantalla ni a «¿Quién eres?».
  await expect(page.getByText(/^Par \d+, sin anotar$/).first()).toBeAttached({ timeout: 20_000 })
  expect(page.url(), 'el organizador entra a la tarjeta del grupo').toContain(`/ronda-libre/${codigo}/score-grupo`)
}

/** El comité anota la tarjeta del grupo (`tournament_groups.anotador_user_id`), fijado antes de iniciar como en el panel. */
async function organizadorAnota(s: Sembrado) {
  const filas = await sinError('anotador', adminClient().from('tournament_groups').update({ anotador_user_id: testUserId })
    .eq('tournament_id', s.tournamentId).select('id')) as unknown[]
  expect(filas.length).toBeGreaterThan(0)
}

/** La única tarjeta del torneo (un grupo), nacida a nombre del anotador asignado: modo anotador con su cuenta. */
async function laTarjetaDelGrupo(s: Sembrado) {
  const tarjetas = await tarjetasDelTorneo(s.tournamentId)
  expect(tarjetas, 'un grupo, una tarjeta').toHaveLength(1)
  const r = await sinError('anotador de la tarjeta', adminClient().from('rondas_libres').select('admin_mode, admin_user_id')
    .eq('id', tarjetas[0].rondaId).single()) as { admin_mode: boolean | null; admin_user_id: string | null }
  expect(r, 'la tarjeta la anota el anotador asignado (el organizador)').toEqual({ admin_mode: true, admin_user_id: testUserId })
  return tarjetas[0]
}

async function estadoDeLaRonda(rondaId: string): Promise<string | null> {
  const r = await sinError('estado', adminClient().from('rondas_libres').select('estado').eq('id', rondaId).single()) as { estado: string }
  return r.estado
}

// ────────────────────────────────────────────────────────────────────────────
// Ryder: match play neto a 9 hoyos, copa Junior vs Senior
// ────────────────────────────────────────────────────────────────────────────

test('Ryder: el anotador anota el match desde la tarjeta, se decide 4&3 y la copa lo suma', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const errores = erroresDePagina(page)
  const JR = 'E2E Junior Anota'
  const SR = 'E2E Senior Anota'
  const s: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-anota',
    nombre: 'E2E Ryder anota', formato: 'match_play', lados: ['Junior', 'Senior'],
    // Mismo índice, tee y género: nadie recibe golpes y el match neto es el de los golpes anotados.
    grupos: [{ nombre: 'Match 1', jugadores: [{ nombre: JR, indice: 12, lado: 0 }, { nombre: SR, indice: 12, lado: 1 }] }],
  })
  await organizadorAnota(s)
  await iniciarDesdeElPanel(page, s, 2)
  const t = await laTarjetaDelGrupo(s)
  expect(t).toMatchObject({ formato_juego: 'match_play', modo_juego: 'neto', holes: 9, hoyo_inicio: 1, estado: 'en_curso' })

  // Junior hace par del 1 al 6; Senior bogey del 1 al 4 y par en el 5 y el 6 → Junior 4 arriba con 3 por jugar: 4&3.
  const golpesJr = PAR_LEONES.slice(0, 6)
  const golpesSr = PAR_LEONES.slice(0, 6).map((p, i) => (i < 4 ? p + 1 : p))

  await abrirTarjeta(page, t.codigo)
  const tarjeta = (nombre: string) => page.locator('div')
    .filter({ has: page.getByText(nombre, { exact: true }) })
    .filter({ has: page.getByRole('button', { name: '+', exact: true }) }).last()
  for (let h = 0; h < 6; h++) {
    const parJr = await anotar(tarjeta(JR), golpesJr[h])
    const parSr = await anotar(tarjeta(SR), golpesSr[h])
    expect([parJr, parSr], `hoyo ${h + 1}: la tarjeta muestra el par de Los Leones`).toEqual([PAR_LEONES[h], PAR_LEONES[h]])
    if (h < 5) await siguiente(page)
  }

  // Decidido en el 6: el bloque del match (copa) dice el lado ganador y ofrece cerrar ese match ahí mismo.
  const match = page.getByRole('region', { name: 'Match 1: Junior ganó 4&3' })
  await expect(match).toBeVisible({ timeout: 20_000 })
  await expect(match).toContainText(JR)
  await expect(page.getByRole('button', { name: 'Hoyo 6, anotado' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hoyo 7', exact: true })).toBeVisible()
  await match.getByRole('button', { name: 'Finalizar match 1', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(t.rondaId), { timeout: 20_000, message: 'la tarjeta queda cerrada' }).toBe('finalizada')

  // Lo guardado es exactamente lo tocado: los hoyos 1 a 6, sin par inventado en el 7, 8 y 9.
  const filas = await sinError('golpes', adminClient().from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', t.rondaId)) as Array<{ nombre: string; scores: Record<string, number> }>
  const esperado = (g: number[]) => Object.fromEntries(g.map((x, i) => [String(i + 1), x]))
  expect(Object.fromEntries(filas.map(f => [f.nombre, f.scores]))).toEqual({ [JR]: esperado(golpesJr), [SR]: esperado(golpesSr) })

  // El espectador sin cuenta: match cerrado 4&3 a favor de Junior, la copa 1–0 oficial.
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
  try {
    await expect(async () => {
      const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
      expect(res.status()).toBe(200)
      const copa = (await res.json()).copa as {
        lados: Record<'A' | 'B', { nombre: string }>
        marcador: { oficial: Record<'A' | 'B', number>; cerrados: number; enJuego: number }
        matches: Array<{ estado: string; marcador: string; lider: 'a' | 'b' | null; jugados: number; a: { nombre: string; lado: 'A' | 'B' }; b: { nombre: string; lado: 'A' | 'B' } }>
      }
      expect(copa?.matches).toHaveLength(1)
      const jr = copa.lados.A.nombre === 'Junior' ? 'A' : 'B'
      const sr = jr === 'A' ? 'B' : 'A'
      const m = copa.matches[0]
      expect([m.estado, m.marcador.replace(/\s+/g, ''), m.lider && m[m.lider].nombre, m.jugados]).toEqual(['cerrado', '4&3', JR, 6])
      expect([copa.marcador.oficial[jr], copa.marcador.oficial[sr], copa.marcador.cerrados, copa.marcador.enJuego]).toEqual([1, 0, 1, 0])
    }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
  } finally {
    await ctx.close()
  }
  expect(errores).toEqual([])
})

// ────────────────────────────────────────────────────────────────────────────
// Padre-Hijo: scramble neto de parejas a 9 hoyos por el 10
// ────────────────────────────────────────────────────────────────────────────

test('Padre-Hijo: el anotador anota la pareja del 10 al 18 desde la tarjeta y el en vivo da su neto', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const errores = erroresDePagina(page)
  const PAREJA = 'E2E Pareja Anota'
  const s: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-anota',
    nombre: 'E2E Padre-Hijo anota', formato: 'scramble', hoyoInicio: 10,
    grupos: [{ nombre: PAREJA, jugadores: [{ nombre: 'E2E Padre Anota', indice: 10 }, { nombre: 'E2E Hijo Anota', indice: 20 }] }],
  })
  await organizadorAnota(s)
  await iniciarDesdeElPanel(page, s, 2)
  const t = await laTarjetaDelGrupo(s)
  expect(t).toMatchObject({ formato_juego: 'scramble', modo_juego: 'neto', holes: 9, hoyo_inicio: 10, estado: 'en_curso' })

  // Vuelta de Los Leones (par 36): birdie en el 10, bogey en el 13 y el 17, el resto par → 37 golpes.
  const par = PAR_LEONES.slice(9, 18)
  const golpes = par.map((p, i) => p + (i === 0 ? -1 : i === 3 || i === 7 ? 1 : 0))
  const total = golpes.reduce((a, b) => a + b, 0)
  expect(total).toBe(37)

  await abrirTarjeta(page, t.codigo)
  // La tarjeta de la pareja (diseño v26). Arranca en el hoyo 10, no en el 1: el primer par gris es el del 10 (4)
  // y lo guardado abajo cae en las claves 10 a 18.
  const card = page.locator('[id^="tarjeta-del-hoyo-"]').filter({ hasText: PAREJA })
  await expect(card).toBeVisible({ timeout: 20_000 })
  for (let h = 0; h < 9; h++) {
    // El torneo no pide drives (sin mínimo en team_config): la tarjeta no los muestra.
    await expect(card.getByRole('group', { name: 'Drive de' })).toHaveCount(0)
    const parVisto = await anotar(card, golpes[h])
    expect(parVisto, `hoyo ${10 + h}: la tarjeta muestra el par de Los Leones`).toBe(par[h])
    if (h < 8) await siguiente(page)
  }

  await tapNav(page.getByRole('button', { name: new RegExp(`^Finalizar (ronda|${PAREJA})$`) }))
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(t.rondaId), { timeout: 20_000, message: 'la tarjeta queda cerrada' }).toBe('finalizada')

  // Guardado: un golpe por hoyo, del 10 al 18, y nada en la ida.
  const eq = await sinError('pareja', adminClient().from('ronda_equipos').select('nombre, scores, handicap_equipo, handicap_equipo_juego').eq('ronda_id', t.rondaId)) as Array<{ nombre: string; scores: Record<string, number>; handicap_equipo: number; handicap_equipo_juego: number }>
  expect(eq).toHaveLength(1)
  expect(eq[0].scores).toEqual(Object.fromEntries(golpes.map((g, i) => [String(10 + i), g])))
  // Hándicap de pareja (35 % del menor + 15 % del mayor), vuelta de Los Leones blanco: de juego 4. El que se muestra
  // es ese mismo: en copa de 9 hoyos el hándicap visible es el del nueve (Juanjo 8-dic), no el de 18, que sería 7
  // (cálculo a mano en torneo-en-vivo-copa-y-scramble.spec.ts, misma pareja 10 y 20).
  expect([eq[0].handicap_equipo, eq[0].handicap_equipo_juego]).toEqual([4, 4])

  // El espectador sin cuenta: 37 brutos − 4 = 33 netos, 3 bajo el par de la vuelta, F.
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
  try {
    await expect(async () => {
      const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
      expect(res.status()).toBe(200)
      const teams = (await res.json()).teams as Array<{ name: string; team_scores_per_hole: number[]; team_total: number; gross_total: number; vs_par: number; thru: number; hoyos: Array<{ numero: number }> }>
      expect(teams).toHaveLength(1)
      const e = teams[0]
      expect({ name: e.name, porHoyo: e.team_scores_per_hole, bruto: e.gross_total, neto: e.team_total, vsPar: e.vs_par, thru: e.thru })
        .toEqual({ name: PAREJA, porHoyo: golpes, bruto: 37, neto: 33, vsPar: -3, thru: 9 })
      expect(e.hoyos.map(x => x.numero)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18])
    }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
  } finally {
    await ctx.close()
  }
  expect(errores).toEqual([])
})

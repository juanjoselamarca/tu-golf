import { test, expect, type Locator, type Page } from '@playwright/test'
import { marcarAvisoNoMolestarVisto } from './helpers/aviso-no-molestar'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { LEONES_DAMAS } from './helpers/simulacion-lb/datos'
import { ch9, hoyosConGolpe, match, PAR_LEONES, SI_DAMAS, SI_VARONES, TEES } from './helpers/simulacion-lb/oraculo'
import {
  erroresDePagina, iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo, type Sembrado,
} from './helpers/torneo-por-grupos'

/**
 * La salida compartida del Ryder del LB Open (jue 10-dic-2026): dos matches de la copa que salen a la misma hora con UN
 * anotador se anotan en UNA pantalla, cada uno en su tarjeta. Hasta hoy esto solo lo recorría la simulación (que no
 * corre en el CI). Lo que se protege, tocando la pantalla como el anotador en la cancha:
 *  1. Las dos tarjetas de match aparecen juntas al abrir cualquiera de las dos.
 *  2. Match mixto con golpes de ventaja (decisión LB-22): la dama que recibe tiene golpe en los hoyos de menor SI de
 *     la tabla DAMAS, no la de varones. El resultado se eligió para que la tabla lo discrimine (DAMAS 1 UP, VARONES 2&1)
 *     y el reparto hoyo a hoyo se compara con el oráculo independiente de los specs del LB (`oraculo.ts`).
 *  3. El otro match se decide 5&4 en el 5: «Finalizar match 2» cierra SOLO esa tarjeta; el mixto sigue anotándose
 *     en la misma pantalla hasta el 9 y se cierra con su propio «Finalizar».
 *  4. Lo guardado golpe a golpe y lo que ve el espectador sin cuenta (`/api/torneo/[slug]/live`): marcadores y copa.
 * El anotador asignado de los dos grupos es el organizador (usuario de prueba). Todo se borra en afterAll.
 */

let testUserId = ''
const torneos: string[] = []

test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

/** El armado compartido de `/live` puede tardar hasta 30 s en mostrar un golpe nuevo. */
const ESPERA_DEL_ARMADO_MS = 45_000
const HOYOS = [1, 2, 3, 4, 5, 6, 7, 8, 9]
/** La salida del grupo: la misma hora para los dos matches (eso los junta en una pantalla). */
const SALIDA = '2026-12-10T11:20:00+00:00'

const JR1 = 'E2E Jr Mixto'
const DAMA = 'E2E Dama Mixto'
const JR2 = 'E2E Jr Corto'
const SR2 = 'E2E Sr Corto'

// Match 1 (mixto): varón 4,0 desde blanco contra dama 12,0 desde rojo DAMAS (la pareja del caso 5 de la simulación
// del día difícil: CH 9 h 2 contra 8 → 6 golpes para la dama).
// Si se carga el rating de la ida de rojo DAMAS (LB-26) en la base de pruebas, el CH de la dama cambia y el reparto de
// /live deja de calzar aunque el motor esté bien: actualizar `TEES.rojo.cr9` en oraculo.ts antes de buscar un bug.
const GOLPES_JR1 = [4, 4, 3, 5, 3, 3, 4, 4, 5]
const GOLPES_DAMA = [5, 5, 3, 6, 5, 3, 5, 5, 6]
// Match 2: mismo índice, nadie recibe. Junior hace par; Senior bogey del 1 al 5 → 5 arriba con 4 por jugar: 5&4.
const GOLPES_JR2 = PAR_LEONES.slice(0, 5)
const GOLPES_SR2 = PAR_LEONES.slice(0, 5).map(p => p + 1)

/** Lo que tiene que dar el mixto, calculado sin la app: CH 9 h, hoyos con golpe por tabla y el match neto. */
function esperadoDelMixto() {
  const chJr = ch9(4, TEES.blanco, 'front')
  const chDama = ch9(12, TEES.rojo, 'front')
  const golpes = chDama - chJr
  const conDamas = hoyosConGolpe(golpes, HOYOS, SI_DAMAS)
  const conVarones = hoyosConGolpe(golpes, HOYOS, SI_VARONES)
  const r = match(GOLPES_JR1, GOLPES_DAMA, new Map(), conDamas, HOYOS)
  const rVarones = match(GOLPES_JR1, GOLPES_DAMA, new Map(), conVarones, HOYOS)
  return { chJr, chDama, golpes, hoyosDama: [...conDamas.keys()].sort((a, b) => a - b), r, rVarones }
}

/** Anota `golpes` en una tarjeta de jugador sin nada en ese hoyo: «Anotar par N» y luego «+» o «−». */
async function anotar(card: Locator, golpes: number, parEsperado: number) {
  const boton = card.getByRole('button', { name: `Anotar par ${parEsperado}`, exact: true })
  await expect(boton, `la tarjeta muestra el par ${parEsperado} de Los Leones`).toBeVisible({ timeout: 20_000 })
  await boton.click()
  const dif = golpes - parEsperado
  for (let k = 0; k < Math.abs(dif); k++) await card.getByRole('button', { name: dif > 0 ? '+' : '−', exact: true }).click()
}

const regionDelMatch = (page: Page, n: number) => page.getByRole('region', { name: new RegExp(`^Match ${n}:`) })

/** La tarjeta de un jugador dentro de la tarjeta de su match (la que tiene los controles de anotar). */
function tarjetaDe(page: Page, zona: Locator, nombre: string): Locator {
  return zona.locator('div')
    .filter({ has: page.getByText(nombre, { exact: true }) })
    .filter({ has: page.getByRole('button', { name: /^Anotar par \d|^\+$/ }) }).last()
}

async function estadoDeLaRonda(rondaId: string): Promise<string | null> {
  const r = await sinError('estado', adminClient().from('rondas_libres').select('estado').eq('id', rondaId).single()) as { estado: string }
  return r.estado
}

async function golpesGuardados(rondaId: string): Promise<Record<string, Record<string, number>>> {
  const filas = await sinError('golpes', adminClient().from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', rondaId)) as Array<{ nombre: string; scores: Record<string, number> | null }>
  return Object.fromEntries(filas.map(f => [f.nombre, f.scores ?? {}]))
}

const porHoyo = (g: number[]) => Object.fromEntries(g.map((x, i) => [String(i + 1), x]))

type MatchApi = {
  grupo: string
  estado: string
  marcador: string
  lider: 'a' | 'b' | null
  jugados: number
  a: { nombre: string; lado: 'A' | 'B' }
  b: { nombre: string; lado: 'A' | 'B' }
  hoyos: Array<{ numero: number; recibeA: number; recibeB: number }>
}
type CopaApi = {
  lados: Record<'A' | 'B', { nombre: string }>
  marcador: { oficial: Record<'A' | 'B', number>; cerrados: number; enJuego: number }
  matches: MatchApi[]
}

test('Ryder: dos matches en una salida — el mixto recibe con la tabla DAMAS y «Finalizar match 2» cierra solo ese', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000)
  const errores = erroresDePagina(page)

  // El oráculo antes que la app: 6 golpes para la dama, en los SI 1·3·5·7·9·11 de DAMAS (hoyos 4·7·9·2·8·1), y el
  // resultado cambia si se usara la tabla de varones (el hoyo 1 de DAMAS es el 5 de VARONES).
  const esp = esperadoDelMixto()
  expect([esp.chJr, esp.chDama, esp.golpes]).toEqual([2, 8, 6])
  expect(esp.hoyosDama).toEqual([1, 2, 4, 7, 8, 9])
  expect(esp.r.texto).toBe('1 UP')
  expect(esp.r.ganador).toBe('A')
  expect(esp.rVarones.texto, 'el caso discrimina la tabla del que recibe').toBe('2&1')

  const s: Sembrado = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-salida',
    nombre: 'E2E Ryder salida', formato: 'match_play', lados: ['Junior', 'Senior'],
    grupos: [
      { nombre: 'Match 1', jugadores: [{ nombre: JR1, indice: 4, lado: 0 }, { nombre: DAMA, indice: 12, lado: 1 }] },
      { nombre: 'Match 2', jugadores: [{ nombre: JR2, indice: 10, lado: 0 }, { nombre: SR2, indice: 10, lado: 1 }] },
    ],
  })
  const admin = adminClient()
  // La dama juega desde rojo (DAMAS), como en el panel al asignar tees. Los dos grupos: misma hora, mismo anotador.
  // El tee lo fija `players.tee_id` (lo que guarda el panel); su carta es la de DAMAS, distinta de la del torneo.
  const rojoDamas = await sinError('tee rojo DAMAS', admin.from('course_tees').select('id, nombre')
    .eq('course_id', LEONES_DAMAS).ilike('nombre', 'rojo%')) as Array<{ id: string; nombre: string }>
  expect(rojoDamas, 'Los Leones DAMAS tiene un solo tee rojo').toHaveLength(1)
  const dama = await sinError('dama', admin.from('players').update({ genero: 'F', tees: 'rojo', tee_id: rojoDamas[0].id })
    .eq('tournament_id', s.tournamentId).eq('player_name', DAMA).select('id')) as unknown[]
  expect(dama).toHaveLength(1)
  const grupos = await sinError('salida', admin.from('tournament_groups').update({ tee_time: SALIDA, anotador_user_id: testUserId })
    .eq('tournament_id', s.tournamentId).select('id')) as unknown[]
  expect(grupos).toHaveLength(2)

  await iniciarDesdeElPanel(page, s, 4)
  const tarjetas = await tarjetasDelTorneo(s.tournamentId)
  expect(tarjetas.map(t => [t.grupo, t.formato_juego, t.modo_juego, t.holes, t.hoyo_inicio, t.estado])).toEqual([
    ['Match 1', 'match_play', 'neto', 9, 1, 'en_curso'],
    ['Match 2', 'match_play', 'neto', 9, 1, 'en_curso'],
  ])
  const [t1, t2] = tarjetas

  // Se entra por la tarjeta del Match 2: la pantalla de la salida trae las dos.
  await page.setViewportSize({ width: 390, height: 844 })
  await marcarAvisoNoMolestarVisto(page, t1.codigo)
  await marcarAvisoNoMolestarVisto(page, t2.codigo)
  await page.goto(`/ronda-libre/${t2.codigo}/score-grupo`, { waitUntil: 'domcontentloaded' })
  const m1 = regionDelMatch(page, 1)
  const m2 = regionDelMatch(page, 2)
  await expect(m1, 'el Match 1 está en la pantalla de la salida').toBeVisible({ timeout: 30_000 })
  await expect(m2, 'el Match 2 está en la pantalla de la salida').toBeVisible()
  await expect(tarjetaDe(page, m1, JR1)).toBeVisible()
  await expect(tarjetaDe(page, m1, DAMA)).toBeVisible()
  await expect(tarjetaDe(page, m2, JR2)).toBeVisible()
  await expect(tarjetaDe(page, m2, SR2)).toBeVisible()

  // Hoyos 1 a 5: los dos matches en la misma pantalla.
  for (let h = 0; h < 5; h++) {
    await anotar(tarjetaDe(page, m1, JR1), GOLPES_JR1[h], PAR_LEONES[h])
    await anotar(tarjetaDe(page, m1, DAMA), GOLPES_DAMA[h], PAR_LEONES[h])
    await anotar(tarjetaDe(page, m2, JR2), GOLPES_JR2[h], PAR_LEONES[h])
    await anotar(tarjetaDe(page, m2, SR2), GOLPES_SR2[h], PAR_LEONES[h])
    if (h < 4) await page.getByRole('button', { name: /^Siguiente/ }).click()
  }

  // Match 2 decidido 5&4 en el 5: se cierra solo ese, desde su tarjeta.
  const m2Decidido = page.getByRole('region', { name: 'Match 2: Junior ganó 5&4' })
  await expect(m2Decidido).toBeVisible({ timeout: 20_000 })
  await m2Decidido.getByRole('button', { name: 'Finalizar match 2', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(t2.rondaId), { timeout: 20_000, message: 'la tarjeta del Match 2 queda cerrada' }).toBe('finalizada')
  expect(await estadoDeLaRonda(t1.rondaId), 'cerrar el Match 2 no cierra el Match 1').toBe('en_curso')

  // El mixto sigue en la misma pantalla: hoyos 6 a 9.
  expect([t1.codigo, t2.codigo].map(c => `/ronda-libre/${c}/score-grupo`), 'finalizar un match no saca al anotador de la salida')
    .toContain(new URL(page.url()).pathname)
  await expect(m1).toBeVisible({ timeout: 20_000 })
  for (let h = 5; h < 9; h++) {
    await page.getByRole('button', { name: /^Siguiente/ }).click()
    await anotar(tarjetaDe(page, m1, JR1), GOLPES_JR1[h], PAR_LEONES[h])
    await anotar(tarjetaDe(page, m1, DAMA), GOLPES_DAMA[h], PAR_LEONES[h])
  }

  // Lo guardado: el Match 2 solo del 1 al 5 (nada inventado después del cierre); el mixto, los nueve.
  await expect.poll(() => golpesGuardados(t1.rondaId), { timeout: 20_000, message: 'golpes del Match 1' })
    .toEqual({ [JR1]: porHoyo(GOLPES_JR1), [DAMA]: porHoyo(GOLPES_DAMA) })
  expect(await golpesGuardados(t2.rondaId)).toEqual({ [JR2]: porHoyo(GOLPES_JR2), [SR2]: porHoyo(GOLPES_SR2) })

  const m1Final = page.getByRole('region', { name: /^Match 1: Junior ganó 1 UP/ })
  await expect(m1Final).toBeVisible({ timeout: 20_000 })
  await m1Final.getByRole('button', { name: 'Finalizar match 1', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect.poll(() => estadoDeLaRonda(t1.rondaId), { timeout: 20_000, message: 'la tarjeta del Match 1 queda cerrada' }).toBe('finalizada')

  // El espectador sin cuenta: el reparto de golpes del mixto hoyo a hoyo, los dos marcadores y la copa 2–0.
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL })
  try {
    await expect(async () => {
      const res = await ctx.request.get(`/api/torneo/${s.slug}/live`)
      expect(res.status()).toBe(200)
      const copa = (await res.json()).copa as CopaApi
      expect(copa?.matches).toHaveLength(2)
      const jr = copa.lados.A.nombre === 'Junior' ? 'A' : 'B'
      const sr = jr === 'A' ? 'B' : 'A'
      const porGrupo = Object.fromEntries(copa.matches.map(m => [m.grupo, m]))
      const mixto = porGrupo['Match 1']
      const corto = porGrupo['Match 2']

      // Reparto: quién es a/b lo decide la API; los golpes los recibe solo la dama, en los hoyos de la tabla DAMAS.
      const ladoDama = mixto.a.nombre === DAMA ? 'A' : 'B'
      const recibeDama = mixto.hoyos.filter(h => (ladoDama === 'A' ? h.recibeA : h.recibeB) > 0).map(h => h.numero).sort((x, y) => x - y)
      const recibeJr = mixto.hoyos.reduce((n, h) => n + (ladoDama === 'A' ? h.recibeB : h.recibeA), 0)
      expect(recibeDama, 'la dama recibe en los SI más bajos de la tabla DAMAS').toEqual(esp.hoyosDama)
      expect(recibeJr, 'el varón no recibe golpes').toBe(0)

      const ganador = (m: MatchApi) => m.lider && m[m.lider].nombre
      expect([mixto.estado, mixto.marcador.replace(/\s+/g, ''), ganador(mixto), mixto.jugados]).toEqual(['cerrado', '1UP', JR1, 9])
      expect([corto.estado, corto.marcador.replace(/\s+/g, ''), ganador(corto), corto.jugados]).toEqual(['cerrado', '5&4', JR2, 5])
      expect(corto.hoyos.reduce((n, h) => n + h.recibeA + h.recibeB, 0), 'Match 2: mismo índice, nadie recibe').toBe(0)
      expect([copa.marcador.oficial[jr], copa.marcador.oficial[sr], copa.marcador.cerrados, copa.marcador.enJuego]).toEqual([2, 0, 2, 0])
    }).toPass({ timeout: ESPERA_DEL_ARMADO_MS })
  } finally {
    await ctx.close()
  }
  expect(errores).toEqual([])
})

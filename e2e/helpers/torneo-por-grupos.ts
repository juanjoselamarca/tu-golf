import { randomUUID } from 'node:crypto'
import { expect, test, type Browser, type Locator, type Page, type Response } from '@playwright/test'
import { adminClient, DEFAULT_COURSE_ID, sinError, sufijo } from './ronda-fixture'

/**
 * Torneos que juegan con una tarjeta de ronda libre por grupo (match play de a 2, scramble de parejas): los dos
 * formatos del LB Open. Siembra, inicio desde el panel, lectura de las tarjetas y limpieza, compartidos por los specs
 * `torneo-iniciar-match-play-scramble`, `torneo-cerrar-match-play-scramble`, los de salida
 * (`torneo-salida-*`) y `torneo-copa-hoyo-dado`.
 */

/** `lado`: en una copa, a cuál de los dos equipos (`lados` del torneo) pertenece: 0 o 1. */
export interface Jugador { nombre: string; indice: number; conCuenta?: boolean; lado?: 0 | 1 }
export interface Sembrado { tournamentId: string; slug: string }

/**
 * Torneo de 9 hoyos en Los Leones (tee blanco, WHS) con inscripciones abiertas y cada inscrito ya en su grupo, tal
 * como queda cuando el organizador termina de armar los grupos y está por iniciar. El organizador es `organizerId`.
 * El id del torneo se agrega a `registro` apenas existe, para que la limpieza lo encuentre aunque algo falle después.
 */
export async function sembrarTorneoAbierto(opts: {
  organizerId: string
  registro: string[]
  slugPrefijo: string
  nombre: string
  formato: 'match_play' | 'scramble'
  grupos: Array<{ nombre: string; jugadores: Jugador[] }>
  /** Copa por equipos (match play con exactamente dos categorías): los nombres de los dos lados. */
  lados?: [string, string]
  /** 10 = un torneo de 9 hoyos que juega la vuelta (10-18). Por defecto sale por el 1. */
  hoyoInicio?: 1 | 10
}): Promise<Sembrado> {
  const admin = adminClient()
  const slug = `${opts.slugPrefijo}-${opts.formato.replace('_', '-')}-${sufijo()}`
  const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const t = await sinError('insert tournaments', admin.from('tournaments').insert({
    name: opts.nombre,
    slug,
    organizer_id: opts.organizerId,
    course_id: DEFAULT_COURSE_ID,
    course_name: 'Los Leones',
    tees: 'blanco',
    date_start: fecha,
    format: opts.formato,
    formato_juego: opts.formato,
    modo_juego: 'neto',
    hcp_calc_mode: 'whs',
    hcp_pct: 100,
    hole_count: 9,
    ...(opts.hoyoInicio ? { hoyo_inicio: opts.hoyoInicio } : {}),
    total_rounds: 1,
    status: 'open',
    team_config: opts.formato === 'scramble'
      ? { size: 2, handicap: { modo: 'oficial' }, formation_mode: 'manual' }
      : null,
  }).select('id').single()) as { id: string }
  opts.registro.push(t.id)

  const categorias: string[] = []
  for (const nombre of opts.lados ?? []) {
    const c = await sinError('insert categories', admin.from('categories').insert({ tournament_id: t.id, name: nombre }).select('id').single()) as { id: string }
    categorias.push(c.id)
  }

  for (let gi = 0; gi < opts.grupos.length; gi++) {
    const g = opts.grupos[gi]
    const grupo = await sinError('insert tournament_groups', admin.from('tournament_groups').insert({
      tournament_id: t.id, name: g.nombre, sort_order: gi,
    }).select('id').single()) as { id: string }
    for (const j of g.jugadores) {
      const p = await sinError('insert players', admin.from('players').insert({
        tournament_id: t.id,
        user_id: j.conCuenta ? opts.organizerId : null,
        // players exige user_id XOR pending_user_id: el invitado precargado lleva un id propio (como guest-join).
        pending_user_id: j.conCuenta ? null : randomUUID(),
        player_name: j.conCuenta ? null : j.nombre,
        handicap_at_registration: j.indice,
        status: 'approved',
        tees: 'blanco',
        genero: 'M',
        ...(j.lado != null && categorias[j.lado] ? { category_id: categorias[j.lado] } : {}),
      }).select('id').single()) as { id: string }
      await sinError('insert tournament_group_players', admin.from('tournament_group_players').insert({
        group_id: grupo.id, player_id: p.id,
      }).select('id'))
    }
  }
  return { tournamentId: t.id, slug }
}

/** Ventana del límite de inicios de `/api/torneos/[slug]/start`. */
const VENTANA_DE_INICIOS_MS = 10 * 60_000

/**
 * Toca «Iniciar torneo» y afirma que la ruta de inicio respondió 200. Lo usa todo spec de `mobile-chromium-auth` que
 * inicia un torneo: la ruta acepta 10 inicios cada 10 minutos por organizador y la suite entera inicia con el mismo
 * usuario e2e. Con el cupo agotado (429) espera a que se renueve la ventana y vuelve a tocar, como un organizador; un
 * segundo 429 sí es un error.
 */
export async function confirmarInicio(page: Page, slug: string, confirmar: Locator): Promise<void> {
  // La app pregunta (GET) antes de iniciar (POST): si el GET falla o trae un motivo, el POST nunca sale.
  const tocar = async () => {
    const esDelInicio = (r: Response, metodo: string) => r.request().method() === metodo && new URL(r.url()).pathname === `/api/torneos/${slug}/start`
    const post = page.waitForResponse(r => esDelInicio(r, 'POST'), { timeout: 60_000 }).catch(() => null)
    const [pre] = await Promise.all([page.waitForResponse(r => esDelInicio(r, 'GET'), { timeout: 30_000 }), confirmar.click()])
    const cuerpo = await pre.json().catch(() => ({})) as { motivo?: string | null; error?: string }
    expect({ status: pre.status(), motivo: cuerpo.motivo ?? null, error: cuerpo.error ?? null }, 'la revisión previa deja iniciar')
      .toEqual({ status: 200, motivo: null, error: null })
    const res = await post
    if (!res) throw new Error('la app no mandó el inicio (POST) en 60 s, con la revisión previa en verde')
    return res
  }
  let res = await tocar()
  if (res.status() === 429) {
    const espera = Math.max(0, new Date(res.headers()['x-ratelimit-reset'] ?? NaN).getTime() - Date.now()) + 1_000
    if (!(espera <= VENTANA_DE_INICIOS_MS + 1_000)) throw new Error(`429 al iniciar sin una hora de renovación creíble: ${espera} ms`)
    console.log(`[confirmarInicio] límite de inicios alcanzado: espera ${Math.ceil(espera / 1000)} s`)
    test.setTimeout(test.info().timeout + espera)
    await page.waitForTimeout(espera)
    await expect(confirmar).toBeEnabled()
    res = await tocar()
  }
  expect(res.status(), `iniciar el torneo: ${await res.text().catch(() => '(sin cuerpo)')}`).toBe(200)
}

/** Abre el panel de inscritos, aprieta «Revisar e iniciar», confirma y espera que el torneo quede en juego. */
export async function iniciarDesdeElPanel(page: Page, s: Sembrado, inscritos: number) {
  await page.goto(`/organizador/${s.slug}/jugadores`)
  expect(page.url()).not.toContain('/login')
  const boton = page.getByRole('button', { name: 'Revisar e iniciar' })
  await expect(boton).toBeEnabled({ timeout: 30_000 })
  await boton.click()
  // «Revisar» (pantalla 9) con todo en «Listo»; su botón «Iniciar torneo» es la confirmación.
  const { count } = await adminClient().from('players').select('id', { count: 'exact', head: true }).eq('tournament_id', s.tournamentId).eq('status', 'approved')
  expect(count, 'los inscritos que se sembraron').toBe(inscritos)
  const hoja = page.getByRole('dialog', { name: 'Revisar' })
  await expect(hoja.getByRole('heading', { name: 'Listo' })).toBeVisible({ timeout: 20_000 })
  await expect(hoja.getByTestId('revisar-falta')).toHaveCount(0)
  const confirmar = hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })
  await expect(confirmar).toBeEnabled()
  await confirmarInicio(page, s.slug, confirmar)
  await expect.poll(async () => {
    const { data } = await adminClient().from('tournaments').select('status').eq('id', s.tournamentId).single()
    return data?.status
  }, { timeout: 30_000, message: 'el torneo pasa a en juego' }).toBe('in_progress')
}

export interface TarjetaDelGrupo {
  grupo: string
  codigo: string
  rondaId: string
  formato_juego: string
  modo_juego: string
  holes: number
  hoyo_inicio: number
  hcp_pct: number | null
  estado: string
  jugadores: Array<{ nombre: string; handicap: number | null; handicap_de_inscripcion: boolean | null; user_id: string | null }>
}

/** La tarjeta (ronda libre) de cada grupo, en el orden de los grupos, con sus jugadores por nombre. */
export async function tarjetasDelTorneo(tournamentId: string): Promise<TarjetaDelGrupo[]> {
  const admin = adminClient()
  const grupos = await sinError('grupos', admin.from('tournament_groups')
    .select('name, ronda_libre_id, tournament_group_players(jugador_ronda_id)')
    .eq('tournament_id', tournamentId).order('sort_order')) as Array<{
      name: string; ronda_libre_id: string | null; tournament_group_players: Array<{ jugador_ronda_id: string | null }>
    }>
  const out: TarjetaDelGrupo[] = []
  for (const g of grupos) {
    expect(g.ronda_libre_id, `el grupo «${g.name}» quedó enlazado a su tarjeta`).toBeTruthy()
    expect(g.tournament_group_players.every(gp => gp.jugador_ronda_id), `todos los de «${g.name}» están en la tarjeta`).toBe(true)
    const r = await sinError('ronda', admin.from('rondas_libres')
      .select('id, codigo, formato_juego, modo_juego, holes, hoyo_inicio, hcp_pct, estado')
      .eq('id', g.ronda_libre_id as string).single()) as Omit<TarjetaDelGrupo, 'grupo' | 'jugadores' | 'rondaId'> & { id: string }
    const jugadores = await sinError('jugadores', admin.from('ronda_libre_jugadores')
      .select('nombre, handicap, handicap_de_inscripcion, user_id').eq('ronda_id', r.id).order('nombre')) as TarjetaDelGrupo['jugadores']
    out.push({ ...r, rondaId: r.id, grupo: g.name, jugadores })
  }
  return out
}

/**
 * Borra los torneos sembrados y las tarjetas que armó el inicio. Las tarjetas cuelgan del grupo (RESTRICT): se leen
 * antes de borrar el torneo. Si esa lectura fallara y se siguiera, el torneo se borraría y sus rondas (FK sin ON
 * DELETE) quedarían huérfanas. Lanza con todo lo que no pudo borrar.
 */
export async function limpiarTorneos(ids: string[]): Promise<void> {
  const admin = adminClient()
  const errores: string[] = []
  for (const id of ids) {
    const { data: grupos, error: eG } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', id)
    if (eG) { errores.push(`tournament_groups ${id}: ${eG.message}`); continue }
    const rondas = (grupos ?? []).map(g => g.ronda_libre_id as string | null).filter((r): r is string => Boolean(r))
    const { error: eT } = await admin.from('tournaments').delete().eq('id', id)
    if (eT) errores.push(`tournaments ${id}: ${eT.message}`)
    if (rondas.length > 0) {
      const { error: eR } = await admin.from('rondas_libres').delete().in('id', rondas)
      if (eR) errores.push(`rondas_libres ${rondas.join(',')}: ${eR.message}`)
    }
  }
  if (errores.length > 0) throw new Error(`Limpieza incompleta: ${errores.join(' · ')}`)
}

/** Junta los errores de JavaScript de la página (un crash del cliente que la UI podría tapar). */
export function erroresDePagina(page: Page): string[] {
  const errores: string[] = []
  page.on('pageerror', e => errores.push(e.message))
  return errores
}

// ── Cierre del comité y visor sin cuenta: compartidos por los specs de la ficha cerrada ──

/**
 * El cierre del comité con la sesión del organizador (lo mismo que hace «Cerrar torneo» del panel: `close_tournament`
 * de /api/game). Verifica que el torneo y todas sus rounds quedaron cerrados.
 */
export async function cerrarComoElComite(page: Page, s: Sembrado) {
  const res = await page.request.post('/api/game', { data: { action: 'close_tournament', tournament_id: s.tournamentId } })
  expect(res.status(), await res.text()).toBe(200)
  const admin = adminClient()
  const t = await sinError('torneo', admin.from('tournaments').select('status').eq('id', s.tournamentId).single()) as { status: string }
  expect(t.status).toBe('closed')
  const rounds = await sinError('rounds', admin.from('rounds').select('status').eq('tournament_id', s.tournamentId)) as Array<{ status: string }>
  expect(rounds.length).toBeGreaterThan(0)
  expect(rounds.every(r => r.status === 'closed'), `rounds: ${rounds.map(r => r.status).join(',')}`).toBe(true)
}

/** Un visor sin sesión (el proyecto trae la del organizador): contexto limpio, mismo ancho de teléfono. */
export async function abrirComoEspectador(browser: Browser, baseURL: string | undefined, ruta: string) {
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errores = erroresDePagina(page)
  await page.goto(ruta)
  return { ctx, page, errores }
}

/** Texto visible normalizado: guiones tipográficos a «-», espacios colapsados. */
export const plano = (x: string) => x.replace(/[−–]/g, '-').replace(/\s+/g, ' ').trim()

// ── Anotar en la pantalla del anotador (score-grupo) y leer lo guardado: compartido por los specs de salida y de copa ──

/**
 * Anota `golpes` en una tarjeta (jugador o pareja) sin nada en ese hoyo. El número sin anotar parte en el par gris
 * (para el lector «Par N, sin anotar», `ParSinAnotar`) y «+» / «−» parten de él. El par se guarda explícito con «+» y
 * «−», sin depender de que «Siguiente» lo confirme: el hoyo en que se decide
 * un match no siempre lleva «Siguiente».
 */
export async function anotar(card: Locator, golpes: number, parEsperado: number) {
  const sinAnotar = card.getByText(`Par ${parEsperado}, sin anotar`, { exact: true })
  await expect(sinAnotar, `la tarjeta muestra el par ${parEsperado} de Los Leones`).toBeAttached({ timeout: 20_000 })
  const dif = golpes - parEsperado
  const toques = dif === 0 ? ['+', '−'] : Array.from({ length: Math.abs(dif) }, () => (dif > 0 ? '+' : '−'))
  for (const t of toques) await card.getByRole('button', { name: t, exact: true }).click()
}

/** La tarjeta de un jugador dentro de la tarjeta de su match (`zona`): la que tiene los controles de anotar. */
export function tarjetaDeJugadorDelMatch(page: Page, zona: Locator, nombre: string): Locator {
  return zona.locator('div')
    .filter({ has: page.getByText(nombre, { exact: true }) })
    .filter({ has: page.getByRole('button', { name: '+', exact: true }) }).last()
}

/** `rondas_libres.estado` de una tarjeta ('en_curso', 'finalizada'…). */
export async function estadoDeLaRonda(rondaId: string): Promise<string | null> {
  const r = await sinError('estado', adminClient().from('rondas_libres').select('estado').eq('id', rondaId).single()) as { estado: string }
  return r.estado
}

/** Los golpes guardados de cada jugador de la tarjeta, por nombre y hoyo («"3": 4»; CONCEDE = -1). */
export async function golpesGuardados(rondaId: string): Promise<Record<string, Record<string, number>>> {
  const filas = await sinError('golpes', adminClient().from('ronda_libre_jugadores').select('nombre, scores').eq('ronda_id', rondaId)) as Array<{ nombre: string; scores: Record<string, number> | null }>
  return Object.fromEntries(filas.map(f => [f.nombre, f.scores ?? {}]))
}

/** Lo que `/api/torneo/[slug]/live` devuelve de la copa (el subconjunto que miran los specs). */
export interface HoyoDeMatchApi { numero: number; golpesA: number | null; golpesB: number | null; recibeA: number; recibeB: number; resultado: string; estado: number }
export interface MatchApi {
  grupo: string
  estado: string
  marcador: string
  lider: 'a' | 'b' | null
  jugados: number
  a: { nombre: string; lado: 'A' | 'B' }
  b: { nombre: string; lado: 'A' | 'B' }
  hoyos: HoyoDeMatchApi[]
}
export interface CopaApi {
  lados: Record<'A' | 'B', { nombre: string }>
  marcador: { oficial: Record<'A' | 'B', number>; cerrados: number; enJuego: number }
  matches: MatchApi[]
}

/** La copa de /api/torneo/[slug]/live con lo que dice si está decidida (lo que leen los specs de la ficha cerrada). */
export type CopaDecidida = CopaApi & {
  sinMarcador: unknown[]
  marcador: CopaApi['marcador'] & { sinEmpezar: number; puntosEnJuego: number; puntosParaGanar: number; decidida: 'A' | 'B' | 'empate' | null }
}

/** Quién ganó el match, por nombre (null si quedó AS o no terminó): el lado `a`/`b` que da la API no dice quién es. */
export const ganadorDelMatch = (m: MatchApi): string | null => (m.lider ? m[m.lider].nombre : null)

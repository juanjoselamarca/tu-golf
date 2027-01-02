/**
 * GET /api/torneo/[slug]/live — leaderboard en vivo de un torneo, cacheable en el
 * CDN (reemplazo de Supabase Realtime + router.refresh, incidente Los Leones).
 * Cadena real: route → fetchTorneoEnVivoRow → armarTorneoEnVivo → motor + regla
 * canónica de #509 (`vistaPublica`, `boardPublicoRondaLibre`); sólo Supabase y la
 * lectura de índices (`indicesDePerfil`) son falsos. Contrato:
 * - misma respuesta para todos (cliente anónimo, sin cookies) y cache en el CDN;
 * - `profiles` jamás con el cliente anónimo; el índice sólo vía `indicesDePerfil`;
 * - camino de RONDA LIBRE, visor sin sesión: nada neto; torneo neto → sólo bruto;
 * - torneos LEGACY: completos para cualquiera (decisión 2 de #509);
 * - errores de la base NUNCA al CDN; query strings → 400 sin consultar.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

type Res = { data: unknown; error: unknown }
const consultasAnon: string[] = []
let tablas: Record<string, unknown> = {}
let errorEn: string | null = null

function fake(datos: () => Record<string, unknown>) {
  return {
    from(tabla: string) {
      consultasAnon.push(tabla)
      const res = (): Res => (errorEn === tabla
        ? { data: null, error: { code: '57014', message: 'statement timeout' } }
        : { data: datos()[tabla] ?? null, error: null })
      const b: unknown = new Proxy({}, {
        get(_t, k) {
          if (k === 'then') return (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(res()).then(ok, ko)
          if (k === 'single' || k === 'maybeSingle') return async () => {
            const r = res()
            return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }
          }
          return () => b
        },
      })
      return b
    },
  }
}

const createAnonClient = vi.fn(() => fake(() => tablas))
vi.mock('@/utils/supabase/anon', () => ({ createAnonClient: () => createAnonClient() }))
const indicesDePerfil = vi.fn(async (ids: readonly string[]) => new Map(ids.filter((id) => id === 'u-ana').map((id) => [id, INDICE_DE_PERFIL] as [string, number])))
vi.mock('@/lib/data/indices-de-perfil', () => ({ indicesDePerfil: (ids: readonly string[]) => indicesDePerfil(ids) }))
vi.mock('@/utils/supabase/server', () => ({ createClient: () => { throw new Error('la ruta pública no puede leer la sesión') } }))
const captureError = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => captureError(...a) }))

const leerCruces = vi.fn(async (): Promise<unknown[]> => [])
vi.mock('@/lib/data/tournaments/cruces-de-la-llave-servidor', () => ({ crucesDeLaLlaveDelTorneo: () => leerCruces() }))

import { GET } from '@/app/api/torneo/[slug]/live/route'
import { tarjetaDelEnVivo } from '@/app/torneo/[slug]/en-vivo/formats/tarjeta-en-vivo'
import { strokesRecibidosEnHoyo } from '@/golf/core/scoring'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'

const INDICE_DE_PERFIL = 27.3
const hoyos = (golpes: number[]) => golpes.map((g, i) => ({ hole_number: i + 1, gross_score: g }))
const CATALOGO = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
const BASE = {
  id: 't1', slug: 'copa-qa', name: 'Copa QA', format: 'stroke_play', formato_juego: 'stroke_play', modo_juego: 'neto',
  hole_count: 9, total_rounds: 1, status: 'in_progress', date_start: '2026-10-08', date_end: '2026-10-08',
  course_id: 'cancha-1', tees: 'azul', hcp_calc_mode: null, courses: { nombre: 'QA', par_total: 36 },
  categories: [{ id: 'c1', name: 'General' }],
}
// ── Legacy: players + rounds + hole_scores (sin grupos de ronda libre) ──
const LEGACY = { ...BASE, tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: null, tournament_group_players: [{ player_id: 'p1' }] }] }
const PLAYERS = [{
  id: 'p1', handicap_at_registration: 12.4, player_name: 'Pablo', category_id: 'c1', tee_id: null, genero: null,
  profiles: null, categories: { name: 'General', default_tee_color: null, gender: null },
  rounds: [{ id: 'r1', status: 'in_progress', total_gross: null, total_net: null, total_points: null, round_number: 1, hole_scores: hoyos([4, 5, 3]) }],
}]
// ── Camino de ronda libre: grupos con ronda_libre_id ──
const RL = { ...BASE, tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [] }] }
const JUGADORES = [
  { id: 'j-ana', nombre: 'Ana', user_id: 'u-ana', scores: { 1: 5, 2: 5, 3: 5 }, handicap: null, tees: 'azul', ronda_id: 'rl1' },
  { id: 'j-inv', nombre: 'Invitada', user_id: null, scores: { 1: 4, 2: 4, 3: 4 }, handicap: 14, tees: 'azul', ronda_id: 'rl1' },
]

const pedir = (slug = 'copa-qa', query = '') =>
  GET(new Request(`http://localhost/api/torneo/${slug}/live${query}`), { params: Promise.resolve({ slug }) })

beforeEach(() => {
  vi.clearAllMocks()
  consultasAnon.length = 0
  errorEn = null
  tablas = { tournaments: LEGACY, players: PLAYERS, course_holes: CATALOGO, course_tees: [], courses: null }
})

describe('GET /api/torneo/[slug]/live', () => {
  it('200 cacheable en el CDN (no en el navegador) con sólo las claves de la vista', async () => {
    const res = await pedir()
    expect(res.status).toBe(200)
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10, stale-while-revalidate=30')
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate')
    const json = await res.json()
    expect(Object.keys(json).sort()).toEqual(['armadoEn', 'categories', 'groups', 'hoyosDeLasTarjetas', 'players', 'teams', 'tournament'])
    expect(json.groups).toEqual([{ id: 'g1', name: 'Grupo 1' }])
    // La tarjeta de cada jugador: los hoyos viajan una vez, con par y stroke index, y su hándicap entero.
    expect(json.hoyosDeLasTarjetas.porRonda).toBeUndefined()
    expect(json.hoyosDeLasTarjetas.base).toHaveLength(json.tournament.hole_count)
    expect(Object.keys(json.hoyosDeLasTarjetas.base[0]).sort()).toEqual(['numero', 'par', 'stroke_index'])
    for (const p of json.players) expect(p.tarjeta.hcp === null || Number.isInteger(p.tarjeta.hcp)).toBe(true)
    expect(json.players[0]).toMatchObject({ id: 'p1', gross_total: 12, thru: 3, group_id: 'g1', category_id: 'c1' })
  })

  it('la tarjeta cuadra con su fila: gross menos los palos de los hoyos jugados da el neto (LEGACY y tarjetas de grupo; también en gross y al 80 %)', async () => {
    const cuadra = async () => {
      const json = await (await pedir()).json()
      const t = { hoyos: json.hoyosDeLasTarjetas, formato: json.tournament.format, modo: json.tournament.modo, totalRondas: 1 }
      const filas = json.players.filter((p: { thru: number }) => p.thru > 0)
      expect(filas.length).toBeGreaterThan(0)
      for (const p of filas) {
        const tarjeta = tarjetaDelEnVivo(p, t)!
        const si = normalizedStrokeIndexByHole(tarjeta.holes, 9, tarjeta.holes.map((h) => h.numero))
        const palos = Object.keys(tarjeta.scores).reduce((a, h) => a + strokesRecibidosEnHoyo(tarjeta.courseHandicap, si[Number(h)], 9), 0)
        expect(palos).toBeGreaterThan(0)
        expect(p.gross_total - palos).toBe(p.net_total)
      }
    }
    for (const cambio of [{}, { modo_juego: 'gross' }, { hcp_pct: 80 }]) {
      tablas = { ...tablas, tournaments: { ...LEGACY, ...cambio } }
      await cuadra()
      // La tarjeta del grupo hereda el % del torneo.
      const ronda = { id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul', hcp_pct: cambio.hcp_pct ?? null }
      tablas = { ...tablas, tournaments: { ...RL, ...cambio }, ronda_libre_jugadores: JUGADORES, rondas_libres: [ronda] }
      await cuadra()
    }
  })

  it('porcentaje de hándicap: viaja el aviso, y al 100 % no', async () => {
    expect((await (await pedir()).json()).tournament.etiquetaHcpPct).toBeUndefined()
    tablas = { ...tablas, tournaments: { ...LEGACY, hcp_pct: 80 } }
    expect((await (await pedir()).json()).tournament.etiquetaHcpPct).toBe('Hándicap al 80 %')
  })

  it('match play con llave: no se arma la copa (los matches se leen una vez, como cruces de la llave; 5b)', async () => {
    const porIniciar = { ...BASE, format: 'match_play', formato_juego: 'match_play', status: 'open', tournament_groups: [{ id: 'g1', name: 'Match 1', ronda_libre_id: null, tournament_group_players: [] }] }
    tablas = { ...tablas, tournaments: porIniciar, players: [] }
    // Sin llave: la copa por iniciar (el 0 a 0), como siempre.
    expect((await (await pedir()).json()).copa).toBeDefined()
    tablas = { ...tablas, tournaments: { ...porIniciar, bracket_mode: 'single_elimination' } }
    const json = await (await pedir()).json()
    expect(json.hoyosDeLasTarjetas).toBeUndefined()
    expect(json.copa).toBeUndefined()
    // La llave todavía sin armar: tampoco viaja (la vista muestra su estado vacío).
    expect(json.llave).toBeUndefined()
    expect(leerCruces).toHaveBeenCalled()
  })

  it('el status viaja ESCRITO (published no se aplana a closed): la cabecera del organizador dice "Publicado"', async () => {
    tablas.tournaments = { ...LEGACY, status: 'published' }
    const json = await (await pedir()).json()
    expect(json.tournament.status).toBe('published')
    expect(json.tournament).not.toHaveProperty('organizer_id')
  })

  it('torneo LEGACY neto: completo para cualquiera (decisión 2 de #509) — HCP de inscripción y neto', async () => {
    const json = await (await pedir()).json()
    expect(json.tournament).toMatchObject({ modo: 'neto', caminoRondaLibre: false, vista: { sinNeto: false, soloBruto: false } })
    // Inscrito con 12.4: la columna HCP lleva el hándicap entero, el decimal es del índice.
    expect(json.players[0].handicap_index).toBe(12)
    expect(json.players[0].net_total).toBeDefined()
    expect(consultasAnon).not.toContain('profiles')
  })

  it('camino de RONDA LIBRE, Stableford NETO, sin sesión: lo mismo que con sesión — HCP, puntos netos y ranking neto (28-dic)', async () => {
    tablas = { ...tablas, tournaments: { ...RL, format: 'stableford', formato_juego: 'stableford' }, ronda_libre_jugadores: JUGADORES, rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }] }
    const res = await pedir()
    // Al CDN: la misma respuesta para todos (con o sin sesión).
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10, stale-while-revalidate=30')
    const texto = await res.text()
    const json = JSON.parse(texto)
    expect(json.tournament).toMatchObject({ modo: 'neto', format: 'stableford', modoReal: 'neto', caminoRondaLibre: true, vista: { soloBruto: false, sinNeto: false, ocultaHandicap: false } })
    const porNombre = Object.fromEntries(json.players.map((p: { name: string }) => [p.name, p]))
    // El HCP mostrado de Ana sale del índice de su perfil (leído por la canónica): un derivado, como con sesión.
    expect(typeof porNombre.Ana.handicap_index).toBe('number')
    expect(typeof porNombre.Invitada.handicap_index).toBe('number')
    for (const p of json.players) expect(typeof p.points_total).toBe('number')
    // Ranking por puntos NETOS: Ana (27.3) recibe más golpes que la invitada (14) y la pasa pese a sus 3 golpes más.
    expect(json.players.map((p: { name: string }) => p.name)).toEqual(['Ana', 'Invitada'])
    expect(json.players[0].group_id).toBe('g1')
    // Solo derivados: ni la columna del índice ni columnas de perfil; nunca con el anónimo.
    expect(texto).not.toMatch(/"indice"|"profiles"|"user_id"/)
    expect(consultasAnon).not.toContain('profiles')
    expect(indicesDePerfil).toHaveBeenCalledWith(['u-ana'])
  })

  it('camino de RONDA LIBRE, torneo GROSS, sin sesión: el HCP de todos viaja, el del jugador con cuenta también (28-dic)', async () => {
    tablas = { ...tablas, tournaments: { ...RL, modo_juego: 'gross' }, ronda_libre_jugadores: JUGADORES, rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }] }
    const json = await (await pedir()).json()
    expect(json.tournament.vista).toMatchObject({ sinNeto: false, soloBruto: false, ocultaHandicap: false })
    const porNombre = Object.fromEntries(json.players.map((p: { name: string }) => [p.name, p]))
    expect(typeof porNombre.Ana.handicap_index).toBe('number')
    expect(typeof porNombre.Invitada.handicap_index).toBe('number')
    // Gross: el ranking es por golpes brutos (la invitada, 12, adelante de Ana, 15).
    expect(json.players.map((p: { name: string }) => p.name)).toEqual(['Invitada', 'Ana'])
  })

  it('#813 camino de RONDA LIBRE: el WD sale del ranking y va al pie marcado, con sus golpes', async () => {
    // Ana se retiró: va mejor que la invitada en golpes pero no puede seguir rankeada.
    const jugadores = [
      { ...JUGADORES[0], scores: { 1: 3, 2: 4, 3: 4 } },
      { ...JUGADORES[1], scores: { 1: 4, 2: 5, 3: 5, 4: 4 } },
    ]
    tablas = {
      ...tablas,
      tournaments: { ...RL, modo_juego: 'gross', tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [
        { player_id: 'p-ana', jugador_ronda_id: 'j-ana' }, { player_id: 'p-inv', jugador_ronda_id: 'j-inv' },
      ] }] },
      players: [{ id: 'p-ana', user_id: 'u-ana', status: 'withdrawn', status_reason: null, player_name: null, profiles: null }],
      ronda_libre_jugadores: jugadores,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
    }
    const json = await (await pedir()).json()
    expect(json.players.map((p: { name: string }) => p.name)).toEqual(['Invitada'])
    expect(json.fuera).toEqual([{
      id: 'j-ana', name: 'Ana', status: 'withdrawn', reason: null, group_id: 'g1',
      score: { valor: -1, esPuntos: false, grossTotal: 11, hoyos: 3 },
    }])
  })

  describe('what the board lets follow', () => {
    const grupo = { id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [
      { player_id: 'p-ana', jugador_ronda_id: 'j-ana' }, { player_id: 'p-inv', jugador_ronda_id: 'j-inv' },
    ] }
    const equipo = (id: string, jugadores: string[]) => ({
      id, nombre: id, handicap_equipo: null, scores: { 1: 4 }, ronda_id: 'rl1',
      ronda_equipo_jugadores: jugadores.map((jugador_id, orden) => ({ jugador_id, orden })),
    })
    const conGrupo = (formato: string, ronda_equipos: unknown[] = []) => {
      tablas = {
        ...tablas,
        tournaments: { ...RL, modo_juego: 'gross', format: formato, formato_juego: formato, tournament_groups: [grupo] },
        players: [],
        ronda_libre_jugadores: JUGADORES,
        rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
        tournament_groups: [grupo],
        ronda_equipos,
      }
    }

    it('individual on group cards: the tournament and each player, by the tournament player behind the card', async () => {
      conGrupo('stroke_play')
      const json = await (await pedir()).json()
      expect(json.tournament.follow).toEqual(['tournament', 'player'])
      expect(json.players.map((p: { id: string; follow_player_id?: string }) => [p.id, p.follow_player_id]))
        .toEqual([['j-inv', 'p-inv'], ['j-ana', 'p-ana']])
    })

    it('a team whose card is the team alone, by its group; a card with two teams, none', async () => {
      conGrupo('scramble', [equipo('e1', ['j-ana', 'j-inv'])])
      let json = await (await pedir()).json()
      expect(json.tournament.follow).toEqual(['tournament', 'team'])
      expect(json.teams.map((t: { follow_group_id?: string }) => t.follow_group_id)).toEqual(['g1'])
      expect(json.teams[0].players.every((p: { follow_player_id?: string }) => p.follow_player_id === undefined)).toBe(true)

      conGrupo('scramble', [equipo('e1', ['j-ana']), equipo('e2', ['j-inv'])])
      json = await (await pedir()).json()
      expect(json.teams).toHaveLength(2)
      expect(json.teams.map((t: { follow_group_id?: string }) => t.follow_group_id)).toEqual([undefined, undefined])
    })

    it('a legacy tournament is never told: nothing to follow', async () => {
      const json = await (await pedir()).json()
      expect(json.tournament.follow).toEqual([])
      expect(json.players[0].follow_player_id).toBeUndefined()
    })
  })

  describe('#813 equipos con un WD/DQ (decisiones de Juanjo, 17-nov)', () => {
    const conEstado = (formato: string, estado: 'withdrawn' | 'disqualified', quien: 'ana' | 'inv') => {
      const grupo = { id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [
        { player_id: 'p-ana', jugador_ronda_id: 'j-ana' }, { player_id: 'p-inv', jugador_ronda_id: 'j-inv' },
      ] }
      tablas = {
        ...tablas,
        tournaments: { ...RL, modo_juego: 'gross', format: formato, formato_juego: formato, tournament_groups: [grupo] },
        players: [{ id: `p-${quien}`, user_id: quien === 'ana' ? 'u-ana' : null, status: estado, status_reason: 'Lesión', player_name: null, profiles: null }],
        ronda_libre_jugadores: JUGADORES,
        rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
        tournament_groups: [grupo],
        ronda_equipos: [{ id: 'e1', nombre: 'Los Leones', handicap_equipo: null, scores: { 1: 4, 2: 3 }, ronda_id: 'rl1', ronda_equipo_jugadores: [{ jugador_id: 'j-ana', orden: 0 }, { jugador_id: 'j-inv', orden: 1 }] }],
      }
    }

    it('foursome: un miembro WD saca al EQUIPO del ranking y lo deja al pie con su score (Regla 22)', async () => {
      conEstado('foursome', 'withdrawn', 'ana')
      const json = await (await pedir()).json()
      expect(json.teams).toEqual([])
      expect(json.fuera).toEqual([{
        id: 'e1', name: 'Los Leones', status: 'withdrawn', reason: null,
        score: { valor: -1, esPuntos: false, grossTotal: 7, hoyos: 2 },
      }])
    })

    it('foursome con un DQ: el equipo va al pie como DQ', async () => {
      conEstado('foursome', 'disqualified', 'inv')
      const json = await (await pedir()).json()
      expect(json.teams).toEqual([])
      expect(json.fuera).toMatchObject([{ id: 'e1', status: 'disqualified' }])
    })

    it('scramble: con un WD el equipo SIGUE rankeado con quien queda, sin pie', async () => {
      conEstado('scramble', 'withdrawn', 'ana')
      const json = await (await pedir()).json()
      expect(json.teams).toHaveLength(1)
      expect(json.teams[0]).toMatchObject({ id: 'e1', team_total: 7 })
      expect(json.fuera).toBeUndefined()
      // El retirado va marcado en la fila de su equipo (decisión 17-nov).
      expect(json.teams[0].players.map((p: { name: string }) => p.name)).toEqual(['Ana\u00a0·\u00a0WD', 'Invitada'])
    })

    it('mejor bola, WD: sin cambios — los hoyos que el retirado ya jugó cuentan (Regla 23.4)', async () => {
      conEstado('best_ball', 'withdrawn', 'inv')
      const json = await (await pedir()).json()
      // Mejor bola por hoyo: Invitada 4-4-4 gana a Ana 5-5-5 → 12.
      expect(json.teams[0]).toMatchObject({ team_total: 12, thru: 3 })
      expect(json.fuera).toBeUndefined()
    })

    it('mejor bola, DQ: los golpes del descalificado no cuentan en NINGÚN hoyo; el equipo sigue con el compañero', async () => {
      conEstado('best_ball', 'disqualified', 'inv')
      const json = await (await pedir()).json()
      // Sin las 4-4-4 de la Invitada, queda la tarjeta de Ana: 5-5-5 → 15.
      expect(json.teams[0]).toMatchObject({ team_total: 15, thru: 3 })
      expect(json.fuera).toBeUndefined()
      expect(json.teams[0].players.map((p: { name: string }) => p.name)).toEqual(['Ana', 'Invitada\u00a0·\u00a0DQ'])
    })

    it('mejor bola, DQ con un hoyo que sólo anotó el descalificado: el EQUIPO entero va al pie como DQ (R3.3c/23.2b)', async () => {
      conEstado('best_ball', 'disqualified', 'inv')
      tablas.ronda_libre_jugadores = [{ ...JUGADORES[0], scores: { 1: 5, 2: 5 } }, JUGADORES[1]]
      const json = await (await pedir()).json()
      expect(json.teams).toEqual([])
      expect(json.fuera).toMatchObject([{ id: 'e1', name: 'Los Leones', status: 'disqualified' }])
    })

    it('mejor bola, ambos DQ: el equipo va al pie como DQ', async () => {
      conEstado('best_ball', 'disqualified', 'inv')
      tablas.players = [
        { id: 'p-ana', user_id: 'u-ana', status: 'disqualified', status_reason: null, player_name: null, profiles: null },
        { id: 'p-inv', user_id: null, status: 'disqualified', status_reason: null, player_name: null, profiles: null },
      ]
      const json = await (await pedir()).json()
      expect(json.teams).toEqual([])
      expect(json.fuera).toMatchObject([{ id: 'e1', status: 'disqualified' }])
    })
  })

  // Fable vuelta 2 (espectador torneo): "nadie fuera" devolvía al WD/DQ al ranking en un 200 cacheable.
  it('#813 si el estado WD/DQ no se puede leer, /live responde 503 sin caché (el WD/DQ no vuelve al ranking)', async () => {
    errorEn = 'players'
    tablas = {
      ...tablas,
      tournaments: { ...RL, modo_juego: 'gross', tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [{ player_id: 'p-ana', jugador_ronda_id: 'j-ana' }] }] },
      ronda_libre_jugadores: JUGADORES,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
    }
    const res = await pedir()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'api.torneo.live' }))
  })

  // Fable vuelta 2 P2-6: cada espectador relee cada 10 s; una caída no puede mandar un aviso por poll.
  it('una caída sostenida avisa una vez por torneo; un armado bueno la rearma', async () => {
    const base = tablas
    const caido = () => { errorEn = 'players'; tablas = { ...base, tournaments: { ...RL, modo_juego: 'gross', tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [{ player_id: 'p-ana', jugador_ronda_id: 'j-ana' }] }] }, ronda_libre_jugadores: JUGADORES, rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }] } }
    const avisos = () => captureError.mock.calls.filter((c) => (c as unknown as [unknown, { context?: string }])[1]?.context === 'api.torneo.live').length
    caido()
    for (let i = 0; i < 3; i++) expect((await pedir('dedupe-qa')).status).toBe(503)
    expect(avisos(), 'tres polls caídos, un aviso').toBe(1)
    expect((await pedir('otro-qa')).status).toBe(503)
    expect(avisos(), 'otro torneo avisa aparte').toBe(2)
    errorEn = null
    expect((await pedir('dedupe-qa')).status).toBe(200)
    caido()
    expect((await pedir('dedupe-qa')).status).toBe(503)
    expect(avisos(), 'vuelve a caer tras un armado bueno: avisa').toBe(3)
  })

  it('#813 Stableford: el pie muestra PUNTOS, no vs par', async () => {
    tablas = {
      ...tablas,
      tournaments: { ...RL, modo_juego: 'gross', format: 'stableford', formato_juego: 'stableford', tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1', tournament_group_players: [{ player_id: 'p-inv', jugador_ronda_id: 'j-inv' }] }] },
      players: [{ id: 'p-inv', user_id: null, status: 'withdrawn', status_reason: null, player_name: null, profiles: null }],
      ronda_libre_jugadores: JUGADORES,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
    }
    const json = await (await pedir()).json()
    expect(json.fuera).toHaveLength(1)
    expect(json.fuera[0].score).toMatchObject({ esPuntos: true, hoyos: 3 })
    expect(json.fuera[0].score.valor).toBeGreaterThan(0)
  })

  it('Stableford con puntos propios: el payload lo dice (puntosPropios) para que la cabecera en vivo lo muestre', async () => {
    const PROPIA = { albatross_or_better: 9, eagle: 7, birdie: 5, par: 2, bogey: 0, double_or_worse: -1 }
    const base = { ...RL, modo_juego: 'gross', format: 'stableford', formato_juego: 'stableford' }
    tablas = { ...tablas, tournaments: { ...base, stableford_points: PROPIA }, ronda_libre_jugadores: JUGADORES, rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }] }
    expect((await (await pedir()).json()).tournament.puntosPropios).toBe(true)
    tablas = { ...tablas, tournaments: { ...base, stableford_points: null } }
    expect((await (await pedir()).json()).tournament.puntosPropios).toBe(false)
  })

  it('scramble NETO (ronda libre), sin sesión: equipos en NETO con su HCP, como con sesión; el índice de perfil sólo por la canónica', async () => {
    tablas = {
      ...tablas,
      tournaments: { ...RL, format: 'scramble', formato_juego: 'scramble' },
      ronda_libre_jugadores: JUGADORES,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
      tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1' }],
      ronda_equipos: [{ id: 'e1', nombre: 'Los Leones', handicap_equipo: null, scores: { 1: 4, 2: 3 }, ronda_id: 'rl1', ronda_equipo_jugadores: [{ jugador_id: 'j-ana', orden: 0 }, { jugador_id: 'j-inv', orden: 1 }] }],
    }
    const res = await pedir()
    const texto = await res.text()
    const json = JSON.parse(texto)
    expect(json.teams).toHaveLength(1)
    expect(json.teams[0]).toMatchObject({ id: 'e1', name: 'Los Leones', thru: 2, modo: 'neto', gross_total: 7 }) // 4 + 3 brutos
    expect(json.teams[0]).toHaveProperty('hcp_equipo')
    expect(typeof json.teams[0].golpes_jugados).toBe('number')
    expect(json.teams[0].players.map((p: { name: string }) => p.name)).toEqual(['Ana', 'Invitada'])
    // Solo derivados: el HCP del equipo y su neto, nunca columnas crudas ni del perfil.
    expect(texto).not.toMatch(/handicap_equipo|teamHandicapJuego|"indice"|"profiles"/)
    expect(consultasAnon).not.toContain('profiles')
  })

  // Fable #1088 (3ª vuelta): el sábado la vista decide «Padre-Hijo» con `tournament.format`; si llegara crudo
  // (o como otra cosa) no habría GWI. Punta a punta: ruta → armarTorneoEnVivo → predicado y GWI de la vista.
  it.each([
    ['las dos columnas, como lo escribe el flujo de creación', { format: 'scramble', formato_juego: 'scramble' }],
    ['solo la columna vieja (formato_juego null)', { format: 'scramble', formato_juego: null }],
    ['formato_juego manda sobre una columna vieja distinta', { format: 'stroke_play', formato_juego: 'scramble' }],
  ])('Padre-Hijo (scramble neto 9 hoyos, de un evento), sin sesión: llega normalizado y con GWI — %s', async (_c, columnas) => {
    tablas = {
      ...tablas,
      tournaments: { ...RL, ...columnas },
      ronda_libre_jugadores: JUGADORES,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
      tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1' }],
      ronda_equipos: [
        { id: 'e1', nombre: 'Lamarca', handicap_equipo: 6, scores: { 1: 4, 2: 3, 3: 4 }, ronda_id: 'rl1', ronda_equipo_jugadores: [{ jugador_id: 'j-ana', orden: 0 }] },
        { id: 'e2', nombre: 'Ross', handicap_equipo: 4, scores: { 1: 4 }, ronda_id: 'rl1', ronda_equipo_jugadores: [{ jugador_id: 'j-inv', orden: 0 }] },
      ],
    }
    const json = await (await pedir()).json()
    expect(json.tournament.format).toBe('scramble')
    expect(json.tournament.hole_count).toBe(9)
    expect(json.teams).toHaveLength(2)
    for (const t of json.teams) {
      expect(t.modo).toBe('neto')
      expect(typeof t.gross_vs_par).toBe('number')
      expect(typeof t.golpes_jugados).toBe('number')
    }
    const { esPadreHijoEnVivo } = await import('@/app/torneo/[slug]/en-vivo/formats/PadreHijoEnVivo')
    const { gwiDelPadreHijoEnVivo } = await import('@/app/torneo/[slug]/en-vivo/formats/transiciones-del-padre-hijo')
    expect(esPadreHijoEnVivo({ teams: json.teams, delEvento: true, formato: json.tournament.format, holeCount: json.tournament.hole_count })).toBe(true)
    const gwi = gwiDelPadreHijoEnVivo(json.teams, json.tournament.hole_count)
    expect(gwi).not.toBeNull()
    expect(Object.keys(gwi!).sort()).toEqual(['e1', 'e2'])
  })

  it('si la lectura de índices de los equipos falla: 200 con equiposNoDisponibles (nunca un 0 silencioso ni la página caída)', async () => {
    // Best ball (scramble y foursome ya no leen índices: usan el handicap de equipo guardado).
    // 1ª lectura (board individual) bien; 2ª (equipos) cae por statement timeout.
    indicesDePerfil
      .mockResolvedValueOnce(new Map())
      .mockRejectedValueOnce(new Error('No se pudieron leer los índices de perfil: statement timeout'))
    tablas = {
      ...tablas,
      tournaments: { ...RL, format: 'best_ball', formato_juego: 'best_ball' },
      ronda_libre_jugadores: JUGADORES,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
      tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1' }],
      ronda_equipos: [{ id: 'e1', nombre: 'Los Leones', handicap_equipo: null, scores: { 1: 4 }, ronda_id: 'rl1', ronda_equipo_jugadores: [{ jugador_id: 'j-ana', orden: 0 }] }],
    }
    const res = await pedir()
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.equiposNoDisponibles).toBe(true)
    expect(json.teams).toEqual([])
    // Degradada: nunca cacheable (si no, el CDN se la sirve a todos).
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBeNull()
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'torneo.en-vivo.equipos' }))
  })

  it('error de la base en ronda_equipos (no "no hay equipos"): equiposNoDisponibles, sin equipos con nombres "?"', async () => {
    errorEn = 'ronda_equipos'
    tablas = {
      ...tablas,
      tournaments: { ...RL, format: 'scramble', formato_juego: 'scramble' },
      ronda_libre_jugadores: JUGADORES,
      rondas_libres: [{ id: 'rl1', course_id: 'cancha-1', holes: 9, recorridos: null, tees: 'azul' }],
      tournament_groups: [{ id: 'g1', name: 'Grupo 1', ronda_libre_id: 'rl1' }],
    }
    const res = await pedir()
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.equiposNoDisponibles).toBe(true)
    expect(json.teams).toEqual([])
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('torneo inexistente o no público → 404 cache corto', async () => {
    tablas = { ...tablas, tournaments: null }
    const res = await pedir('no-existe')
    expect(res.status).toBe(404)
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBe('max-age=10')
  })

  it('slug con forma inválida o query string → sin consultar la base', async () => {
    expect((await pedir('Copa QA;drop')).status).toBe(404)
    const r = await pedir('copa-qa', '?x=1')
    expect(r.status).toBe(400)
    expect(r.headers.get('Cache-Control')).toBe('private, no-store')
    expect(createAnonClient).not.toHaveBeenCalled()
  })

  it('base caída (statement timeout) → 503 y NUNCA al CDN', async () => {
    errorEn = 'tournaments'
    const res = await pedir()
    expect(res.status).toBe(503)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(res.headers.get('Vercel-CDN-Cache-Control')).toBeNull()
  })
})

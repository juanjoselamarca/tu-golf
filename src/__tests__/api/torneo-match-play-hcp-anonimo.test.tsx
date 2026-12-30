/**
 * Vuelta 3 Fable, P1-1 (decisión CTO 1-dic): en un torneo de MATCH PLAY neto, lo público para un visor
 * SIN sesión es el neto DEL MATCH (estado, golpes recibidos = diferencia). El hándicap personal de nadie
 * se puede DESPEJAR de lo que viaja: ni de `/api/torneo/[slug]/live` (JSON anónimo cacheado), ni del
 * payload de `/torneo/[slug]` (las mismas funciones que llama page.tsx), ni del render de respaldo
 * (`EnVivoDesdeLive`, que pinta esa misma respuesta de `/live`).
 *
 * "Despejar" = cualquiera de: un hándicap/índice que viaja; bruto y neto del MISMO jugador juntos
 * (hcp = bruto − neto); un "vs par" neto junto al bruto; el GWI (modela con el hándicap); golpes
 * recibidos del match que no sean la DIFERENCIA (uno de los dos siempre recibe 0).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

type Res = { data: unknown; error: unknown }
let tablas: Record<string, unknown> = {}

function fake(datos: () => Record<string, unknown>) {
  return {
    from(tabla: string) {
      const res = (): Res => ({ data: datos()[tabla] ?? null, error: null })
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

vi.mock('@/utils/supabase/anon', () => ({ createAnonClient: () => fake(() => tablas) }))
vi.mock('@/lib/data/indices-de-perfil', () => ({
  indicesDePerfil: async (ids: readonly string[]) => new Map(ids.filter((id) => id === 'u-ana').map((id) => [id, INDICE_ANA] as [string, number])),
}))
vi.mock('@/utils/supabase/server', () => ({ createClient: () => { throw new Error('la ruta pública no puede leer la sesión') } }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/torneo/ryder/en-vivo' }))
vi.mock('@/hooks/useEntitlement', () => ({ useEntitlement: () => ({ allowed: false, loading: false, tier: 'free', signedIn: false }) }))
let respuestaLive: unknown = null
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({
  loadTorneoEnVivo: async () => ({ status: 'ok', edadSegundos: 0, data: respuestaLive }),
}))

import { GET } from '@/app/api/torneo/[slug]/live/route'
import { fetchRondaLibreJugadoresConCourseHcp } from '@/lib/data/tournaments/leaderboard'
import { separarTarjetasFueraDelRanking, pieDeTarjetas } from '@/lib/data/tournaments/fuera-del-ranking'
import { boardPublicoRondaLibre, gwiDelBoardPublico, vistaPublica } from '@/lib/data/tournaments/vista-publica'
import { indicesDePerfil } from '@/lib/data/indices-de-perfil'
import EnVivoDesdeLive from '@/app/torneo/[slug]/en-vivo/EnVivoDesdeLive'

const INDICE_ANA = 27.3
const HCP_INVITADA = 14
const CATALOGO = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
const JUGADORES = [
  { id: 'j-ana', nombre: 'Ana Fuentes', user_id: 'u-ana', scores: { 1: 5, 2: 5, 3: 6 }, handicap: null, handicap_de_inscripcion: false, tees: 'azul', ronda_id: 'rl1' },
  { id: 'j-inv', nombre: 'Inés Ibáñez', user_id: null, scores: { 1: 4, 2: 4, 3: 4 }, handicap: HCP_INVITADA, handicap_de_inscripcion: false, tees: 'azul', ronda_id: 'rl1' },
]
const TORNEO = {
  id: 't1', slug: 'ryder', name: 'Ryder LB', format: 'match_play', formato_juego: 'match_play', modo_juego: 'neto',
  hole_count: 9, hoyo_inicio: 1, total_rounds: 1, status: 'in_progress', date_start: '2026-12-10', date_end: '2026-12-10',
  organizer_id: 'u-org', course_id: 'cancha-1', tees: 'azul', hcp_calc_mode: null, hcp_pct: null,
  courses: { nombre: 'LB', par_total: 36 },
  categories: [{ id: 'c-j', name: 'Junior' }, { id: 'c-s', name: 'Senior' }],
  tournament_groups: [{ id: 'g1', name: 'Match 1', ronda_libre_id: 'rl1', tournament_group_players: [
    { player_id: 'p-ana', jugador_ronda_id: 'j-ana' }, { player_id: 'p-inv', jugador_ronda_id: 'j-inv' },
  ] }],
}

beforeEach(() => {
  tablas = {
    tournaments: TORNEO,
    course_holes: CATALOGO,
    course_tees: [],
    courses: null,
    ronda_libre_jugadores: JUGADORES,
    rondas_libres: [{
      id: 'rl1', codigo: 'MP1', course_name: 'LB', course_id: 'cancha-1', tees: 'azul', holes: 9, hoyo_inicio: 1,
      estado: 'en_curso', modo_juego: 'neto', formato_juego: 'match_play', recorridos: null, hcp_pct: null,
      ronda_libre_jugadores: JUGADORES,
    }],
    players: [
      { id: 'p-ana', category_id: 'c-j', user_id: 'u-ana', status: 'active', status_reason: null, player_name: 'Ana Fuentes', profiles: null },
      { id: 'p-inv', category_id: 'c-s', user_id: null, status: 'active', status_reason: null, player_name: 'Inés Ibáñez', profiles: null },
    ],
  }
})

const CLAVES_DE_HANDICAP = /^(handicap|handicap_index|hcp|hcpDisplay|handicapInfo|courseHcp|course_handicap|indice)$/
const CLAVES_NETAS = /^(net_total|netTotal|netoTotal|points_total)$/

/** Recorre TODO el objeto y junta las formas de despejar un hándicap. Vacío = no se puede. */
function filtraciones(raiz: unknown): string[] {
  const out: string[] = []
  const visitar = (v: unknown, ruta: string) => {
    if (Array.isArray(v)) { v.forEach((x, i) => visitar(x, `${ruta}[${i}]`)); return }
    if (!v || typeof v !== 'object') return
    const o = v as Record<string, unknown>
    for (const [k, x] of Object.entries(o)) {
      if (CLAVES_DE_HANDICAP.test(k) && x != null) out.push(`${ruta}.${k} = ${JSON.stringify(x)}`)
      if (CLAVES_NETAS.test(k) && x != null) out.push(`${ruta}.${k} (neto por jugador) = ${JSON.stringify(x)}`)
      visitar(x, `${ruta}.${k}`)
    }
  }
  visitar(raiz, '$')
  return out
}

/** Los golpes recibidos del match son la DIFERENCIA de hándicaps: uno de los dos recibe 0 en los 9 hoyos. */
function golpesSonLaDiferencia(copa: { matches: Array<{ hoyos: Array<{ recibeA: number; recibeB: number }> }> }) {
  for (const m of copa.matches) {
    const a = m.hoyos.reduce((s, h) => s + h.recibeA, 0)
    const b = m.hoyos.reduce((s, h) => s + h.recibeB, 0)
    expect(Math.min(a, b)).toBe(0)
  }
}

async function liveAnonimo() {
  const res = await GET(new Request('http://localhost/api/torneo/ryder/live'), { params: Promise.resolve({ slug: 'ryder' }) })
  expect(res.status).toBe(200)
  return res.json()
}

describe('match play neto, visor sin sesión: el hándicap de nadie se puede despejar', () => {
  it('/api/torneo/[slug]/live: filas solo en bruto (vs par bruto), sin hándicap; la copa con la diferencia', async () => {
    const json = await liveAnonimo()
    expect(json.copa?.matches).toHaveLength(1)
    expect(filtraciones(json)).toEqual([])
    for (const p of json.players) expect(p.vs_par).toBe(p.gross_total - 4 * p.thru)
    golpesSonLaDiferencia(json.copa)
    expect(JSON.stringify(json)).not.toContain(String(INDICE_ANA))
    // El código de la tarjeta abre la ronda: no viaja al visor sin sesión (P2 Fable B v3, #954).
    expect(JSON.stringify(json)).not.toContain('MP1')
  })

  // P2 Fable B v3 (#954): tarjeta mixta, la jugadora con cuenta sale de las rojas (damas) y la invitada de las azules.
  it('/live con una tarjeta mixta (tees distintos, cuenta e invitada): tampoco se despeja un hándicap', async () => {
    const mixta = [{ ...JUGADORES[0], tees: 'rojo' }, JUGADORES[1]]
    tablas = {
      ...tablas,
      ronda_libre_jugadores: mixta,
      rondas_libres: [{ ...(tablas.rondas_libres as Array<Record<string, unknown>>)[0], ronda_libre_jugadores: mixta }],
    }
    const json = await liveAnonimo()
    expect(json.copa?.matches).toHaveLength(1)
    expect(json.copa.matches[0].a.nombre).toBe('Ana Fuentes')
    expect(filtraciones(json)).toEqual([])
    golpesSonLaDiferencia(json.copa)
    expect(JSON.stringify(json)).not.toContain(String(INDICE_ANA))
    expect(JSON.stringify(json)).not.toContain(`"${HCP_INVITADA}"`)
    expect(JSON.stringify(json)).not.toContain('MP1')
  })

  it('payload de /torneo/[slug] (las funciones que llama page.tsx): filas en bruto, sin ranking neto ni GWI', async () => {
    const sb = fake(() => tablas) as never
    const ctx = { desempate: 'ultimos_hoyos' as const, parTotal: 36, totalHoyos: 9, modoJuego: 'neto' as const, formatoJuego: 'match_play' as const, courseHoles: CATALOGO }
    const vista = vistaPublica({ visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto', formatoJuego: 'match_play', publicaNetoCompleto: true })
    const tarjetas = await fetchRondaLibreJugadoresConCourseHcp(sb, ['rl1'], 36, indicesDePerfil)
    const { enRanking, fuera } = await separarTarjetasFueraDelRanking(sb, { tournamentId: 't1', grupos: TORNEO.tournament_groups, tarjetas })
    const withdrawnPlayers = pieDeTarjetas(fuera, ctx, vista)
    const out = boardPublicoRondaLibre(enRanking, ctx, vista)
    const gwi = gwiDelBoardPublico({ gwiInputs: out.gwiInputs, handicapOculto: out.handicapOculto }, { totalHoyos: 9, modoJuego: vista.modo, formatoJuego: vista.formato })
    const payload = { players: out.players, playersByGross: out.playersByGross, playersByNeto: out.playersByNeto, gwi, withdrawnPlayers }
    expect(out.players).toHaveLength(2)
    expect(filtraciones(payload)).toEqual([])
    expect(out.playersByNeto).toEqual([])
    expect(gwi.results).toEqual([])
    for (const p of out.players) expect(p.total).toBe((p.grossTotal ?? 0) - 4 * p.holes)
  })

  it('render de respaldo (EnVivoDesdeLive con la respuesta de /live): la copa se ve, ningún hándicap', async () => {
    respuestaLive = await liveAnonimo()
    render(<EnVivoDesdeLive slug="ryder" />)
    // Solo cuenta el nombre visible (no las copias invisibles que miden si cabe).
    const nombres = await screen.findAllByText(/Fuentes/)
    expect(nombres.some((n) => n.closest('[data-testid="nombre-de-la-fila"]'))).toBe(true)
    const texto = document.body.textContent ?? ''
    expect(texto).not.toMatch(/HCP|[ÍI]ndice/i)
    expect(texto).not.toContain(String(INDICE_ANA))
    expect(filtraciones(respuestaLive)).toEqual([])
  })
})

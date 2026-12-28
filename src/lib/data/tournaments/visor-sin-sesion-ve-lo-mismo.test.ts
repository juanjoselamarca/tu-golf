// Invariante (decisión de Juanjo, 28-dic-2026): el espectador SIN cuenta ve lo mismo que un visor con sesión que no
// participa —neto, posición neta, Stableford neto, ganador del match y HCP— en toda ronda libre. La cuenta es para
// crear y anotar. Lo único que queda fuera es la Timba (`handicapsVisiblesParaElVisor`) y el estado de error en que
// el neto no se pudo armar (`netoPublicoSinLeer`).
//
// Caso que lo gatilló: la ronda 4U605T (match play neto de 9 hoyos, 24-dic): un jugador con cuenta y su índice 8.5
// tipeado en la tarjeta contra una invitada de 20.8. Sin sesión se veía en gross.
import { describe, it, expect, vi } from 'vitest'
import { datosRondaLibrePublicos, vistaPublica } from './vista-publica'
import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { resolverHandicapsDelScorer } from '@/lib/data/ronda-libre-scorer'
import { leerIndicesDelCliente } from '@/lib/data/indices-de-perfil-lectura'
import { buildMatchResult } from '@/lib/ronda/match'
import { modoDeJuego, type FormatoJuego } from '@/golf/core/rules'
import type { RondaLibre } from '@/types/ronda'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))
vi.mock('@/golf/core/course-handicap', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/golf/core/course-handicap')>()
  return {
    ...real,
    resolverCourseData: vi.fn(async () => null),
    resolverHandicapDisplayDeRonda: vi.fn(async (index: number) => Math.round(index)),
  }
})

// ─── Matriz: la respuesta pública es la carga, intacta ─────────────────────────

const FORMATOS: FormatoJuego[] = ['stroke_play', 'stableford', 'match_play', 'scramble', 'foursome', 'best_ball'] as FormatoJuego[]
const MODOS = ['gross', 'neto'] as const
const HOYOS = [9, 18] as const
const CONTEXTOS = ['suelta', 'copa', 'equipos de club'] as const

function carga(formato: FormatoJuego, modo: string, holes: number, contexto: (typeof CONTEXTOS)[number]) {
  const copa = contexto === 'copa'
  const jugadores = copa
    ? [
        { id: 'j1', user_id: 'u1', handicap: 12.7, handicap_de_inscripcion: true },
        { id: 'j2', user_id: 'u2', handicap: 17.8, handicap_de_inscripcion: true },
      ]
    : [
        // Cuenta con su índice tipeado en la tarjeta, cuenta con el índice del perfil, invitado.
        { id: 'j1', user_id: 'u1', handicap: 8.5, handicap_de_inscripcion: false },
        { id: 'j2', user_id: 'u2', handicap: null, handicap_de_inscripcion: false },
        { id: 'j3', user_id: null, handicap: 20.8, handicap_de_inscripcion: false },
      ]
  const deClub = contexto === 'equipos de club'
  return {
    ronda: { modo_juego: modo, formato_juego: formato, holes, ronda_libre_jugadores: jugadores },
    courseHcpMap: Object.fromEntries(jugadores.map((j, i) => [j.id, 4 + i * 3])),
    courseHcpCompletoMap: Object.fromEntries(jugadores.map((j, i) => [j.id, 8 + i * 6])),
    displayHcpMap: Object.fromEntries(jugadores.map((j, i) => [j.id, 9 + i * 6])),
    sinIndice: [] as string[],
    equipos: [
      { handicap_equipo: 10.2, handicap_equipo_juego: 3, handicap_origen: deClub ? ('club' as const) : null },
      { handicap_equipo: 14.6, handicap_equipo_juego: 5, handicap_origen: deClub ? ('club' as const) : null },
    ],
    netoPublicoSinLeer: null,
  }
}

describe('la respuesta pública de una ronda libre = lo que arma un visor con sesión que no participa', () => {
  for (const formato of FORMATOS) for (const modo of MODOS) for (const holes of HOYOS) for (const contexto of CONTEXTOS) {
    it(`${formato} · ${modo} · ${holes} hoyos · ${contexto}`, () => {
      const b = carga(formato, modo, holes, contexto)
      const congelada = structuredClone(b)
      const { vista, ...resto } = datosRondaLibrePublicos(b)
      // Nada se anula: ni el hándicap de la fila, ni lo que puntúa, ni el HCP de la columna, ni el del equipo.
      expect(resto).toEqual(congelada)
      expect(vista).toEqual(vistaPublica({
        visorConSesion: true, caminoRondaLibre: true, modoJuego: modoDeJuego(modo), formatoJuego: formato,
      }))
      expect(vista.sinNeto).toBe(false)
      expect(vista.soloBruto).toBe(false)
      expect(vista.ocultaHandicap).toBe(false)
    })
  }

  it('la Timba sigue sin publicar el hándicap de nadie (su juego llega calculado por /juego)', () => {
    const b = carga('personalizado' as FormatoJuego, 'neto', 18, 'suelta')
    const pub = datosRondaLibrePublicos(b)
    expect(pub.courseHcpMap).toEqual({})
    expect(pub.displayHcpMap).toEqual({})
    expect(pub.ronda.ronda_libre_jugadores.every((j) => j.handicap === null)).toBe(true)
  })

  it('el neto que no se pudo armar (falla permanente) es el único estado en bruto', () => {
    const pub = datosRondaLibrePublicos({ ...carga('match_play', 'neto', 9, 'suelta'), netoPublicoSinLeer: 'hoyos' })
    expect(pub.vista.soloBruto).toBe(true)
    expect(pub.courseHcpMap).toEqual({})
    expect(pub.ronda.ronda_libre_jugadores.every((j) => j.handicap === null)).toBe(true)
  })
})

// ─── La carga real: cliente anónimo + lector de índices inyectado ──────────────

function fakeSupabase(tablas: Record<string, { data: unknown; error?: unknown }>) {
  const consultas: string[] = []
  const builder = (res: { data: unknown; error: unknown }): unknown => {
    const b: unknown = new Proxy({}, {
      get(_t, k) {
        if (k === 'then') return (ok: (r: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(res).then(ok, ko)
        if (k === 'single' || k === 'maybeSingle') return async () => res
        return () => b
      },
    })
    return b
  }
  return {
    consultas,
    from(tabla: string) {
      consultas.push(tabla)
      const t = tablas[tabla]
      return builder({ data: t?.data ?? null, error: t?.error ?? null })
    },
  }
}

// Cancha de 9 hoyos (par 36) con su stroke index.
const CANCHA_9 = [
  { numero: 1, par: 4, stroke_index: 5 }, { numero: 2, par: 4, stroke_index: 1 }, { numero: 3, par: 3, stroke_index: 9 },
  { numero: 4, par: 5, stroke_index: 3 }, { numero: 5, par: 4, stroke_index: 7 }, { numero: 6, par: 3, stroke_index: 8 },
  { numero: 7, par: 4, stroke_index: 2 }, { numero: 8, par: 4, stroke_index: 4 }, { numero: 9, par: 5, stroke_index: 6 },
].map((h) => ({ ...h, recorrido: null }))

// 4U605T tal como está en la base (24-dic): 9 hoyos desde el 1, match play neto, 100 %, 8 hoyos jugados.
const RONDA_4U605T = {
  id: 'r-4u605t', codigo: '4U605T', course_name: 'Cancha', course_id: 'c-4u605t', tees: 'blanco', holes: 9, hoyo_inicio: 1,
  fecha: '2026-12-24', estado: 'en_curso', modo_juego: 'neto', formato_juego: 'match_play', admin_mode: false,
  admin_user_id: null, creador_id: 'u-cuenta', recorridos: null, hcp_pct: 100,
  ronda_libre_jugadores: [
    { id: 'j-cuenta', nombre: 'Jugador con cuenta', user_id: 'u-cuenta', handicap: 8.5, handicap_de_inscripcion: false, tees: 'blanco',
      scores: { 1: 5, 2: 5, 3: 4, 4: 9, 5: 4, 6: 3, 7: 4, 8: 4 } },
    { id: 'j-invitada', nombre: 'Invitada', user_id: null, handicap: 20.8, handicap_de_inscripcion: false, tees: 'rojo',
      scores: { 1: 7, 2: 5, 3: 5, 4: 6, 5: 5, 6: 3, 7: 5, 8: 5 } },
  ],
}

const tablas = (ronda: unknown) => ({ rondas_libres: { data: ronda }, course_holes: { data: CANCHA_9 }, tournament_groups: { data: [] } })

describe('4U605T: el match play neto se ve en neto sin sesión', () => {
  it('lo que viaja sin sesión arma el mismo match que el scorer con sesión, y ese match es el neto', async () => {
    const lector = leerIndicesDelCliente(fakeSupabase({ profiles: { data: [] } }) as never)
    const res = await cargarRondaLibreEnVivo(fakeSupabase(tablas(RONDA_4U605T)) as never, '4U605T', lector, { respuestaPublica: true })
    if (res.status !== 'ok') throw new Error(res.status)
    const pub = datosRondaLibrePublicos(res)

    expect(pub.vista.soloBruto).toBe(false)
    expect(pub.vista.sinNeto).toBe(false)
    expect(pub.sinIndice).toEqual([])
    // El jugador con cuenta juega con el índice que tipeó: nunca 0, nunca oculto.
    expect(pub.courseHcpMap['j-cuenta']).toBeGreaterThan(0)
    expect(pub.courseHcpMap['j-invitada']).toBeGreaterThan(pub.courseHcpMap['j-cuenta'])
    expect(pub.ronda.ronda_libre_jugadores.map((j) => j.handicap)).toEqual([8.5, 20.8])

    // El motor del scorer con sesión (la misma ronda, el mismo par de la cancha).
    const scorer = await resolverHandicapsDelScorer(fakeSupabase(tablas(RONDA_4U605T)) as never, RONDA_4U605T as never, 36, lector)
    expect(pub.courseHcpMap).toEqual(scorer.hcpMap)

    const ronda = pub.ronda as unknown as RondaLibre
    const neto = buildMatchResult(ronda, pub.parMap, pub.siMap, pub.courseHcpMap)
    const conSesion = buildMatchResult(ronda, pub.parMap, pub.siMap, scorer.hcpMap)
    const gross = buildMatchResult({ ...ronda, modo_juego: 'gross' }, pub.parMap, pub.siMap, {})
    expect(neto).toEqual(conSesion)
    // Discrimina: en gross el jugador con cuenta gana 3&2 en el 7; con los golpes de la invitada el match es otro.
    expect(gross?.state).toBe(3)
    expect(gross?.isFinished).toBe(true)
    expect(neto?.state).not.toBe(gross?.state)
  })

  it('cuenta sin índice en la tarjeta: juega con el índice del lector inyectado (nunca 0) y el anónimo no lee perfiles', async () => {
    const ronda = {
      ...RONDA_4U605T,
      ronda_libre_jugadores: [{ ...RONDA_4U605T.ronda_libre_jugadores[0], handicap: null }, RONDA_4U605T.ronda_libre_jugadores[1]],
    }
    const anon = fakeSupabase(tablas(ronda))
    const perfiles = fakeSupabase({ profiles: { data: [{ id: 'u-cuenta', indice: 8.5 }] } })
    const res = await cargarRondaLibreEnVivo(anon as never, '4U605T', leerIndicesDelCliente(perfiles as never), { respuestaPublica: true })
    if (res.status !== 'ok') throw new Error(res.status)
    const pub = datosRondaLibrePublicos(res)
    expect(anon.consultas).not.toContain('profiles')
    expect(perfiles.consultas).toEqual(['profiles'])
    expect(pub.sinIndice).toEqual([])
    expect(pub.courseHcpMap['j-cuenta']).toBeGreaterThan(0)
    // Solo derivados: el índice crudo del perfil no viaja.
    expect(JSON.stringify(pub)).not.toContain('"indice"')
    expect(pub.ronda.ronda_libre_jugadores[0].handicap).toBeNull()

    // La lectura de perfiles que falla deja la carga en error (503 no-store), nunca un índice 0.
    const caido = fakeSupabase({ profiles: { data: null, error: { code: '57014', message: 'statement timeout' } } })
    const r2 = await cargarRondaLibreEnVivo(fakeSupabase(tablas(ronda)) as never, '4U605T', leerIndicesDelCliente(caido as never), { respuestaPublica: true })
    expect(r2.status).toBe('error')
  })
})

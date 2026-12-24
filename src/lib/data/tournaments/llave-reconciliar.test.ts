// reconciliarLaLlave: avanza con el ganador de la tarjeta cerrada, crea grupo y tarjeta del cruce completo, y deja al
// comité el AS, la tarjeta sin terminar y el WD. Todo desde la base, idempotente. Plan de llaves §5 («Avanzar»).

import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { MatchResult } from '@/golf/formats/match-play'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

const P = { uno: 'p1', dos: 'p2', tres: 'p3', cuatro: 'p4' }
type Cruce = { id: string; ronda: number; posicion: number; a: string | null; b: string | null; siembraA: number | null; siembraB: number | null; ganador: string | null; decision: string | null; groupId: string | null }
let lecturasDeCruces: Cruce[][] = []
vi.mock('./llave', () => ({
  leerCrucesDeLaLlave: vi.fn(async () => lecturasDeCruces.length > 1 ? lecturasDeCruces.shift() : lecturasDeCruces[0]),
  MENSAJE_TORNEO_SIN_LLAVE: 'Este torneo no se juega con llave.',
}))
let torneo: Record<string, unknown> | null
vi.mock('./leer-para-iniciar', () => ({ leerTorneoParaMaterializar: vi.fn(async () => torneo) }))
const mockContexto = vi.fn()
const mockMaterializar = vi.fn()
vi.mock('./materializar-grupo', () => ({
  leerContextoDeMaterializar: (...a: unknown[]) => mockContexto(...a),
  materializarGrupoDelTorneo: (...a: unknown[]) => mockMaterializar(...a),
}))
let gruposDelTorneo: Array<{ id: string; name: string; ronda_libre_id: string | null; players: Array<{ id: string; player_id: string; jugador_ronda_id?: string | null }> }> = []
vi.mock('./startTournament', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./startTournament')>()),
  START_PLAYER_SELECT: '*',
  fetchStartGroups: vi.fn(async () => ({ groups: gruposDelTorneo, error: null })),
}))
const mockFijarSi = vi.fn()
const mockSiAlDia = vi.fn()
vi.mock('./tabla-si-del-match', () => ({
  fijarTablasDeSiDeLosMatches: (...a: unknown[]) => mockFijarSi(...a),
  tablaDeSiDelMatchAlDia: (...a: unknown[]) => mockSiAlDia(...a),
}))
/** La tarjeta de cada código: filas en el orden de la tarjeta, estado y el MatchResult que da el motor. */
let tarjetas: Record<string, { filas: string[]; estado: string; match: Partial<MatchResult> | null }> = {}
vi.mock('@/lib/data/ronda-libre', () => ({
  cargarRondaLibreEnVivo: vi.fn(async (_s: unknown, codigo: string) => ({
    status: 'ok',
    ronda: { estado: tarjetas[codigo].estado, ronda_libre_jugadores: tarjetas[codigo].filas.map((id) => ({ id })), codigo },
    parMap: {}, siMap: {}, courseHcpMap: {},
  })),
}))
vi.mock('@/lib/ronda/match', () => ({ buildMatchResult: (ronda: { codigo: string }) => tarjetas[ronda.codigo].match }))

import { avanzarLlaveTrasCerrarTarjeta, avanzarLlaveTrasCerrarTarjetas, reconciliarLaLlave } from './llave-reconciliar'
import { jugadoresEnOrdenDeLaTarjeta } from './match-en-vivo'
import { decidirCruce } from './llave-decidir'
import type { SupabaseClient } from '@supabase/supabase-js'

// ─── svc falso ───────────────────────────────────────────────────────────────────────────────────────────────
let tablas: Record<string, unknown[]> = {}
const rpc = vi.fn()
const from = vi.fn((tabla: string) => {
  const q: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'in', 'limit']) q[m] = () => q
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tablas[tabla] ?? [], error: null }).then(ok)
  return q
})
const svc = { rpc, from } as unknown as SupabaseClient

const ganado = (winner: 'a' | 'b', display = '3&2'): Partial<MatchResult> => ({ isFinished: true, winner, holesPlayed: 16, state: winner === 'a' ? 3 : -3, display })
const cruce = (c: Partial<Cruce> & Pick<Cruce, 'id' | 'ronda' | 'posicion'>): Cruce => ({
  a: null, b: null, ganador: null, decision: null, groupId: null, ...c,
  siembraA: c.a ? (c.siembraA ?? 1) : null, siembraB: c.b ? (c.siembraB ?? 2) : null,
})

/** Cuadro de 4: semifinal 0 (1 vs 4) con su tarjeta T0; semifinal 1 (2 vs 3) con T1; final vacía. */
function cuadroDeCuatro(): Cruce[] {
  return [
    cruce({ id: 'm0', ronda: 1, posicion: 0, a: P.uno, b: P.cuatro, siembraA: 1, siembraB: 4, groupId: 'g0' }),
    cruce({ id: 'm1', ronda: 1, posicion: 1, a: P.dos, b: P.tres, siembraA: 2, siembraB: 3, groupId: 'g1' }),
    cruce({ id: 'm2', ronda: 2, posicion: 0 }),
  ]
}

beforeEach(() => {
  torneo = { id: 't1', status: 'in_progress', bracket_mode: 'single_elimination', formato_juego: 'match_play', format: 'match_play', organizer_id: 'org' }
  lecturasDeCruces = [cuadroDeCuatro()]
  gruposDelTorneo = []
  // La tarjeta de la semifinal 0 tiene las filas al revés del cruce: primero el 4, después el 1.
  tablas = {
    tournament_groups: [
      { id: 'g0', ronda_libre_id: 'r0', tournament_group_players: [{ player_id: P.uno, jugador_ronda_id: 'f1' }, { player_id: P.cuatro, jugador_ronda_id: 'f4' }] },
      { id: 'g1', ronda_libre_id: 'r1', tournament_group_players: [{ player_id: P.dos, jugador_ronda_id: 'f2' }, { player_id: P.tres, jugador_ronda_id: 'f3' }] },
    ],
    rondas_libres: [{ id: 'r0', codigo: 'T0', estado: 'en_curso' }, { id: 'r1', codigo: 'T1', estado: 'en_curso' }],
    players: Object.values(P).map((id) => ({ id, status: 'approved' })),
  }
  tarjetas = {
    T0: { filas: ['f4', 'f1'], estado: 'en_curso', match: null },
    T1: { filas: ['f2', 'f3'], estado: 'en_curso', match: null },
  }
  rpc.mockReset().mockResolvedValue({ data: { cambio: true }, error: null })
  from.mockClear()
  mockContexto.mockReset().mockResolvedValue({ ronda1: {}, hcpEquipos: null, teesDelTorneo: { tees: 1 } })
  mockMaterializar.mockReset().mockResolvedValue({ ok: true, groupId: 'gF', rondaId: 'rF', jugadorRondaIds: ['x', 'y'] })
  mockFijarSi.mockReset().mockResolvedValue(true)
  mockSiAlDia.mockReset().mockResolvedValue(true)
})

const cerrar = (codigo: string, match: Partial<MatchResult> | null) => {
  tarjetas[codigo] = { ...tarjetas[codigo], estado: 'finalizada', match }
  tablas.rondas_libres = (tablas.rondas_libres as Array<{ codigo: string; estado: string }>).map((r) => (r.codigo === codigo ? { ...r, estado: 'finalizada' } : r))
}
const llamadas = (nombre: string) => rpc.mock.calls.filter(([n]) => n === nombre).map(([, args]) => args)

describe('jugadoresEnOrdenDeLaTarjeta', () => {
  /** El match del grupo (`leerMatchDelGrupo`) con sus filas en el orden de la tarjeta. */
  const match = (...filas: Array<[string, string | null]>) => ({
    esMatch: filas.length === 2,
    a: filas[0] ? { filaId: filas[0][0], playerId: filas[0][1], nombre: '' } : null,
    b: filas[1] ? { filaId: filas[1][0], playerId: filas[1][1], nombre: '' } : null,
  })
  it('sigue el orden de la tarjeta, no el del cruce (la fila 1 es el lado B del cruce)', () => {
    expect(jugadoresEnOrdenDeLaTarjeta(match(['f4', P.cuatro], ['f1', P.uno]), { a: P.uno, b: P.cuatro })).toEqual({ a: P.cuatro, b: P.uno })
  })
  it('lanza si la tarjeta no es de los dos jugadores del cruce o no es un par enlazado', () => {
    expect(() => jugadoresEnOrdenDeLaTarjeta(match(['f4', P.cuatro], ['f1', P.uno]), { a: P.uno, b: P.dos })).toThrow()
    expect(() => jugadoresEnOrdenDeLaTarjeta(match(['f4', P.cuatro]), { a: P.uno, b: P.cuatro })).toThrow()
    expect(() => jugadoresEnOrdenDeLaTarjeta(match(['f4', P.cuatro], ['zz', null]), { a: P.uno, b: P.cuatro })).toThrow()
    // Tres filas: no es un match aunque las dos primeras calcen.
    expect(() => jugadoresEnOrdenDeLaTarjeta({ ...match(['f4', P.cuatro], ['f1', P.uno]), esMatch: false }, { a: P.uno, b: P.cuatro })).toThrow()
  })
})

describe('reconciliarLaLlave', () => {
  it('sin llave → 409 y no toca nada; sin empezar → no hace nada', async () => {
    torneo = { ...torneo, bracket_mode: null }
    expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: false, status: 409 })
    torneo = { ...torneo, bracket_mode: 'single_elimination', status: 'open' }
    expect(await reconciliarLaLlave(svc, 't1')).toEqual({ ok: true, avanzados: 0, gruposCreados: 0, tarjetasCreadas: 0, paraElComite: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('tarjeta cerrada con ganador → avanzar_llave con el jugador correcto aunque la tarjeta tenga el orden inverso', async () => {
    // Gana la segunda fila de T0 (el 1, lado A del cruce) 3&2.
    cerrar('T0', ganado('b'))
    const res = await reconciliarLaLlave(svc, 't1')
    expect(llamadas('avanzar_llave')).toEqual([{ p_match_id: 'm0', p_ganador: P.uno, p_decision: 'jugado', p_resultado: '3&2', p_por: null }])
    expect(res).toMatchObject({ ok: true, avanzados: 1 })
  })

  it('tarjeta abierta (aunque el match ya terminó) → no avanza', async () => {
    tarjetas.T0.match = ganado('a')
    await reconciliarLaLlave(svc, 't1')
    expect(llamadas('avanzar_llave')).toEqual([])
  })

  it('AS al 18 o cerrada sin terminar → no avanza: queda para el comité (D1)', async () => {
    cerrar('T0', { isFinished: true, winner: null, holesPlayed: 18, state: 0, display: 'AS' })
    cerrar('T1', { isFinished: false, winner: null, holesPlayed: 16, state: 1, display: '1 UP' })
    const res = await reconciliarLaLlave(svc, 't1')
    expect(llamadas('avanzar_llave')).toEqual([])
    expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 2 })
  })

  it('un deadlock (40P01) se reintenta', async () => {
    cerrar('T0', ganado('a'))
    rpc.mockResolvedValueOnce({ data: null, error: { code: '40P01', message: 'deadlock' } })
    const res = await reconciliarLaLlave(svc, 't1')
    expect(llamadas('avanzar_llave')).toHaveLength(2)
    expect(res).toMatchObject({ ok: true, avanzados: 1 })
  })

  it('avanzar falla (otro ganador) → 500 para reintentar', async () => {
    cerrar('T0', ganado('a'))
    rpc.mockResolvedValue({ data: null, error: { code: 'P0003', message: 'otro ganador' } })
    expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: false, status: 500 })
  })

  describe('la final se completa', () => {
    beforeEach(() => {
      const [s0, s1, final] = cuadroDeCuatro()
      lecturasDeCruces = [[
        { ...s0, ganador: P.uno, decision: 'jugado' },
        { ...s1, ganador: P.dos, decision: 'jugado' },
        { ...final, a: P.uno, siembraA: 1, b: P.dos, siembraB: 2 },
      ]]
      rpc.mockImplementation(async (nombre: string) =>
        nombre === 'crear_grupo_del_cruce' ? { data: { group_id: 'gF', creado: true }, error: null } : { data: null, error: null })
      gruposDelTorneo = [{ id: 'gF', name: 'Final', ronda_libre_id: null, players: [{ id: 'a', player_id: P.uno }, { id: 'b', player_id: P.dos }] }]
    })

    it('crea su grupo («Final», después de los de ronda 1), su tarjeta con la fecha de hoy y su tabla de SI', async () => {
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('crear_grupo_del_cruce')).toEqual([{ p_match_id: 'm2', p_nombre: 'Final', p_sort_order: 2 }])
      expect(mockContexto).toHaveBeenCalledWith(svc, torneo, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/))
      expect(mockMaterializar).toHaveBeenCalledTimes(1)
      expect(mockMaterializar.mock.calls[0][1]).toMatchObject({ grupo: { id: 'gF' } })
      expect(mockFijarSi).toHaveBeenCalledWith(svc, ['rF'], { tees: 1 })
      expect(res).toEqual({ ok: true, avanzados: 0, gruposCreados: 1, tarjetasCreadas: 1, paraElComite: 0 })
    })

    it('si el grupo ya tiene tarjeta no arma otra (idempotente)', async () => {
      gruposDelTorneo[0] = { ...gruposDelTorneo[0], ronda_libre_id: 'rF', players: gruposDelTorneo[0].players.map((p) => ({ ...p, jugador_ronda_id: `f-${p.player_id}` })) }
      rpc.mockImplementation(async () => ({ data: { group_id: 'gF', creado: false }, error: null }))
      expect(await reconciliarLaLlave(svc, 't1')).toEqual({ ok: true, avanzados: 0, gruposCreados: 0, tarjetasCreadas: 0, paraElComite: 0 })
      expect(mockMaterializar).not.toHaveBeenCalled()
    })

    it('otra reconciliación ganó la tarjeta (conflicto) → no es error', async () => {
      mockMaterializar.mockResolvedValue({ ok: false, conflicto: true, error: 'otro' })
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: true, tarjetasCreadas: 0 })
    })

    it('la tabla de SI falla → suelta la tarjeta por la RPC (respeta el juego) y responde 500', async () => {
      mockFijarSi.mockResolvedValue(false)
      rpc.mockImplementation(async (nombre: string) => (nombre === 'soltar_tarjeta_del_cruce'
        ? { data: { deshecho: true, motivo: null }, error: null }
        : nombre === 'crear_grupo_del_cruce' ? { data: { group_id: 'gF', creado: true }, error: null } : { data: null, error: null }))
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: false, status: 500, error: expect.any(String) })
      expect(llamadas('soltar_tarjeta_del_cruce')).toEqual([{ p_group_id: 'gF', p_ronda_id: 'rF', p_solo_incompleta: false }])
    })

    it('la tabla de SI falla y ya anotaron en la tarjeta → no se suelta: el comité', async () => {
      mockFijarSi.mockResolvedValue(false)
      rpc.mockImplementation(async (nombre: string) => (nombre === 'soltar_tarjeta_del_cruce'
        ? { data: { deshecho: false, motivo: 'con-golpes' }, error: null }
        : nombre === 'crear_grupo_del_cruce' ? { data: { group_id: 'gF', creado: true }, error: null } : { data: null, error: null }))
      const res = await reconciliarLaLlave(svc, 't1')
      expect(res).toMatchObject({ ok: false, status: 500 })
      const { captureError } = await import('@/lib/error-tracking')
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.reconciliar.tabla-si-no-soltable', level: 'warning' }))
    })

    it('un jugador retirado (WD) → el retiro adjudica: adjudicar_por_retiro, sin grupo ni tarjeta', async () => {
      tablas.players = [{ id: P.uno, status: 'approved' }, { id: P.dos, status: 'withdrawn' }]
      const [primera] = lecturasDeCruces
      lecturasDeCruces = [primera, primera.map((c) => (c.id === 'm2' ? { ...c, ganador: P.uno, decision: 'walkover' } : c))]
      rpc.mockImplementation(async (nombre: string) => (nombre === 'adjudicar_por_retiro'
        ? { data: { adjudicado: true, decision: 'walkover', motivo: null }, error: null }
        : { data: null, error: null }))
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('adjudicar_por_retiro')).toEqual([{ p_match_id: 'm2', p_retirado: P.dos }])
      expect(llamadas('crear_grupo_del_cruce')).toEqual([])
      expect(mockMaterializar).not.toHaveBeenCalled()
      expect(res).toEqual({ ok: true, avanzados: 1, gruposCreados: 0, tarjetasCreadas: 0, paraElComite: 0 })
    })

    it('los dos retirados → nada se adjudica solo: el comité (dos adjudicaciones)', async () => {
      tablas.players = [{ id: P.uno, status: 'withdrawn' }, { id: P.dos, status: 'disqualified' }]
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('adjudicar_por_retiro')).toEqual([])
      expect(mockMaterializar).not.toHaveBeenCalled()
      expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 1 })
    })

    it('adjudicar_por_retiro falla → 500 para reintentar', async () => {
      tablas.players = [{ id: P.uno, status: 'approved' }, { id: P.dos, status: 'withdrawn' }]
      rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'falla' } })
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: false, status: 500 })
    })
  })

  describe('auditar: la tarjeta de un cruce ya avanzado se volvió a cerrar', () => {
    beforeEach(() => {
      const [s0, s1, final] = cuadroDeCuatro()
      lecturasDeCruces = [[{ ...s0, ganador: P.uno, decision: 'jugado' }, s1, { ...final, a: P.uno, siembraA: 1 }]]
    })

    it('el motor da el mismo ganador → no toca nada', async () => {
      cerrar('T0', ganado('b'))
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(rpc).not.toHaveBeenCalled()
      expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 0 })
    })

    it('la corrección da otro ganador → deshace la decisión y avanza al nuevo', async () => {
      cerrar('T0', ganado('a', '1 UP'))
      rpc.mockImplementation(async (nombre: string) => (nombre === 'deshacer_decision_del_cruce'
        ? { data: { cambio: true, grupo_descartado: null, motivo: null }, error: null }
        : { data: { cambio: true }, error: null }))
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(rpc.mock.calls.map(([n]) => n)).toEqual(['deshacer_decision_del_cruce', 'avanzar_llave'])
      expect(llamadas('avanzar_llave')).toEqual([expect.objectContaining({ p_match_id: 'm0', p_ganador: P.cuatro, p_resultado: '1 UP' })])
      expect(res).toMatchObject({ ok: true, avanzados: 1 })
    })

    it('la corrección deja el match empatado → deshace y queda para el comité', async () => {
      cerrar('T0', { isFinished: true, winner: null, holesPlayed: 18, state: 0, display: 'AS' })
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(llamadas('deshacer_decision_del_cruce')).toEqual([{ p_match_id: 'm0' }])
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: true, paraElComite: 1 })
    })

    it('el cruce siguiente ya se jugó (P0003) → no reescribe la llave: aviso al comité', async () => {
      cerrar('T0', ganado('a'))
      rpc.mockImplementation(async (nombre: string) => (nombre === 'deshacer_decision_del_cruce'
        ? { data: null, error: { code: 'P0003', message: 'jugado' } }
        : { data: { cambio: true }, error: null }))
      const { captureError } = await import('@/lib/error-tracking')
      vi.mocked(captureError).mockClear()
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: true, paraElComite: 1 })
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.reconciliar.ganador-contradice-tarjeta', level: 'warning' }))
    })

    it('la corrección deja la tarjeta cerrada sin terminar → deshace y suma para el comité', async () => {
      cerrar('T0', { isFinished: false, winner: null, holesPlayed: 15, state: 1, display: '1 UP' })
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(llamadas('deshacer_decision_del_cruce')).toEqual([{ p_match_id: 'm0' }])
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: true, paraElComite: 1 })
    })

    it('sin pedir auditoría de ESA tarjeta (la pasada del panel, otra tarjeta) un cruce con ganador no se relee', async () => {
      cerrar('T0', ganado('a'))
      await reconciliarLaLlave(svc, 't1')
      await reconciliarLaLlave(svc, 't1', { auditar: new Set(['rOtra']) })
      expect(rpc).not.toHaveBeenCalled()
    })
  })

  describe('auditar un desempate (D1): la tarjeta del AS se volvió a cerrar', () => {
    const AS = { isFinished: true, winner: null, holesPlayed: 18, state: 0, display: 'AS' } as Partial<MatchResult>
    beforeEach(() => {
      const [s0, s1, final] = cuadroDeCuatro()
      lecturasDeCruces = [[{ ...s0, ganador: P.uno, decision: 'desempate' }, s1, { ...final, a: P.uno, siembraA: 1 }]]
    })

    it('el motor sigue dando AS → el desempate vale, no toca nada', async () => {
      cerrar('T0', AS)
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(rpc).not.toHaveBeenCalled()
      expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 0 })
    })

    it('la corrección da un ganador (aunque sea el mismo del desempate) → deshace y avanza como jugado', async () => {
      cerrar('T0', ganado('b', '1 UP'))
      rpc.mockImplementation(async (nombre: string) => (nombre === 'deshacer_decision_del_cruce'
        ? { data: { cambio: true, grupo_descartado: null, motivo: null }, error: null }
        : { data: { cambio: true }, error: null }))
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(rpc.mock.calls.map(([n]) => n)).toEqual(['deshacer_decision_del_cruce', 'avanzar_llave'])
      expect(llamadas('avanzar_llave')).toEqual([expect.objectContaining({ p_match_id: 'm0', p_ganador: P.uno, p_decision: 'jugado', p_resultado: '1 UP' })])
      expect(res).toMatchObject({ ok: true, avanzados: 1 })
    })

    it('la corrección da un ganador y el siguiente ya se jugó (P0003) → aviso al comité, nada cambia', async () => {
      cerrar('T0', ganado('a'))
      rpc.mockImplementation(async (nombre: string) => (nombre === 'deshacer_decision_del_cruce'
        ? { data: null, error: { code: 'P0003', message: 'jugado' } }
        : { data: { cambio: true }, error: null }))
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: true, paraElComite: 1 })
    })
  })

  describe('auditar un comite: la tarjeta del match sin terminar se volvió a cerrar', () => {
    // En la tarjeta, 'b' es P.uno (el ganador que eligió el comité) y 'a' es P.cuatro.
    beforeEach(() => {
      const [s0, s1, final] = cuadroDeCuatro()
      lecturasDeCruces = [[{ ...s0, ganador: P.uno, decision: 'comite' }, s1, { ...final, a: P.uno, siembraA: 1 }]]
    })

    it('ahora da a otro ganador → aviso al comité, sin deshacer ni avanzar', async () => {
      const { captureError } = await import('@/lib/error-tracking')
      vi.mocked(captureError).mockClear()
      cerrar('T0', ganado('a'))
      const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
      expect(rpc).not.toHaveBeenCalled()
      expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 1 })
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.reconciliar.comite-contra-la-tarjeta', level: 'warning' }))
    })

    it('da al mismo ganador, AS o sigue sin terminar → no toca nada ni avisa', async () => {
      const AS = { isFinished: true, winner: null, holesPlayed: 18, state: 0, display: 'AS' } as Partial<MatchResult>
      const sinTerminar = { isFinished: false, winner: null, holesPlayed: 16, state: 1, display: '1 UP' } as Partial<MatchResult>
      for (const match of [ganado('b'), AS, sinTerminar]) {
        cerrar('T0', match)
        const res = await reconciliarLaLlave(svc, 't1', { auditar: new Set(['r0']) })
        expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 0 })
      }
      expect(rpc).not.toHaveBeenCalled()
    })

    it('sin auditar esa tarjeta (otra reconciliación) → ni la lee', async () => {
      cerrar('T0', ganado('a'))
      const res = await reconciliarLaLlave(svc, 't1')
      expect(res).toMatchObject({ ok: true, paraElComite: 0 })
      expect(rpc).not.toHaveBeenCalled()
    })
  })

  describe('tarjeta cerrada sin la fila de uno de los dos (armado cortado y después jugado)', () => {
    const sinEnlace = () => {
      tablas.tournament_groups = [
        { id: 'g0', ronda_libre_id: 'r0', tournament_group_players: [{ player_id: P.uno, jugador_ronda_id: 'f1' }, { player_id: P.cuatro, jugador_ronda_id: null }] },
        (tablas.tournament_groups as unknown[])[1],
      ]
      cerrar('T0', ganado('a'))
    }
    const completarResponde = (respuesta: { data: unknown; error: unknown }, alCompletar?: () => void) =>
      rpc.mockImplementation(async (nombre: string) => {
        if (nombre !== 'completar_enlace_del_cruce') return { data: { cambio: true }, error: null }
        alCompletar?.()
        return respuesta
      })

    it('se completa el enlace (nunca se borra) y avanza con el ganador de la tarjeta releída', async () => {
      sinEnlace()
      completarResponde({ data: { completado: true, motivo: null }, error: null }, () => {
        tablas.tournament_groups = [
          { id: 'g0', ronda_libre_id: 'r0', tournament_group_players: [{ player_id: P.uno, jugador_ronda_id: 'f1' }, { player_id: P.cuatro, jugador_ronda_id: 'f4' }] },
          (tablas.tournament_groups as unknown[])[1],
        ]
      })
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('completar_enlace_del_cruce')).toEqual([{ p_group_id: 'g0', p_ronda_id: 'r0' }])
      expect(llamadas('soltar_tarjeta_del_cruce')).toEqual([])
      expect(llamadas('deshacer_tarjeta_del_cruce')).toEqual([])
      // La fila 1 de la tarjeta es f4 (el 4): gana el 4, no el 1.
      expect(llamadas('avanzar_llave')).toEqual([expect.objectContaining({ p_match_id: 'm0', p_ganador: P.cuatro, p_decision: 'jugado' })])
      expect(res).toMatchObject({ ok: true, avanzados: 1, paraElComite: 0 })
    })

    it('ambiguo (o la fila suelta es de otro) → el comité, sin avanzar ni lanzar', async () => {
      const { captureError } = await import('@/lib/error-tracking')
      vi.mocked(captureError).mockClear()
      sinEnlace()
      completarResponde({ data: { completado: false, motivo: 'ambiguo' }, error: null })
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: true, paraElComite: 1 })
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.reconciliar.tarjeta-cerrada-incompleta', level: 'warning' }))
    })

    it('resuelto (otra pasada la cambió) → nada, ni comité', async () => {
      sinEnlace()
      completarResponde({ data: { completado: false, motivo: 'resuelto' }, error: null })
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: true, paraElComite: 0 })
    })

    it('la RPC falla → 500 para reintentar', async () => {
      sinEnlace()
      completarResponde({ data: null, error: { code: 'XX000', message: 'boom' } })
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('avanzar_llave')).toEqual([])
      expect(res).toMatchObject({ ok: false, status: 500 })
    })
  })

  it('tarjeta jugada sin la tabla de SI del match → no avanza: el comité', async () => {
    cerrar('T0', ganado('a'))
    mockSiAlDia.mockResolvedValue(false)
    const res = await reconciliarLaLlave(svc, 't1')
    expect(mockSiAlDia).toHaveBeenCalledWith(svc, 'r0')
    expect(llamadas('avanzar_llave')).toEqual([])
    expect(res).toMatchObject({ ok: true, avanzados: 0, paraElComite: 1 })
  })

  it('punta a punta: lo que la reconciliación dejó al comité (sin tabla de SI) se confirma con el ganador de la tarjeta', async () => {
    // La tarjeta T0 tiene las filas al revés del cruce: su lado «a» es P.cuatro.
    cerrar('T0', ganado('a', '2&1'))
    mockSiAlDia.mockResolvedValue(false)
    expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ avanzados: 0, paraElComite: 1 })
    rpc.mockImplementation(async (nombre: string) => (nombre === 'huella_de_la_tarjeta' ? { data: 'h0', error: null } : { data: { cambio: true }, error: null }))
    const res = await decidirCruce(svc, torneo as never, { accion: 'confirmar', cruceId: 'm0', ganador: P.cuatro }, 'org')
    expect(res).toEqual({ ok: true, cambio: true, llaveAlDia: true })
    expect(llamadas('adjudicar_con_la_tarjeta')).toEqual([{
      p_match_id: 'm0', p_ganador: P.cuatro, p_decision: 'jugado', p_resultado: '2&1', p_ronda_id: 'r0', p_huella: 'h0', p_por: 'org',
    }])
    // El otro lado no: la tarjeta da a P.cuatro.
    rpc.mockClear()
    expect(await decidirCruce(svc, torneo as never, { accion: 'confirmar', cruceId: 'm0', ganador: P.uno }, 'org')).toMatchObject({ ok: false, status: 409 })
    expect(llamadas('adjudicar_con_la_tarjeta')).toEqual([])
  })
})

describe('reconciliarLaLlave: más casos', () => {
  const semifinalesConLaFinalVacia = (): Cruce[] => {
    const [s0, s1, final] = cuadroDeCuatro()
    return [{ ...s0, ganador: P.uno, decision: 'jugado' }, s1, final]
  }
  const finalCompleta = (): Cruce[] => {
    const [s0, s1, final] = cuadroDeCuatro()
    return [{ ...s0, ganador: P.uno, decision: 'jugado' }, { ...s1, ganador: P.dos, decision: 'jugado' }, { ...final, a: P.uno, siembraA: 1, b: P.dos, siembraB: 2 }]
  }
  const grupoDeLaFinal = () => ({ id: 'gF', name: 'Final', ronda_libre_id: null as string | null, players: [{ id: 'a', player_id: P.uno }, { id: 'b', player_id: P.dos }] as Array<{ id: string; player_id: string; jugador_ronda_id?: string | null }> })
  const rpcDeLaFinal = () => rpc.mockImplementation(async (nombre: string) =>
    nombre === 'crear_grupo_del_cruce' ? { data: { group_id: 'gF', creado: true }, error: null } : { data: null, error: null })

  it('flujo en una pasada: cierra la semifinal, avanza, relee y arma grupo y tarjeta de la final', async () => {
    lecturasDeCruces = [semifinalesConLaFinalVacia(), finalCompleta()]
    cerrar('T1', ganado('a', '2&1'))
    rpcDeLaFinal()
    gruposDelTorneo = [grupoDeLaFinal()]
    const res = await reconciliarLaLlave(svc, 't1')
    expect(llamadas('avanzar_llave')).toEqual([expect.objectContaining({ p_match_id: 'm1', p_ganador: P.dos, p_resultado: '2&1' })])
    expect(llamadas('crear_grupo_del_cruce')).toEqual([{ p_match_id: 'm2', p_nombre: 'Final', p_sort_order: 2 }])
    expect(mockMaterializar).toHaveBeenCalledTimes(1)
    expect(res).toEqual({ ok: true, avanzados: 1, gruposCreados: 1, tarjetasCreadas: 1, paraElComite: 0 })
  })

  it('la tarjeta nace con la fecha de HOY en Chile (no la UTC)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 23:30 del 19-dic en Santiago (UTC−3) = 02:30 UTC del 20-dic.
    vi.setSystemTime(new Date('2026-12-20T02:30:00Z'))
    try {
      lecturasDeCruces = [finalCompleta()]
      rpcDeLaFinal()
      gruposDelTorneo = [grupoDeLaFinal()]
      await reconciliarLaLlave(svc, 't1')
      expect(mockContexto).toHaveBeenCalledWith(svc, torneo, '2026-12-19')
    } finally {
      vi.useRealTimers()
    }
  })

  it('un grupo del cruce con más o menos de 2 jugadores no se arma: comité', async () => {
    lecturasDeCruces = [finalCompleta()]
    rpcDeLaFinal()
    gruposDelTorneo = [{ ...grupoDeLaFinal(), players: [{ id: 'a', player_id: P.uno }] }]
    expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: true, paraElComite: 1, tarjetasCreadas: 0 })
    expect(mockMaterializar).not.toHaveBeenCalled()
  })

  it('crear_grupo_del_cruce falla → no arma tarjeta y responde 500 para reintentar', async () => {
    lecturasDeCruces = [finalCompleta()]
    rpc.mockResolvedValue({ data: null, error: { code: 'P0003', message: 'no' } })
    gruposDelTorneo = [grupoDeLaFinal()]
    expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: false, status: 500 })
    expect(mockMaterializar).not.toHaveBeenCalled()
  })

  describe('torneo cerrado (el cierre finalizó las tarjetas)', () => {
    beforeEach(() => { torneo = { ...torneo, status: 'closed' } })

    it('avanza el match terminado pero no arma grupos ni tarjetas', async () => {
      lecturasDeCruces = [semifinalesConLaFinalVacia(), finalCompleta()]
      cerrar('T1', ganado('b'))
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('avanzar_llave')).toEqual([expect.objectContaining({ p_match_id: 'm1', p_ganador: P.tres })])
      expect(llamadas('crear_grupo_del_cruce')).toEqual([])
      expect(mockMaterializar).not.toHaveBeenCalled()
      expect(res).toEqual({ ok: true, avanzados: 1, gruposCreados: 0, tarjetasCreadas: 0, paraElComite: 0 })
    })

    it('el match que el cierre dejó sin terminar queda para el comité', async () => {
      cerrar('T0', { isFinished: false, winner: null, holesPlayed: 12, state: 2, display: '2 UP' })
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: true, avanzados: 0, paraElComite: 1 })
    })
  })

  describe('grupo con la tarjeta enlazada a medias', () => {
    const incompleto = () => ({ ...grupoDeLaFinal(), ronda_libre_id: 'rX', players: [{ id: 'a', player_id: P.uno, jugador_ronda_id: 'fx' }, { id: 'b', player_id: P.dos, jugador_ronda_id: null }] })
    beforeEach(() => {
      lecturasDeCruces = [finalCompleta()]
      rpc.mockResolvedValue({ data: { group_id: 'gF', creado: false }, error: null })
      gruposDelTorneo = [incompleto()]
    })

    const vencido = () => { tablas.rondas_libres = [{ id: 'rX', created_at: new Date(Date.now() - 10 * 60 * 1000).toISOString() }] }
    /** Lo que responde `deshacer_tarjeta_del_cruce` (las demás RPC, como en el beforeEach). */
    const alDeshacer = (respuesta: { deshecho: boolean; motivo: string | null }) => {
      rpc.mockImplementation(async (nombre: string) => (nombre === 'deshacer_tarjeta_del_cruce'
        ? { data: respuesta, error: null }
        : { data: { group_id: 'gF', creado: false }, error: null }))
    }

    it('vencido y limpio: la RPC lo suelta y se vuelve a armar (sin 500 perpetuo)', async () => {
      vencido()
      alDeshacer({ deshecho: true, motivo: null })
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('deshacer_tarjeta_del_cruce')).toEqual([{ p_group_id: 'gF', p_ronda_id: 'rX' }])
      // Nunca un borrado directo: solo la RPC que comprueba golpes, estado y tamaño bajo candado.
      expect(llamadas('soltar_tarjeta_del_cruce')).toEqual([])
      expect(mockMaterializar.mock.calls[0][1].grupo).toMatchObject({ id: 'gF', ronda_libre_id: null })
      expect(res).toMatchObject({ ok: true, tarjetasCreadas: 1, paraElComite: 0 })
    })

    it.each([
      ['con golpes', 'con-golpes'],
      ['finalizada', 'cerrada'],
      ['grupo de 3 con una fila sin enlace', 'jugadores'],
      ['con datos asociados (FK)', 'con-datos'],
    ])('vencido %s: no se deshace ni se arma otra; va al comité (200) con aviso warning', async (_caso, motivo) => {
      vencido()
      if (motivo === 'jugadores') {
        gruposDelTorneo = [{ ...incompleto(), players: [...incompleto().players, { id: 'c', player_id: P.tres, jugador_ronda_id: null }] }]
      }
      alDeshacer({ deshecho: false, motivo })
      const { captureError } = await import('@/lib/error-tracking')
      vi.mocked(captureError).mockClear()
      const res = await reconciliarLaLlave(svc, 't1')
      expect(llamadas('deshacer_tarjeta_del_cruce')).toHaveLength(1)
      expect(llamadas('soltar_tarjeta_del_cruce')).toEqual([])
      expect(mockMaterializar).not.toHaveBeenCalled()
      expect(res).toMatchObject({ ok: true, paraElComite: 1, tarjetasCreadas: 0 })
      expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
        context: 'llave.reconciliar.incompleto-no-soltable', level: 'warning', meta: expect.objectContaining({ motivo }),
      }))
    })

    it('la RPC de soltar falla (error de base): 500 para reintentar', async () => {
      vencido()
      rpc.mockImplementation(async (nombre: string) => (nombre === 'deshacer_tarjeta_del_cruce'
        ? { data: null, error: { code: 'XX000', message: 'boom' } }
        : { data: { group_id: 'gF', creado: false }, error: null }))
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: false, status: 500 })
      expect(mockMaterializar).not.toHaveBeenCalled()
    })

    it('vencido que otra pasada ya resolvió: ni comité ni error', async () => {
      vencido()
      alDeshacer({ deshecho: false, motivo: 'resuelto' })
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: true, tarjetasCreadas: 0, paraElComite: 0 })
      expect(mockMaterializar).not.toHaveBeenCalled()
    })


    it('reciente: lo está armando otra pasada, no se toca', async () => {
      tablas.rondas_libres = [{ id: 'rX', created_at: new Date().toISOString() }]
      expect(await reconciliarLaLlave(svc, 't1')).toMatchObject({ ok: true, tarjetasCreadas: 0 })
      expect(llamadas('soltar_tarjeta_del_cruce')).toEqual([])
      expect(mockMaterializar).not.toHaveBeenCalled()
    })
  })
})

describe('avanzarLlaveTrasCerrarTarjetas', () => {
  /** Fila de tournament_groups con el modo de llave del torneo y el ganador del cruce (la consulta única). */
  const grupo = (bracket_mode: string | null, cruce: { ganador_player_id: string | null; decision?: string | null } | null) => ({
    ...(tablas.tournament_groups as Array<Record<string, unknown>>)[0], tournament_id: 't1', tournaments: { bracket_mode }, tournament_bracket_matches: cruce,
  })

  it('una ronda que no es match play, o abierta, no hace ni una consulta', async () => {
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'stroke_play', estado: 'finalizada' })
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'en_curso' })
    expect(from).not.toHaveBeenCalled()
  })

  it('una copa (match play sin llave): UNA consulta y nada más', async () => {
    tablas.tournament_groups = [grupo(null, null)]
    await avanzarLlaveTrasCerrarTarjetas(svc, [
      { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' }, { rondaId: 'r1', formato: 'match_play', estado: 'finalizada' },
    ])
    expect(from.mock.calls).toEqual([['tournament_groups']])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('el cruce ya tiene un walkover o un retiro: sale sin reconciliar (la adjudicación manda sobre los golpes)', async () => {
    for (const decision of ['walkover', 'retiro']) {
      from.mockClear()
      tablas.tournament_groups = [grupo('single_elimination', { ganador_player_id: P.uno, decision })]
      await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })
      expect(from.mock.calls).toEqual([['tournament_groups']])
    }
  })

  it('el cruce se decidió por desempate y la tarjeta se volvió a cerrar corregida → reconcilia auditándola', async () => {
    const [s0, s1, final] = cuadroDeCuatro()
    lecturasDeCruces = [[{ ...s0, ganador: P.uno, decision: 'desempate' }, s1, { ...final, a: P.uno, siembraA: 1 }]]
    tablas.tournament_groups = [grupo('single_elimination', { ganador_player_id: P.uno, decision: 'desempate' })]
    cerrar('T0', ganado('a'))
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })
    expect(llamadas('deshacer_decision_del_cruce')).toEqual([{ p_match_id: 'm0' }])
  })

  it('el cruce lo decidió el comité y la tarjeta se volvió a cerrar con otro ganador → audita y avisa, sin deshacer', async () => {
    const [s0, s1, final] = cuadroDeCuatro()
    lecturasDeCruces = [[{ ...s0, ganador: P.uno, decision: 'comite' }, s1, { ...final, a: P.uno, siembraA: 1 }]]
    tablas.tournament_groups = [grupo('single_elimination', { ganador_player_id: P.uno, decision: 'comite' })]
    const { captureError } = await import('@/lib/error-tracking')
    vi.mocked(captureError).mockClear()
    cerrar('T0', ganado('a'))
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })
    expect(llamadas('deshacer_decision_del_cruce')).toEqual([])
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'llave.reconciliar.comite-contra-la-tarjeta' }))
  })

  it('el cruce ya avanzó como jugado (la tarjeta se reabrió y se volvió a cerrar) → reconcilia auditando esa tarjeta', async () => {
    const [s0, s1, final] = cuadroDeCuatro()
    lecturasDeCruces = [[{ ...s0, ganador: P.uno, decision: 'jugado' }, s1, { ...final, a: P.uno, siembraA: 1 }]]
    tablas.tournament_groups = [grupo('single_elimination', { ganador_player_id: P.uno, decision: 'jugado' })]
    cerrar('T0', ganado('a'))
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })
    expect(llamadas('deshacer_decision_del_cruce')).toEqual([{ p_match_id: 'm0' }])
  })

  it('base sin la llave (migración sin aplicar): sale en silencio', async () => {
    const { captureError } = await import('@/lib/error-tracking')
    vi.mocked(captureError).mockClear()
    from.mockImplementationOnce(() => ({ select: () => ({ in: async () => ({ data: null, error: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } }) }) }) as never)
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })
    expect(captureError).not.toHaveBeenCalled()
  })

  it('PGRST200 (PostgREST no conoce la relación con los cruces): sale, pero con aviso warning en Sentry', async () => {
    const { captureError } = await import('@/lib/error-tracking')
    vi.mocked(captureError).mockClear()
    const error = { code: 'PGRST200', message: "Could not find a relationship between 'tournament_groups' and 'tournament_bracket_matches' in the schema cache" }
    from.mockImplementationOnce(() => ({ select: () => ({ in: async () => ({ data: null, error }) }) }) as never)
    await avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })
    expect(captureError).toHaveBeenCalledTimes(1)
    expect(captureError).toHaveBeenCalledWith(error, expect.objectContaining({ context: 'llave.tras-cerrar-tarjeta.relacion-ausente', level: 'warning' }))
    expect(rpc).not.toHaveBeenCalled()
  })

  it('más de 100 tarjetas (cierre del torneo): las lee en lotes de 100 y reconcilia una vez', async () => {
    const lotes: string[][] = []
    const { leerTorneoParaMaterializar } = await import('./leer-para-iniciar')
    vi.mocked(leerTorneoParaMaterializar).mockClear()
    const original = from.getMockImplementation()
    from.mockImplementation(((tabla: string) => {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'limit']) q[m] = () => q
      let ids: string[] | null = null
      q.in = (_c: string, v: string[]) => { ids = v; return q }
      q.then = (ok: (v: unknown) => unknown) => {
        if (tabla === 'tournament_groups' && ids?.[0]?.startsWith('rr')) {
          lotes.push(ids)
          return Promise.resolve({ data: ids.includes('rr0') ? [grupo('single_elimination', { ganador_player_id: null })] : [], error: null }).then(ok)
        }
        return Promise.resolve({ data: tablas[tabla] ?? [], error: null }).then(ok)
      }
      return q
    }) as never)
    const muchas = Array.from({ length: 250 }, (_, i) => ({ rondaId: `rr${i}`, formato: 'match_play', estado: 'finalizada' }))
    try {
      await avanzarLlaveTrasCerrarTarjetas(svc, muchas)
    } finally {
      from.mockImplementation(original as never)
    }
    expect(lotes.map((l) => l.length)).toEqual([100, 100, 50])
    expect(lotes.flat()).toEqual(muchas.map((t) => t.rondaId))
    // Una sola reconciliación del torneo: lee el torneo una vez.
    expect(vi.mocked(leerTorneoParaMaterializar)).toHaveBeenCalledTimes(1)
  })

  it('la tarjeta de un cruce sin ganador → reconcilia una vez por torneo; si algo falla no lanza', async () => {
    tablas.tournament_groups = [grupo('single_elimination', { ganador_player_id: null }), grupo('single_elimination', { ganador_player_id: null })]
    cerrar('T0', ganado('a'))
    await avanzarLlaveTrasCerrarTarjetas(svc, [
      { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' }, { rondaId: 'r1', formato: 'match_play', estado: 'finalizada' },
    ])
    expect(llamadas('avanzar_llave')).toEqual([expect.objectContaining({ p_match_id: 'm0', p_ganador: P.cuatro })])

    from.mockImplementationOnce(() => { throw new Error('red') })
    await expect(avanzarLlaveTrasCerrarTarjeta(svc, { rondaId: 'r0', formato: 'match_play', estado: 'finalizada' })).resolves.toBeUndefined()
  })
})

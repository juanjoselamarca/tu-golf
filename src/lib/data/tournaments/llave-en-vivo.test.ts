/**
 * La llave del en vivo (`llaveEnVivoDesdeLosCruces` / `armarLlaveEnVivo`, PR 5a de las llaves). Los matches salen de la
 * cadena real del motor (`matchDelGrupoDesdeLaTarjeta` → `buildMatchResult`) con los hoyos 1-9 de Los Leones.
 */
import { describe, it, expect, vi } from 'vitest'
import { LEONES_1_9 } from '@/golf/formats/__fixtures__/los-leones-1-9'

const tarjetas = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/data/ronda-libre', () => ({
  cargarRondaLibreEnVivo: vi.fn(async (_sb: unknown, codigo: string) => tarjetas.get(codigo) ?? { status: 'not_found' }),
}))

import { cargarRondaLibreEnVivo } from '@/lib/data/ronda-libre'
import { llaveEnVivoDesdeLosCruces } from './llave-en-vivo'
import { armarLlaveEnVivo, llaveDelTorneoEnVivo } from './llave-en-vivo-lectura'
import { matchDelGrupoDesdeLaTarjeta, type GrupoConTarjeta, type MatchDelGrupo, type TarjetaLeida } from './match-del-grupo'
import type { CruceGuardado } from './llave'

const PAR = LEONES_1_9.map((h) => h.par)
const parMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.par]))
const siMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.stroke_index]))
const golpes = (arr: readonly number[]) => Object.fromEntries(arr.map((v, i) => [String(i + 1), v]))
const conDelta = (d: Partial<Record<number, number>>) => PAR.map((p, i) => p + (d[i + 1] ?? 0))

function tarjeta(filas: Array<{ id: string; nombre: string; g: readonly number[] }>, estado = 'en_curso') {
  return {
    ronda: {
      id: 'r1', codigo: 'C1', holes: 9, hoyo_inicio: 1, formato_juego: 'match_play', modo_juego: 'neto', estado,
      ronda_libre_jugadores: filas.map((f) => ({ id: f.id, nombre: f.nombre, scores: golpes(f.g) })),
    },
    parMap, siMap, courseHcpMap: Object.fromEntries(filas.map((f) => [f.id, 0])),
  } as unknown as TarjetaLeida
}

/** Cuadro de 4: Ana (1) pasa con bye; Caro (2) le gana por walkover a Dani (3); la final Ana–Caro se está jugando. */
function cruces(final: Partial<CruceGuardado> = {}): CruceGuardado[] {
  return [
    { id: 'c1', ronda: 1, posicion: 0, a: 'pAna', b: null, siembraA: 1, siembraB: null, ganador: 'pAna', decision: 'bye', resultado: null, groupId: null },
    { id: 'c2', ronda: 1, posicion: 1, a: 'pCaro', b: 'pDani', siembraA: 2, siembraB: 3, ganador: 'pCaro', decision: 'walkover', resultado: null, groupId: 'gR1' },
    { id: 'c3', ronda: 2, posicion: 0, a: 'pAna', b: 'pCaro', siembraA: 1, siembraB: 2, ganador: null, decision: null, resultado: null, groupId: 'gF', ...final },
  ]
}
const NOMBRES = new Map([['pAna', 'Ana'], ['pCaro', 'Caro'], ['pDani', 'Dani']])

/** La tarjeta de la final con Caro ARRIBA (orden de la tarjeta ≠ orden del cruce): Caro gana el 2 y el 4, va 2 UP tras 4. */
const FINAL_EN_JUEGO = () => tarjeta([
  { id: 'fC', nombre: 'Caro', g: conDelta({ 2: -1, 4: -1 }).slice(0, 4) },
  { id: 'fA', nombre: 'Ana', g: PAR.slice(0, 4) },
])
const ENLACE_FINAL = new Map([['fC', 'pCaro'], ['fA', 'pAna']])
const matchDeLaFinal = (t = FINAL_EN_JUEGO()): Map<string, MatchDelGrupo> =>
  new Map([['gF', matchDelGrupoDesdeLaTarjeta(t, ENLACE_FINAL)]])

describe('llaveEnVivoDesdeLosCruces', () => {
  it('rondas con su nombre, bye, walkover y la final en juego en el orden de la tarjeta', () => {
    const llave = llaveEnVivoDesdeLosCruces({ cruces: cruces(), nombres: NOMBRES, matches: matchDeLaFinal(), conDetalle: true })
    expect(llave.tamano).toBe(4)
    expect(llave.campeon).toBeNull()
    expect(llave.rondas.map((r) => r.nombre)).toEqual(['Semifinal', 'Final'])

    const [bye, walkover] = llave.rondas[0].cruces
    expect(bye).toMatchObject({ estado: 'bye', ganador: 'pAna', decision: 'bye', a: { id: 'pAna', nombre: 'Ana', siembra: 1 }, b: null, match: null })
    expect(walkover).toMatchObject({ estado: 'decidido', ganador: 'pCaro', decision: 'walkover', resultado: null, groupId: 'gR1', match: null })

    const final = llave.rondas[1].cruces[0]
    expect(final).toMatchObject({ estado: 'en_juego', ganador: null, decision: null, groupId: 'gF' })
    // a/b del match = orden de la TARJETA (Caro arriba): quien lee el marcador no lo invierte.
    expect(final.match).toMatchObject({ a: 'pCaro', b: 'pAna', lider: 'a', marcador: '2 UP', jugados: 4 })
    expect(final.match?.hoyos).toHaveLength(9)
    expect(final.match?.hoyos.filter((h) => h.golpesA != null).map((h) => h.numero)).toEqual([1, 2, 3, 4])
  })

  it('un cruce decidido trae el resultado GUARDADO, no se recalcula (ni se lee su tarjeta)', () => {
    const llave = llaveEnVivoDesdeLosCruces({
      cruces: cruces({ ganador: 'pCaro', decision: 'jugado', resultado: '3&2' }), nombres: NOMBRES, matches: new Map(), conDetalle: true,
    })
    expect(llave.rondas[1].cruces[0]).toMatchObject({ estado: 'decidido', resultado: '3&2', match: null })
    expect(llave.campeon).toBe('pCaro')
  })

  it('AS decidido por desempate: decidido a favor del que fijó el comité, sin texto de resultado', () => {
    const llave = llaveEnVivoDesdeLosCruces({
      cruces: cruces({ ganador: 'pAna', decision: 'desempate' }), nombres: NOMBRES, matches: new Map(), conDetalle: true,
    })
    expect(llave.rondas[1].cruces[0]).toMatchObject({ estado: 'decidido', ganador: 'pAna', decision: 'desempate', resultado: null })
    expect(llave.campeon).toBe('pAna')
  })

  it('por definir: falta un lado (sale del cruce anterior)', () => {
    const c = cruces({ b: null, siembraB: null, groupId: null })
    c[1] = { ...c[1], ganador: null, decision: null }
    const llave = llaveEnVivoDesdeLosCruces({ cruces: c, nombres: NOMBRES, matches: new Map(), conDetalle: true })
    expect(llave.rondas[0].cruces[1].estado).toBe('sin_empezar')
    expect(llave.rondas[1].cruces[0]).toMatchObject({ estado: 'por_definir', b: null, match: null })
  })

  it('con los dos lados y sin tarjeta (o la tarjeta armándose): sin empezar, sin match inventado', () => {
    const sinGrupo = llaveEnVivoDesdeLosCruces({ cruces: cruces({ groupId: null }), nombres: NOMBRES, matches: new Map(), conDetalle: true })
    expect(sinGrupo.rondas[1].cruces[0]).toMatchObject({ estado: 'sin_empezar', match: null })
    const armandose = new Map([['gF', matchDelGrupoDesdeLaTarjeta(FINAL_EN_JUEGO(), new Map([['fC', 'pCaro']]))]])
    const conTarjetaIncompleta = llaveEnVivoDesdeLosCruces({ cruces: cruces(), nombres: NOMBRES, matches: armandose, conDetalle: true })
    expect(conTarjetaIncompleta.rondas[1].cruces[0]).toMatchObject({ estado: 'sin_empezar', match: null })
  })

  it('AS con la tarjeta cerrada y sin decisión: sin terminar (espera al comité)', () => {
    const as = tarjeta([
      { id: 'fC', nombre: 'Caro', g: conDelta({ 3: 1, 6: -1 }) },
      { id: 'fA', nombre: 'Ana', g: PAR },
    ], 'finalizada')
    const llave = llaveEnVivoDesdeLosCruces({ cruces: cruces(), nombres: NOMBRES, matches: matchDeLaFinal(as), conDetalle: true })
    expect(llave.rondas[1].cruces[0]).toMatchObject({ estado: 'sin_terminar', match: { marcador: 'AS', lider: null, jugados: 9 } })
  })

  it('sin neto para quien mira: quién avanzó sí, el match y el texto del resultado no', () => {
    const c = cruces()
    c[1] = { ...c[1], decision: 'jugado', resultado: '4&3' }
    const llave = llaveEnVivoDesdeLosCruces({ cruces: c, nombres: NOMBRES, matches: matchDeLaFinal(), conDetalle: false })
    expect(llave.rondas[0].cruces[1]).toMatchObject({ ganador: 'pCaro', resultado: null })
    expect(llave.rondas[1].cruces[0]).toMatchObject({ estado: 'en_juego', match: null })
  })

  it('lanza si la tarjeta del cruce es de otros jugadores o si los cruces no forman un cuadro', () => {
    const ajena = new Map([['gF', matchDelGrupoDesdeLaTarjeta(FINAL_EN_JUEGO(), new Map([['fC', 'pCaro'], ['fA', 'pDani']]))]])
    expect(() => llaveEnVivoDesdeLosCruces({ cruces: cruces(), nombres: NOMBRES, matches: ajena, conDetalle: true })).toThrow()
    expect(() => llaveEnVivoDesdeLosCruces({ cruces: cruces().slice(0, 2), nombres: NOMBRES, matches: new Map(), conDetalle: true })).toThrow()
  })

  it('un nombre que falta sale como «Jugador» (nunca un id)', () => {
    const llave = llaveEnVivoDesdeLosCruces({ cruces: cruces(), nombres: new Map(), matches: new Map(), conDetalle: true })
    expect(llave.rondas[0].cruces[0].a?.nombre).toBe('Jugador')
  })
})

const GRUPOS: GrupoConTarjeta[] = [
  { id: 'gR1', ronda_libre_id: 'rR1', tournament_group_players: [] },
  { id: 'gF', ronda_libre_id: 'rF', tournament_group_players: [{ player_id: 'pCaro', jugador_ronda_id: 'fC' }, { player_id: 'pAna', jugador_ronda_id: 'fA' }] },
]
const RONDAS = [{ id: 'rR1', codigo: 'CR1', estado: 'finalizada' }, { id: 'rF', codigo: 'CF', estado: 'en_curso' }]

/** Cliente falso: inscritos, grupos y tarjetas. `consultas` = las tablas pedidas (para ver qué NO se leyó). */
function supabaseFalso(opciones: { players?: unknown[] } = {}) {
  const consultas: string[] = []
  const from = vi.fn((tabla: string) => {
    consultas.push(tabla)
    const filas: Record<string, unknown[]> = { players: opciones.players ?? [], tournament_groups: GRUPOS, rondas_libres: RONDAS }
    const respuesta = (ids?: readonly string[]) => Promise.resolve({
      data: ids ? (filas[tabla] as Array<{ id: string }>).filter((f) => ids.includes(f.id)) : filas[tabla], error: null,
    })
    const q = { select: () => q, eq: () => respuesta(), in: (_c: string, ids: readonly string[]) => respuesta(ids) }
    return q
  })
  return { cliente: { from } as never, consultas, from }
}

const TORNEO = { id: 't1', tournament_groups: GRUPOS }
const PLAYERS = [
  { id: 'pAna', user_id: 'uAna', player_name: null, profiles: null },
  { id: 'pCaro', user_id: null, player_name: 'Caro', profiles: null },
  { id: 'pDani', user_id: null, player_name: 'Dani', profiles: { name: 'Daniela' } },
]

describe('armarLlaveEnVivo', () => {
  it('lee los cruces por el lector inyectado, los nombres (con los de cuenta) y solo la tarjeta por jugarse', async () => {
    tarjetas.set('CF', { ...FINAL_EN_JUEGO(), status: 'ok' })
    vi.mocked(cargarRondaLibreEnVivo).mockClear()
    const leerCruces = vi.fn(async () => cruces())
    const leerNombres = vi.fn(async () => new Map([['uAna', 'Ana Cuenta']]))
    const sb = supabaseFalso({ players: PLAYERS })
    const llave = await armarLlaveEnVivo(sb.cliente, TORNEO, { leerCruces, leerNombres, leerIndices: null, conDetalle: true })
    expect(leerCruces).toHaveBeenCalledWith('t1')
    expect(leerNombres).toHaveBeenCalledWith(['uAna'])
    expect(llave?.rondas[0].cruces[0].a?.nombre).toBe('Ana Cuenta')
    expect(llave?.rondas[0].cruces[1].b?.nombre).toBe('Daniela')
    expect(llave?.rondas[1].cruces[0]).toMatchObject({ estado: 'en_juego', match: { a: 'pCaro', marcador: '2 UP' } })
    // El walkover de la semifinal (grupo gR1) no se lee de su tarjeta: solo la final por jugarse.
    expect(vi.mocked(cargarRondaLibreEnVivo).mock.calls.map((c) => c[1])).toEqual(['CF'])
    // Los enlaces llegan en la fila del torneo: no se relee `tournament_groups` (5b).
    expect(sb.consultas).not.toContain('tournament_groups')
  })

  it('lanza si el grupo de un cruce por jugarse no viene en la fila del torneo', async () => {
    tarjetas.set('CF', { ...FINAL_EN_JUEGO(), status: 'ok' })
    const sb = supabaseFalso({ players: PLAYERS })
    await expect(armarLlaveEnVivo(sb.cliente, { id: 't1', tournament_groups: [] }, { leerCruces: async () => cruces(), leerNombres: async () => new Map(), leerIndices: null, conDetalle: true }))
      .rejects.toThrow('el grupo gF del cruce no está en el torneo')
  })

  it('sin cruces (la llave sin armar): null', async () => {
    const sb = supabaseFalso()
    const llave = await armarLlaveEnVivo(sb.cliente, TORNEO, { leerCruces: async () => [], leerNombres: async () => new Map(), leerIndices: null, conDetalle: true })
    expect(llave).toBeNull()
    expect(sb.consultas).toEqual([])
  })

  it('lanza si la tarjeta del match no se puede leer (nada de un match inventado)', async () => {
    tarjetas.delete('CF')
    const sb = supabaseFalso({ players: PLAYERS })
    await expect(armarLlaveEnVivo(sb.cliente, TORNEO, { leerCruces: async () => cruces(), leerNombres: async () => new Map(), leerIndices: null, conDetalle: true })).rejects.toThrow()
  })
})

describe('llaveDelTorneoEnVivo: solo el match play con llave', () => {
  const opciones = (leerCruces = vi.fn(async () => cruces())) => ({ leerCruces, leerNombres: async () => new Map(), leerIndices: null, conDetalle: true })

  it('torneo sin llave (NULL, uno contra uno, columna ausente o valor ajeno): null sin leer nada', async () => {
    for (const bracket_mode of [null, undefined, 'one_vs_one', 'round_robin']) {
      const o = opciones()
      const sb = supabaseFalso()
      expect(await llaveDelTorneoEnVivo(sb.cliente, { ...TORNEO, bracket_mode }, 'match_play', o)).toBeNull()
      expect(o.leerCruces).not.toHaveBeenCalled()
      expect(sb.consultas).toEqual([])
    }
  })

  it('una llave guardada en un torneo que no es de match play no se arma', async () => {
    const o = opciones()
    expect(await llaveDelTorneoEnVivo(supabaseFalso().cliente, { ...TORNEO, bracket_mode: 'single_elimination' }, 'stableford', o)).toBeNull()
    expect(o.leerCruces).not.toHaveBeenCalled()
  })

  it('match play con llave: la arma', async () => {
    tarjetas.set('CF', { ...FINAL_EN_JUEGO(), status: 'ok' })
    const sb = supabaseFalso({ players: PLAYERS })
    const llave = await llaveDelTorneoEnVivo(sb.cliente, { ...TORNEO, bracket_mode: 'single_elimination' }, 'match_play', opciones())
    expect(llave?.rondas).toHaveLength(2)
  })
})

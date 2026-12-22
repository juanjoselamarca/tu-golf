/**
 * Copa del torneo (LB-4/LB-9): cada grupo es un match; el marcador sale del motor puro.
 * Se simula la lectura de cada tarjeta (`cargarRondaLibreEnVivo`) con hoyos reales de Los
 * Leones 1-9 y se verifica la cadena entera: match → estado → marcador de la copa.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CONCEDE } from '@/golf/formats/match-play'
import { LEONES_1_9 } from '@/golf/formats/__fixtures__/los-leones-1-9'

const tarjetas = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/data/ronda-libre', () => ({
  cargarRondaLibreEnVivo: vi.fn(async (_sb: unknown, codigo: string) => tarjetas.get(codigo) ?? { status: 'error' }),
}))

import { armarCopaDelTorneo, leerCopaDelTorneo, ladosDeLaCopa, marcadorDelMatch } from './copa'
import { orientarMatch } from '@/app/torneo/[slug]/en-vivo/formats/copa-texto'

const PAR = LEONES_1_9.map((h) => h.par)
const parMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.par]))
const SI_VARONES = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.stroke_index]))
/** Carta DAMAS de Los Leones: 1:11 y 5:13 (el resto igual). */
const SI_DAMAS = { ...SI_VARONES, 1: 11, 5: 13 }

const golpes = (arr: ReadonlyArray<number | undefined>) =>
  Object.fromEntries(arr.flatMap((v, i) => (v === undefined ? [] : [[String(i + 1), v]])))
const conDelta = (d: Partial<Record<number, number>>) => PAR.map((p, i) => p + (d[i + 1] ?? 0))

const JUNIOR = { id: 'cat-j', name: 'Junior' }
const SENIOR = { id: 'cat-s', name: 'Senior' }

interface MatchDePrueba {
  n: number
  /** Golpes del jugador A (junior) y B (senior). */
  a: ReadonlyArray<number | undefined>
  b: ReadonlyArray<number | undefined>
  estado?: 'en_curso' | 'finalizada'
  ch?: [number, number]
  si?: Record<number, number>
  /** Categoría del B (por defecto senior; null = sin categoría). */
  catB?: string | null
  /** La tarjeta tiene solo al A (grupo de 1). */
  soloA?: boolean
  /** El inscrito B no quedó enlazado a su fila de la tarjeta (`jugador_ronda_id` null). */
  sinEnlaceB?: boolean
  /** La tarjeta trae primero al senior (B): el motor arma el match al revés de la tabla JUNIOR | SENIOR. */
  alReves?: boolean
}

function torneo(
  matches: MatchDePrueba[],
  categorias: Array<{ id: string; name: string; capitan_player_id?: string | null }> = [SENIOR, JUNIOR],
  /** Inscritos que no juegan en ninguno de `matches` (los de un grupo sin tarjeta), con su estado. */
  otros: Array<{ id: string; category_id: string | null; status: string }> = [],
) {
  tarjetas.clear()
  const players: Array<{ id: string; category_id: string | null; status: string }> = [...otros]
  const grupos = matches.map((m) => {
    const ronda = {
      id: `r${m.n}`, codigo: `C${m.n}`, holes: 9, hoyo_inicio: 1, formato_juego: 'match_play', modo_juego: 'neto',
      estado: m.estado ?? 'finalizada',
      ronda_libre_jugadores: ((filas: Array<{ id: string; nombre: string; scores: Record<string, number> }>) => (m.alReves ? filas.reverse() : filas))([
        { id: `j${m.n}a`, nombre: `Junior ${m.n}`, scores: golpes(m.a) },
        ...(m.soloA ? [] : [{ id: `j${m.n}b`, nombre: `Senior ${m.n}`, scores: golpes(m.b) }]),
      ]),
    }
    const [chA, chB] = m.ch ?? [0, 0]
    tarjetas.set(`C${m.n}`, { status: 'ok', ronda, parMap, siMap: m.si ?? SI_VARONES, courseHcpMap: { [`j${m.n}a`]: chA, [`j${m.n}b`]: chB } })
    players.push({ id: `p${m.n}a`, category_id: JUNIOR.id, status: 'approved' }, { id: `p${m.n}b`, category_id: m.catB === undefined ? SENIOR.id : m.catB, status: 'approved' })
    return {
      id: `g${m.n}`, name: `Match ${m.n}`, ronda_libre_id: `r${m.n}`,
      tournament_group_players: [
        { player_id: `p${m.n}a`, jugador_ronda_id: `j${m.n}a` },
        ...(m.soloA ? [] : [{ player_id: `p${m.n}b`, jugador_ronda_id: m.sinEnlaceB ? null : `j${m.n}b` }]),
      ],
    }
  })
  const sb = {
    from: (tabla: string) => ({
      select: () => ({
        in: async () => ({ data: matches.map((m) => ({ id: `r${m.n}`, codigo: `C${m.n}` })), error: null }),
        eq: async () => ({ data: tabla === 'players' ? players : tabla === 'categories' ? categorias : [], error: null }),
      }),
    }),
  }
  return { sb: sb as never, row: { id: 't1', categories: categorias, tournament_groups: grupos } }
}

async function copaDe(matches: MatchDePrueba[], categorias?: Array<{ id: string; name: string; capitan_player_id?: string | null }>) {
  const { sb, row } = torneo(matches, categorias)
  return armarCopaDelTorneo(sb, row, null)
}

// Junior hace par en todo; el senior hace bogey del 1 al 5 → Junior 5&4.
const JUNIOR_5_Y_4: MatchDePrueba = { n: 1, a: PAR, b: conDelta({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }) }
// AS al 9: el senior gana el 3, el junior el 6.
const EMPATE_AS: MatchDePrueba = { n: 2, a: conDelta({ 3: 1, 6: -1 }), b: PAR }

beforeEach(() => tarjetas.clear())

describe('ladosDeLaCopa', () => {
  it('las dos categorías ordenadas por nombre: Junior = A', () => {
    expect(ladosDeLaCopa([SENIOR, JUNIOR])).toEqual({ A: { id: 'cat-j', nombre: 'Junior' }, B: { id: 'cat-s', nombre: 'Senior' } })
  })
  it('con una o tres categorías no hay copa', () => {
    expect(ladosDeLaCopa([JUNIOR])).toBeNull()
    expect(ladosDeLaCopa([JUNIOR, SENIOR, { id: 'x', name: 'Damas' }])).toBeNull()
  })
})

describe('armarCopaDelTorneo', () => {
  it('capitán por jugador (inbox 10-dic): la marca va solo en el capitán de su equipo, no en su rival', async () => {
    // Senior designa a p1b; Junior no tiene capitán. Un capitán que ya no es del equipo no se marca.
    const conCapitan = [{ ...JUNIOR, capitan_player_id: null }, { ...SENIOR, capitan_player_id: 'p1b' }]
    const copa = await copaDe([JUNIOR_5_Y_4, { ...EMPATE_AS, n: 2 }], conCapitan)
    const m1 = copa.matches.find((m) => m.grupo === 'Match 1')!
    const m2 = copa.matches.find((m) => m.grupo === 'Match 2')!
    expect([m1.a.capitan, m1.b.capitan]).toEqual([undefined, true])
    expect([m2.a.capitan, m2.b.capitan]).toEqual([undefined, undefined])
  })

  it('match cerrado 5&4 con la tarjeta cerrada: oficial, sin rellenar los 4 hoyos', async () => {
    const copa = await copaDe([{ ...JUNIOR_5_Y_4, a: PAR.slice(0, 5), b: JUNIOR_5_Y_4.b.slice(0, 5) }])
    expect(copa.matches[0]).toMatchObject({ estado: 'cerrado', marcador: '5&4', lider: 'a', jugados: 5 })
    expect(copa.matches[0].a).toEqual({ nombre: 'Junior 1', lado: 'A' })
    expect(copa.matches[0].hoyos.filter((h) => h.trasElCierre).map((h) => h.numero)).toEqual([6, 7, 8, 9])
    expect(copa.marcador).toMatchObject({ oficial: { A: 1, B: 0 }, decidida: 'A' })
  })

  it('empate AS: ½ punto para cada equipo', async () => {
    const copa = await copaDe([EMPATE_AS])
    expect(copa.matches[0]).toMatchObject({ estado: 'cerrado', marcador: 'AS', lider: null })
    expect(copa.marcador?.oficial).toEqual({ A: 0.5, B: 0.5 })
  })

  it('oficial contra virtual: el mismo 5&4 con la tarjeta abierta no suma oficial', async () => {
    const copa = await copaDe([{ ...JUNIOR_5_Y_4, estado: 'en_curso' }, { ...EMPATE_AS, estado: 'finalizada' }])
    expect(copa.matches[0].estado).toBe('por_cerrar')
    expect(copa.marcador).toMatchObject({ oficial: { A: 0.5, B: 0.5 }, proyectado: { A: 1.5, B: 0.5 }, porCerrar: 1, decidida: null, virtual: 'A' })
  })

  it('WD por concesión: el senior concede desde el 4 y el match se cierra solo (4&2)', async () => {
    const copa = await copaDe([{ n: 3, a: PAR.slice(0, 7), b: [...PAR.slice(0, 3), CONCEDE, CONCEDE, CONCEDE, CONCEDE], estado: 'en_curso' }])
    expect(copa.matches[0]).toMatchObject({ estado: 'por_cerrar', marcador: '4&2', lider: 'a' })
    expect(copa.matches[0].hoyos[3]).toMatchObject({ numero: 4, golpesB: null, resultado: 'conceded_b' })
  })

  it('match mixto: con la tabla DAMAS (la del que recibe, A2) el 6.º golpe cae en el 1, no en el 5', async () => {
    // La junior (A) recibe 6 golpes: ranking DAMAS 4, 7, 9, 2, 8, 1 → golpe en el 1 y no en el 5.
    const damas = await copaDe([{ n: 4, a: PAR, b: PAR, ch: [6, 0], si: SI_DAMAS }])
    const recibe = (n: number) => damas.matches[0].hoyos.find((h) => h.numero === n)?.recibeA
    expect([1, 2, 4, 7, 8, 9].map(recibe)).toEqual([1, 1, 1, 1, 1, 1])
    expect(recibe(5)).toBe(0)
    // Con la carta VARONES el mismo match daría el golpe en el 5: la tabla cambia el hoyo.
    const varones = await copaDe([{ n: 4, a: PAR, b: PAR, ch: [6, 0] }])
    expect(varones.matches[0].hoyos.find((h) => h.numero === 5)?.recibeA).toBe(1)
    expect(varones.matches[0].hoyos.find((h) => h.numero === 1)?.recibeA).toBe(0)
  })

  it('tarjeta finalizada a medio match: sin terminar, no suma ni se proyecta', async () => {
    const copa = await copaDe([{ n: 6, a: PAR.slice(0, 4), b: conDelta({ 1: 1 }).slice(0, 4), estado: 'finalizada' }])
    expect(copa.matches[0]).toMatchObject({ estado: 'sin_terminar', jugados: 4 })
    expect(copa.marcador).toMatchObject({ sinTerminar: 1, enJuego: 0, proyectado: { A: 0, B: 0 } })
  })

  it('match sin empezar: sin marcador, no suma', async () => {
    const copa = await copaDe([{ n: 5, a: [], b: [], estado: 'en_curso' }])
    expect(copa.matches[0]).toMatchObject({ estado: 'sin_empezar', marcador: '', jugados: 0 })
    expect(copa.marcador).toMatchObject({ sinEmpezar: 1, proyectado: { A: 0, B: 0 } })
  })

  it('un match con los dos del mismo lado: se muestran los matches, sin marcador (la copa mentiría)', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4, { ...EMPATE_AS, catB: JUNIOR.id }])
    expect(copa.matches).toHaveLength(2)
    expect(copa.marcador).toBeNull()
    expect(copa.sinMarcador).toEqual([{ motivo: 'mismo_lado', grupo: 'Match 2', lado: 'Junior' }])
  })

  it('un jugador sin categoría: dice a quién le falta el lado (para el organizador)', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4, { ...EMPATE_AS, catB: null }])
    expect(copa.marcador).toBeNull()
    expect(copa.sinMarcador).toEqual([{ motivo: 'jugador_sin_lado', grupo: 'Match 2', jugador: 'Senior 2' }])
  })

  it('un grupo con un solo jugador: «match incompleto», sin nombres vacíos ni «falta asignar»', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4, { ...EMPATE_AS, soloA: true }])
    expect(copa.marcador).toBeNull()
    expect(copa.sinMarcador).toEqual([{ motivo: 'match_incompleto', grupo: 'Match 2', jugadores: 1 }])
    expect(copa.matches[1].a.nombre).toBe('Junior 2')
    expect(copa.matches[1].b.nombre).not.toBe('')
  })

  it('un inscrito sin enlace a su fila de la tarjeta: «sin enlace» (no «falta asignar»), con su nombre', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4, { ...EMPATE_AS, sinEnlaceB: true }])
    expect(copa.marcador).toBeNull()
    expect(copa.sinMarcador).toEqual([{ motivo: 'jugador_sin_enlace', grupo: 'Match 2', jugador: 'Senior 2' }])
  })

  it('los motivos del armado se reportan aunque falten las categorías, sin duplicados', async () => {
    const copa = await copaDe([{ ...JUNIOR_5_Y_4, soloA: true }, { ...EMPATE_AS, sinEnlaceB: true }], [JUNIOR])
    expect(copa.sinMarcador).toEqual([
      { motivo: 'sin_dos_categorias', categorias: 1 },
      { motivo: 'match_incompleto', grupo: 'Match 1', jugadores: 1 },
      { motivo: 'jugador_sin_enlace', grupo: 'Match 2', jugador: 'Senior 2' },
    ])
  })

  // Vuelta 2 Fable, P6: en la captura, hoyo 1 «Fuentes 4 con golpe vs Ibáñez 4» salía AS. Cadena real
  // (buildMatchResult → copa → orientarMatch) con la tarjeta al revés y el golpe en el hoyo 1.
  it('golpe en el hoyo 1 con la tarjeta al revés: el junior gana el hoyo con el mismo bruto, y el golpe queda de su lado', async () => {
    // Hoyo 1 = SI 1 del nueve; el junior recibe 1 golpe (CH 1 contra 0). Los dos hacen par en el 1; después, iguales.
    const copa = await copaDe([{ n: 1, a: PAR, b: PAR, estado: 'en_curso', ch: [1, 0], si: { ...SI_VARONES, 1: 1, 4: 13 }, alReves: true }])
    const crudo = copa.matches[0]
    expect(crudo.a.nombre).toBe('Senior 1') // el motor sigue el orden de la tarjeta
    expect(crudo.hoyos[0]).toMatchObject({ golpesA: 4, golpesB: 4, recibeA: 0, recibeB: 1, resultado: 'won_b', estado: -1 })
    const o = orientarMatch(crudo)
    expect(o.a).toMatchObject({ nombre: 'Junior 1', lado: 'A' })
    expect(o.hoyos[0]).toMatchObject({ golpesA: 4, golpesB: 4, recibeA: 1, recibeB: 0, resultado: 'won_a', estado: 1 })
    expect(o).toMatchObject({ lider: 'a', marcador: '1 UP' })
  })

  it('un grupo sin tarjeta no se descarta callado: motivo propio y sin marcador (la copa tendría un match de menos)', async () => {
    // Con sus dos aprobados (un grupo vacío no recibe tarjeta al iniciar y no cuenta: ver el test siguiente).
    const { sb, row } = torneo([JUNIOR_5_Y_4, EMPATE_AS], undefined, [{ id: 'p9a', category_id: JUNIOR.id, status: 'approved' }, { id: 'p9b', category_id: SENIOR.id, status: 'approved' }])
    const conGrupoSinTarjeta = { ...row, tournament_groups: [...row.tournament_groups, { id: 'g9', name: 'Match 9', ronda_libre_id: null, tournament_group_players: [{ player_id: 'p9a' }, { player_id: 'p9b' }] }] }
    const copa = await armarCopaDelTorneo(sb, conGrupoSinTarjeta, null)
    expect(copa.sinMarcador).toEqual([{ motivo: 'match_sin_tarjeta', grupo: 'Match 9' }])
    expect(copa.marcador).toBeNull()
    expect(copa.matches).toHaveLength(2)
  })

  it('un grupo vacío y otro con solo pendientes no son «match sin tarjeta»: el marcador sigue, con lo mismo en juego que antes de iniciar', async () => {
    const seis = [1, 2, 3, 4, 5, 6].map((n) => ({ ...EMPATE_AS, n }))
    const { sb, row } = torneo(seis, undefined, [{ id: 'pend', category_id: JUNIOR.id, status: 'pending' }])
    const sobrantes = [
      { id: 'g7', name: 'Match 7', ronda_libre_id: null, tournament_group_players: [] },
      { id: 'g8', name: 'Match 8', ronda_libre_id: null, tournament_group_players: [{ player_id: 'pend' }] },
    ]
    const enJuego = await armarCopaDelTorneo(sb, { ...row, tournament_groups: [...row.tournament_groups, ...sobrantes] }, null)
    expect(enJuego.sinMarcador.some((m) => m.motivo === 'match_sin_tarjeta')).toBe(false)
    expect(enJuego.marcador).not.toBeNull()
    // La fase previa: los mismos grupos sin tarjeta (la copa por iniciar).
    const antes = await armarCopaDelTorneo(sb, { ...row, tournament_groups: [...row.tournament_groups.map((g) => ({ ...g, ronda_libre_id: null })), ...sobrantes] }, null)
    expect(antes.marcador).not.toBeNull()
    expect([enJuego.marcador?.puntosEnJuego, enJuego.marcador?.puntosParaGanar]).toEqual([antes.marcador?.puntosEnJuego, antes.marcador?.puntosParaGanar])
  })

  it('leerCopaDelTorneo (la ficha): lee las categorías del torneo y arma la misma copa que el en vivo', async () => {
    const { sb, row } = torneo([JUNIOR_5_Y_4, EMPATE_AS])
    const enVivo = await armarCopaDelTorneo(sb, row, null)
    const ficha = await leerCopaDelTorneo(sb, row.id, row.tournament_groups, null)
    expect(ficha).toEqual(enVivo)
    expect(ficha.marcador).toMatchObject({ oficial: { A: 1.5, B: 0.5 }, cerrados: 2 })
  })

  it('leerCopaDelTorneo: si no puede leer las categorías LANZA (nunca una copa sin lados que parezca mal armada)', async () => {
    const { row } = torneo([JUNIOR_5_Y_4])
    const roto = { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: new Error('timeout') }) }) }) }
    await expect(leerCopaDelTorneo(roto as never, row.id, row.tournament_groups, null)).rejects.toThrow('timeout')
  })

  it('los matches salen en el orden del panel (sort_order), no en el que devuelve la base', async () => {
    const { sb, row } = torneo([{ ...JUNIOR_5_Y_4, n: 1 }, { ...EMPATE_AS, n: 2 }, { ...EMPATE_AS, n: 3 }])
    const [g1, g2, g3] = row.tournament_groups
    // La base los devuelve 3, 1, 2; el panel los ordena 1, 2, 3.
    const desordenados = [{ ...g3, sort_order: 2 }, { ...g1, sort_order: 0 }, { ...g2, sort_order: 1 }]
    const copa = await armarCopaDelTorneo(sb, { ...row, tournament_groups: desordenados }, null)
    expect(copa.matches.map((m) => m.a.nombre)).toEqual(['Junior 1', 'Junior 2', 'Junior 3'])
  })

  it('el código de la tarjeta no viaja en la copa (la ve el visor sin sesión)', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4])
    expect(JSON.stringify(copa)).not.toContain('C1')
  })

  it('con todo bien armado no hay motivo', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4, EMPATE_AS])
    expect(copa.marcador).not.toBeNull()
    expect(copa.sinMarcador).toEqual([])
  })

  it('sin exactamente dos categorías: matches sin marcador', async () => {
    const copa = await copaDe([JUNIOR_5_Y_4], [JUNIOR])
    expect(copa.lados).toBeNull()
    expect(copa.marcador).toBeNull()
    expect(copa.sinMarcador).toEqual([{ motivo: 'sin_dos_categorias', categorias: 1 }])
    expect(copa.matches[0].a.lado).toBeNull()
  })

  it('una tarjeta que no se pudo leer LANZA (nunca un marcador con un match de menos)', async () => {
    const { sb, row } = torneo([JUNIOR_5_Y_4, EMPATE_AS])
    tarjetas.set('C2', { status: 'transient' })
    await expect(armarCopaDelTorneo(sb, row, null)).rejects.toThrow(/C2/)
  })
})

describe('marcadorDelMatch', () => {
  it('sin resultado o sin hoyos: vacío', () => {
    expect(marcadorDelMatch(null)).toEqual({ marcador: '', lider: null })
  })
})

describe('copa antes de iniciar (ningún grupo con tarjeta): portada B, estado «antes»', () => {
  const JR = { id: 'cat-j', name: 'Junior' }
  const SR = { id: 'cat-s', name: 'Senior' }
  /** Seis matches de 1 contra 1 sin tarjeta; el 6 (Capitanes) vale 2. */
  function sinIniciar(opciones: { valores?: Record<string, number>; players?: Array<{ id: string; category_id: string | null; status?: string }>; errorPlayers?: boolean } = {}) {
    const grupos = [1, 2, 3, 4, 5, 6].map((n) => ({
      id: `g${n}`, name: `Match ${n}`, sort_order: n, ronda_libre_id: null,
      tournament_group_players: [{ player_id: `p${n}a` }, { player_id: `p${n}b` }],
    }))
    const players = (opciones.players ?? grupos.flatMap((g, i) => [{ id: `p${i + 1}a`, category_id: JR.id }, { id: `p${i + 1}b`, category_id: SR.id }]))
      .map((p) => ({ status: 'approved', ...p }))
    const valores = Object.entries(opciones.valores ?? { g6: 2 }).map(([id, v]) => ({ id, valor_en_copa: v }))
    const sb = {
      from: (tabla: string) => ({
        select: () => ({
          eq: async () => tabla === 'players'
            ? (opciones.errorPlayers ? { data: null, error: new Error('timeout') } : { data: players, error: null })
            : { data: tabla === 'tournament_groups' ? valores : [], error: null },
        }),
      }),
    }
    return { sb: sb as never, row: { id: 't1', categories: [SR, JR], tournament_groups: grupos } }
  }

  it('cada match con los dos equipos: 0 a 0, 7 puntos en juego (Capitanes ×2) y se gana con 4', async () => {
    const { sb, row } = sinIniciar()
    const copa = await armarCopaDelTorneo(sb, row, null)
    expect(copa.lados?.A.nombre).toBe('Junior')
    expect(copa.marcador).toMatchObject({ oficial: { A: 0, B: 0 }, sinEmpezar: 6, puntosEnJuego: 7, puntosParaGanar: 4, decidida: null })
    expect(copa.sinMarcador).toEqual([])
    expect(copa.matches).toEqual([])
  })

  it('un match sin los dos equipos (o un inscrito sin categoría): sin marcador, nunca una copa a medio armar', async () => {
    const { sb, row } = sinIniciar({ players: [{ id: 'p1a', category_id: 'cat-j' }, { id: 'p1b', category_id: 'cat-j' }] })
    expect((await armarCopaDelTorneo(sb, row, null)).marcador).toBeNull()
  })

  it('un aprobado sin match: la copa está a medio armar, sin marcador (nunca «4 puntos por jugar»)', async () => {
    const base = sinIniciar().row.tournament_groups.flatMap((g, i) => [{ id: `p${i + 1}a`, category_id: 'cat-j' }, { id: `p${i + 1}b`, category_id: 'cat-s' }])
    const { sb, row } = sinIniciar({ players: [...base, { id: 'suelto', category_id: 'cat-j' }] })
    expect((await armarCopaDelTorneo(sb, row, null)).marcador).toBeNull()
  })

  it('un pendiente (o retirado) sin match no frena la copa; un pendiente en un match no lo completa', async () => {
    const base = sinIniciar().row.tournament_groups.flatMap((g, i) => [{ id: `p${i + 1}a`, category_id: 'cat-j' }, { id: `p${i + 1}b`, category_id: 'cat-s' }])
    const conPendienteSuelto = sinIniciar({ players: [...base, { id: 'nuevo', category_id: 'cat-j', status: 'pending' }] })
    expect((await armarCopaDelTorneo(conPendienteSuelto.sb, conPendienteSuelto.row, null)).marcador).toMatchObject({ puntosEnJuego: 7 })
    const conPendienteEnMatch = sinIniciar({ players: base.map((p) => (p.id === 'p1b' ? { ...p, status: 'pending' } : p)) })
    expect((await armarCopaDelTorneo(conPendienteEnMatch.sb, conPendienteEnMatch.row, null)).marcador).toBeNull()
  })

  it('un grupo de 4 (2A+2B) o de 3 (A,B,B) no es un match: sin marcador, aunque tenga a los dos equipos', async () => {
    for (const extra of [['x1', 'cat-j', 'x2', 'cat-s'], ['x1', 'cat-s']]) {
      const { row } = sinIniciar()
      const base = row.tournament_groups.flatMap((g, i) => [{ id: `p${i + 1}a`, category_id: 'cat-j' }, { id: `p${i + 1}b`, category_id: 'cat-s' }])
      const nuevos = [] as Array<{ id: string; category_id: string }>
      for (let k = 0; k < extra.length; k += 2) nuevos.push({ id: extra[k], category_id: extra[k + 1] })
      const { sb, row: conGrande } = sinIniciar({ players: [...base, ...nuevos] })
      conGrande.tournament_groups[0].tournament_group_players.push(...nuevos.map((n) => ({ player_id: n.id })))
      expect((await armarCopaDelTorneo(sb, conGrande, null)).marcador).toBeNull()
    }
  })

  it('seis matches completos y un grupo vacío (o con solo pendientes): el grupo no cuenta, 0 a 0 con 7 en juego', async () => {
    const { sb, row } = sinIniciar({ players: [
      ...sinIniciar().row.tournament_groups.flatMap((g, i) => [{ id: `p${i + 1}a`, category_id: 'cat-j' }, { id: `p${i + 1}b`, category_id: 'cat-s' }]),
      { id: 'pend', category_id: 'cat-j', status: 'pending' },
    ] })
    const vacio = { id: 'g7', name: 'Match 7', sort_order: 7, ronda_libre_id: null, tournament_group_players: [] as Array<{ player_id: string }> }
    const soloPendiente = { ...vacio, id: 'g8', name: 'Match 8', sort_order: 8, tournament_group_players: [{ player_id: 'pend' }] }
    const copa = await armarCopaDelTorneo(sb, { ...row, tournament_groups: [...row.tournament_groups, vacio, soloPendiente] }, null)
    expect(copa.marcador).toMatchObject({ oficial: { A: 0, B: 0 }, sinEmpezar: 6, puntosEnJuego: 7, puntosParaGanar: 4 })
  })

  it('todos los grupos vacíos: sin marcador (nunca «0 puntos por jugar»)', async () => {
    const { sb, row } = sinIniciar({ players: [] })
    const vacios = row.tournament_groups.map((g) => ({ ...g, tournament_group_players: [] as Array<{ player_id: string }> }))
    expect((await armarCopaDelTorneo(sb, { ...row, tournament_groups: vacios }, null)).marcador).toBeNull()
  })

  it('si no puede leer los inscritos: sin marcador, sin error (el torneo no ha empezado)', async () => {
    const { sb, row } = sinIniciar({ errorPlayers: true })
    const copa = await armarCopaDelTorneo(sb, row, null)
    expect(copa.marcador).toBeNull()
    expect(copa.lados).not.toBeNull()
  })

  it('sin grupos: los lados, sin marcador', async () => {
    const { sb, row } = sinIniciar()
    const copa = await armarCopaDelTorneo(sb, { ...row, tournament_groups: [] }, null)
    expect(copa).toMatchObject({ marcador: null, matches: [] })
    expect(copa.lados).not.toBeNull()
  })
})

// PR 5a de las llaves: la copa lee cada match con `leerMatchDelGrupo` (una fuente para copa y llave). Esta foto se
// tomó ANTES de ese cambio: la copa entera (matches, hoyos, estados, motivos y marcador) tiene que salir idéntica.
describe('copa idéntica a la de antes de leerMatchDelGrupo (fixtures)', () => {
  const ESCENARIOS: Array<[string, MatchDePrueba[], Array<{ id: string; name: string; capitan_player_id?: string | null }>?]> = [
    ['5&4 cerrado, AS y capitán', [JUNIOR_5_Y_4, { ...EMPATE_AS, n: 2 }], [{ ...JUNIOR, capitan_player_id: null }, { ...SENIOR, capitan_player_id: 'p1b' }]],
    ['por cerrar y cerrado', [{ ...JUNIOR_5_Y_4, estado: 'en_curso' }, { ...EMPATE_AS, estado: 'finalizada' }]],
    ['concesión 4&2', [{ n: 3, a: PAR.slice(0, 7), b: [...PAR.slice(0, 3), CONCEDE, CONCEDE, CONCEDE, CONCEDE], estado: 'en_curso' }]],
    ['mixto con tabla damas', [{ n: 4, a: PAR, b: PAR, ch: [6, 0], si: SI_DAMAS }]],
    ['sin terminar y sin empezar', [{ n: 6, a: PAR.slice(0, 4), b: conDelta({ 1: 1 }).slice(0, 4), estado: 'finalizada' }, { n: 5, a: [], b: [], estado: 'en_curso' }]],
    ['al revés en juego', [{ n: 1, a: PAR, b: PAR, estado: 'en_curso', ch: [1, 0], si: { ...SI_VARONES, 1: 1, 4: 13 }, alReves: true }]],
    ['mismo lado y sin categoría', [JUNIOR_5_Y_4, { ...EMPATE_AS, catB: JUNIOR.id }, { ...EMPATE_AS, n: 3, catB: null }]],
    ['incompleto y sin enlace, una categoría', [{ ...JUNIOR_5_Y_4, soloA: true }, { ...EMPATE_AS, sinEnlaceB: true }], [JUNIOR]],
  ]
  it.each(ESCENARIOS)('%s', async (_n, matches, categorias) => {
    expect(await copaDe(matches, categorias)).toMatchSnapshot()
  })
})

// LB Open (10-dic-2026): lo que el inicio del torneo exige y arma con el hoyo de salida, el anotador del grupo y el
// hándicap del comité (migración 20261130120000). Ryder: match play neto 1–9, un match por grupo, un anotador por
// salida de dos matches. Padre-Hijo: scramble de parejas neto por el 10, hándicap de la pareja escrito por el comité.
import { handicapDeEquipoDependeDeLosJugadores } from '@/golf/formats/team-handicap'
import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  motivoAnotadores,
  motivoGruposDeMatchPlay,
  motivoHandicapDelComite,
  motivoHoyoDeSalida,
  motivoParaNoIniciar,
  type GrupoParaIniciar,
} from './motivo-para-no-iniciar'
import { materializeGroupScorecard, type StartGroup, type StartPlayer } from './startTournament'
import { anotacionDeLaTarjeta, hoyoDeSalidaEfectivo } from '@/golf/torneo/tarjeta-del-grupo'
import { gruposDelComiteCambiaron, rondaDeSalidaCambioAlIniciar } from './hcp-al-iniciar'

const jugador = (id: string, user_id: string | null = `u-${id}`) => ({ id, user_id, player_name: id, profiles: null })
const grupo = (name: string, ids: string[], extra: Partial<GrupoParaIniciar> = {}): GrupoParaIniciar => ({
  name,
  ronda_libre_id: null,
  players: ids.map((player_id) => ({ player_id })),
  ...extra,
})

describe('motivoParaNoIniciar — match play: un grupo es un match de 2 (QA N1)', () => {
  const ocho = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => jugador(id))

  it('salida de 4 como un solo grupo: no inicia (antes se jugaba stroke play sin avisar)', () => {
    const grupos = [grupo('Salida 1', ['a', 'b', 'c', 'd']), grupo('Salida 2', ['e', 'f', 'g', 'h'])]
    expect(motivoParaNoIniciar('match_play', ocho, grupos)).toBe(
      'En match play cada grupo es un match de 2 jugadores, y "Salida 1" tiene 4. Arma un grupo por match: los dos matches de una salida pueden tener el mismo anotador.',
    )
  })

  it('un grupo de 3 tampoco es un match', () => {
    expect(motivoGruposDeMatchPlay('match_play', [grupo('M1', ['a', 'b']), grupo('M2', ['c', 'd', 'e'])])).toMatch(/"M2" tiene 3/)
  })

  it('4 matches de 2: inicia', () => {
    const grupos = [grupo('M1', ['a', 'b']), grupo('M2', ['c', 'd']), grupo('M3', ['e', 'f']), grupo('M4', ['g', 'h'])]
    expect(motivoParaNoIniciar('match_play', ocho, grupos)).toBeNull()
  })

  it('stroke play no mira el tamaño del grupo', () => {
    expect(motivoGruposDeMatchPlay('stroke_play', [grupo('G1', ['a', 'b', 'c', 'd'])])).toBeNull()
  })
})

describe('motivoParaNoIniciar — hándicap del comité por pareja (a 18, o a los 9 que se juegan en una copa de 9)', () => {
  const cuatro = ['a', 'b', 'c', 'd'].map((id) => jugador(id))
  const parejas = (h1: number | null, h2: number | null) => [
    grupo('Pareja 1', ['a', 'b'], { handicap_comite: h1 }),
    grupo('Pareja 2', ['c', 'd'], { handicap_comite: h2 }),
  ]

  it('el comité fija el de una pareja y la otra queda calculada: inicia (decisión 02-dic)', () => {
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), null, { holeCount: 9 })).toBeNull()
  })

  it('el número del comité se juega tal cual: no necesita que los % calcen; la pareja sin número, sí', () => {
    // `handicapsDeEquipoDelComite` no usa la configuración (18 hoyos o copa de 9: el número tal cual). Lo necesita el
    // trío de un scramble de parejas con % personalizados de pareja (trio-de-parejas.ts, Juanjo 18-dic).
    const incalculable = { size: 2, formation_mode: 'manual', handicap: { modo: 'personalizado', porcentajes: [1, 2, 3] } }
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, 4), incalculable, { holeCount: 9 })).toBeNull()
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), incalculable, { holeCount: 9 })).toBe(
      'El equipo "Pareja 2" tiene 2 jugadores y el hándicap personalizado está definido para 3. Ajusta los porcentajes o el equipo antes de iniciar.',
    )
  })

  it('a 18 hoyos: 19 vale, 37 no', () => {
    expect(motivoHandicapDelComite(parejas(19, null), 18)).toBeNull()
    expect(motivoHandicapDelComite(parejas(37, 4), 18)).toBe('El hándicap del comité de "Pareja 1" va de 0 a 36, sin decimales.')
    expect(motivoHandicapDelComite(parejas(7.5, 4), 18)).toBe('El hándicap del comité de "Pareja 1" va de 0 a 36, sin decimales.')
  })

  it('0 es un hándicap válido (pareja scratch)', () => {
    expect(motivoHandicapDelComite(parejas(0, 0), 18)).toBeNull()
  })

  it('best ball no tiene hándicap de equipo: el número del comité no cuenta', () => {
    expect(motivoParaNoIniciar('best_ball', cuatro, parejas(7, null), null, { holeCount: 9 })).toBeNull()
  })

  it('copa de 9 hoyos (excepción Juanjo 8-dic): el número va a los 9 que se juegan, de 0 a 18', () => {
    expect(motivoHandicapDelComite(parejas(18, 0), 9)).toBeNull()
    expect(motivoHandicapDelComite(parejas(19, 4), 9)).toBe('El hándicap del comité de "Pareja 1" va de 0 a 18, sin decimales.')
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(19, null), null, { holeCount: 9, hcpCalcMode: 'whs' }))
      .toBe('El hándicap del comité de "Pareja 1" va de 0 a 18, sin decimales.')
    // El mismo 19 en un torneo de 18 hoyos vale.
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(19, null), null, { holeCount: 18, hcpCalcMode: 'whs' })).toBeNull()
  })

  it('copa de 9 hoyos sin WHS: la pareja sin número del comité no inicia; con número se juega tal cual (un solo criterio)', () => {
    const falta = (nombres: string) =>
      `Este torneo de 9 hoyos no calcula el hándicap con WHS: la app no puede sacar el de los 9 hoyos de ${nombres}. Escribe su hándicap del comité para iniciarlo.`
    for (const modo of ['raw', 'legacy', null]) {
      // Sin ratings de 9 no hay hándicap de pareja calculado: se nombra a la que le falta el del comité.
      expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), null, { holeCount: 9, hcpCalcMode: modo })).toBe(falta('"Pareja 2"'))
      expect(motivoParaNoIniciar('foursome', cuatro, parejas(null, null), null, { holeCount: 9, hcpCalcMode: modo }))
        .toBe(falta('"Pareja 1", "Pareja 2"'))
      // Todas con número del comité: se juega ese número en cualquier modo (`handicapsDeEquipoDelComite`), inicia.
      expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, 0), null, { holeCount: 9, hcpCalcMode: modo })).toBeNull()
      // ...y el número sigue validándose en la escala de 9.
      expect(motivoParaNoIniciar('scramble', cuatro, parejas(19, 4), null, { holeCount: 9, hcpCalcMode: modo }))
        .toBe('El hándicap del comité de "Pareja 1" va de 0 a 18, sin decimales.')
      // 18 hoyos: sin cambios, el número se juega tal cual en cualquier modo.
      expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), null, { holeCount: 18, hcpCalcMode: modo })).toBeNull()
    }
    // Un grupo vacío no pide número.
    const conVacio = [...parejas(7, 3), grupo('Pareja 3', [], { handicap_comite: null })]
    expect(motivoParaNoIniciar('scramble', cuatro, conVacio, null, { holeCount: 9, hcpCalcMode: 'raw' })).toBeNull()
    // Modo no leído: no se bloquea por esto.
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), null, { holeCount: 9 })).toBeNull()
  })

  it('copa de 9 hoyos con WHS: el número del comité se juega tal cual (no hay ajuste que frenar)', () => {
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), null, { holeCount: 9, hcpCalcMode: 'whs' })).toBeNull()
    const cero = { size: 2, formation_mode: 'manual', handicap: { modo: 'personalizado', porcentajes: [0, 0] } }
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), cero, { holeCount: 9, hcpCalcMode: 'whs' })).toBeNull()
  })

  it('handicapDeEquipoDependeDeLosJugadores: solo un personalizado en 0 % no depende', () => {
    const depende = handicapDeEquipoDependeDeLosJugadores
    expect(depende('scramble', null)).toBe(true)
    expect(depende('scramble', { modo: 'oficial' })).toBe(true)
    expect(depende('scramble', { modo: 'personalizado', porcentajes: [0, 10] })).toBe(true)
    expect(depende('scramble', { modo: 'personalizado', porcentajes: [0, 0] })).toBe(false)
    expect(depende('foursome', { modo: 'personalizado', porcentaje_suma: 50 })).toBe(true)
    expect(depende('foursome', { modo: 'personalizado', porcentaje_suma: 0 })).toBe(false)
    // Mira la llave del formato, como el cálculo: una llave sobrante no engaña.
    const ambas = (porcentajes: number[], porcentaje_suma: number) =>
      ({ modo: 'personalizado', porcentajes, porcentaje_suma }) as unknown as Parameters<typeof depende>[1]
    expect(depende('foursome', ambas([35, 15], 0))).toBe(false)
    expect(depende('foursome', ambas([0, 0], 50))).toBe(true)
    expect(depende('scramble', ambas([0, 0], 50))).toBe(false)
  })

  it('configuración de equipo incalculable con número del comité: dice el motivo real, no el del 0 %', () => {
    const vacia = { size: 2, formation_mode: 'manual', handicap: { modo: 'personalizado', porcentajes: [] } }
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), vacia, { holeCount: 9, hcpCalcMode: 'whs' }))
      .not.toMatch(/0 %/)
    expect(motivoParaNoIniciar('scramble', cuatro, parejas(7, null), vacia, { holeCount: 9, hcpCalcMode: 'whs' })).not.toBeNull()
  })
})

describe('motivoAnotadores — todo o nada; organizador o aprobado con cuenta', () => {
  const aprobados = [jugador('a'), jugador('b'), jugador('c'), jugador('invitado', null)]

  it('ningún grupo con anotador: inicia como siempre (cada jugador anota su fila)', () => {
    expect(motivoAnotadores(aprobados, [grupo('M1', ['a', 'b'])], 'org')).toBeNull()
  })

  it('un grupo con anotador y otro sin: no inicia', () => {
    const grupos = [grupo('M1', ['a', 'b'], { anotador_user_id: 'u-a' }), grupo('M2', ['c', 'invitado'])]
    expect(motivoAnotadores(aprobados, grupos, 'org')).toBe('Falta el anotador de "M2". Si un grupo tiene anotador, todos lo tienen.')
  })

  it('el anotador de una salida anota los dos matches: el mismo usuario en dos grupos es válido', () => {
    const T = '2026-12-12T11:00:00.000Z'
    const grupos = [grupo('M1', ['a', 'b'], { anotador_user_id: 'u-a', tee_time: T }), grupo('M2', ['c', 'invitado'], { anotador_user_id: 'u-a', tee_time: T })]
    expect(motivoAnotadores(aprobados, grupos, 'org')).toBeNull()
    // Sin hora cada grupo es su propia salida: el jugador de M1 no anota M2.
    const sinHora = grupos.map(({ tee_time: _t, ...g }) => g)
    expect(motivoAnotadores(aprobados, sinHora, 'org')).toBe('El anotador de "M2" no sale con ese grupo. Elige a alguien de su salida.')
  })

  it('el organizador puede anotar', () => {
    expect(motivoAnotadores(aprobados, [grupo('M1', ['a', 'b'], { anotador_user_id: 'org' })], 'org')).toBeNull()
  })

  it('un anotador que no juega el torneo (un padre, un caddie, el jugador inscrito sin su cuenta) anota cualquier grupo', () => {
    // Inbox Juanjo 09-dic: «se tiene que poder asignar a un usuario con cuenta». La FK a profiles garantiza que existe.
    expect(motivoAnotadores(aprobados, [grupo('M1', ['a', 'b'], { anotador_user_id: 'u-otro' })], 'org')).toBeNull()
  })
})

describe('tarjeta del grupo: hoyo de salida y anotador', () => {
  it('sale por el 10 solo si el torneo dice 10 y puede salir por ahí; cualquier otra cosa sale por el 1', () => {
    expect(hoyoDeSalidaEfectivo(10, 9, 'scramble')).toBe(10)
    expect(hoyoDeSalidaEfectivo(10, 9, 'foursome')).toBe(10)
    expect(hoyoDeSalidaEfectivo(1, 9, 'scramble')).toBe(1)
    expect(hoyoDeSalidaEfectivo(null, 9, 'scramble')).toBe(1)
    expect(hoyoDeSalidaEfectivo(undefined, 9, 'scramble')).toBe(1)
    expect(hoyoDeSalidaEfectivo(5, 9, 'scramble')).toBe(1)
    // Un 10 que el inicio nunca armaría por el 10: los lectores tampoco lo creen.
    expect(hoyoDeSalidaEfectivo(10, 18, 'scramble')).toBe(1)
    expect(hoyoDeSalidaEfectivo(10, 9, 'stroke_play')).toBe(1)
    expect(hoyoDeSalidaEfectivo(10, 9, 'best_ball')).toBe(1)
  })

  it('con anotador la tarjeta queda en admin_mode a su nombre (regla de anotaLaRonda)', () => {
    expect(anotacionDeLaTarjeta('u-a')).toEqual({ admin_mode: true, admin_user_id: 'u-a' })
    expect(anotacionDeLaTarjeta(null)).toEqual({ admin_mode: false, admin_user_id: null })
  })
})

// ── materializeGroupScorecard con una base en memoria ─────────────────────────────────────────────────────────
interface Op { kind: string; table: string; payload?: unknown }
function fakeDb() {
  const ops: Op[] = []
  let seq = 0
  const ok = (data: unknown) => Promise.resolve({ data, error: null })
  const client = {
    from(table: string) {
      return {
        insert(payload: unknown) {
          ops.push({ kind: 'insert', table, payload })
          const r = { data: { id: `${table}-${++seq}` }, error: null }
          return Object.assign(Promise.resolve(r), { select: () => ({ single: () => Promise.resolve(r) }) })
        },
        update(payload: unknown) {
          ops.push({ kind: 'update', table, payload })
          const chain = { eq: () => chain, is: () => chain, in: () => chain, select: () => ok([{ id: 'x' }]), then: (r: (v: unknown) => unknown) => ok(null).then(r) }
          return chain
        },
        delete() {
          ops.push({ kind: 'delete', table })
          const chain = { eq: () => chain, in: () => chain, then: (r: (v: unknown) => unknown) => ok(null).then(r) }
          return chain
        },
      }
    },
  }
  return { svc: client as unknown as SupabaseClient, ops }
}

const player = (id: string): StartPlayer => ({
  id,
  user_id: `u-${id}`,
  player_name: null,
  handicap_at_registration: 12,
  status: 'approved',
  tee_id: null,
  profiles: { name: `Jugador ${id}`, indice: 12 },
})
const startGroup = (ids: string[], extra: Partial<StartGroup> = {}): StartGroup => ({
  id: 'g1',
  name: 'Pareja 1',
  ronda_libre_id: null,
  players: ids.map((player_id, i) => ({ id: `gp${i}`, player_id })),
  ...extra,
})
const ronda9 = { courseId: 'c1', holeCount: 9, date: '2026-12-10' }
const contexto = {
  ctx: { mode: 'whs', tees: 'azul', course: { par_total: 72, slope_rating: 113, course_rating: 72 }, courseTees: [], hcpPct: 100, escala: { hoyos: 18 as const } },
  parTotal: 36,
  parDe18Hoyos: 72,
  holeCount: 9,
  hoyoInicio: 1 as const,
}
const insertado = (ops: Op[], table: string) =>
  ops.find((o) => o.kind === 'insert' && o.table === table)?.payload as Record<string, unknown> | undefined

describe('materializeGroupScorecard — LB Open', () => {
  it('Padre-Hijo: sale por el 10, la anota el anotador; la pareja muestra y juega el número del comité, el de sus 9 hoyos', async () => {
    const db = fakeDb()
    const res = await materializeGroupScorecard(db.svc, {
      tournament: { format: 'scramble', formato_juego: 'scramble', modo_juego: 'neto', tees: 'azul', course_name: 'Los Leones', courses: null, hcp_calc_mode: 'whs', hcp_pct: null, hoyo_inicio: 10 },
      group: startGroup(['p', 'h'], { handicap_comite: 7, anotador_user_id: 'u-otro-padre' }),
      players: [player('p'), player('h')],
      ronda1: ronda9,
      creatorId: 'org',
      hcpEquipos: contexto,
    })
    expect(res.ok).toBe(true)
    expect(insertado(db.ops, 'rondas_libres')).toMatchObject({ hoyo_inicio: 10, holes: 9, admin_mode: true, admin_user_id: 'u-otro-padre' })
    // Copa de 9 (excepción Juanjo 8-dic): el comité escribe el de los 9 que se juegan y se juega tal cual.
    expect(insertado(db.ops, 'ronda_equipos')).toMatchObject({ handicap_equipo: 7, handicap_equipo_juego: 7, handicap_origen: 'comite' })
  })

  it('sin hándicap del comité: el equipo se calcula como siempre (origen calculado)', async () => {
    const db = fakeDb()
    await materializeGroupScorecard(db.svc, {
      tournament: { format: 'scramble', formato_juego: 'scramble', modo_juego: 'neto', tees: 'azul', course_name: 'Los Leones', courses: null, hcp_calc_mode: 'whs', hcp_pct: null, hoyo_inicio: 1 },
      group: startGroup(['p', 'h']),
      players: [player('p'), player('h')],
      ronda1: ronda9,
      creatorId: 'org',
      hcpEquipos: contexto,
    })
    const equipo = insertado(db.ops, 'ronda_equipos')!
    expect(equipo.handicap_origen).toBe('calculado')
    expect(equipo.handicap_equipo).not.toBeNull()
    expect(insertado(db.ops, 'rondas_libres')).toMatchObject({ hoyo_inicio: 1, admin_mode: false, admin_user_id: null })
  })

  it('hándicap del comité fuera de rango (más de 36): no arma el equipo y deshace la ronda', async () => {
    const db = fakeDb()
    const res = await materializeGroupScorecard(db.svc, {
      tournament: { format: 'scramble', formato_juego: 'scramble', modo_juego: 'neto', tees: 'azul', course_name: 'Los Leones', courses: null, hcp_calc_mode: 'whs', hcp_pct: null, hoyo_inicio: 1 },
      group: startGroup(['p', 'h'], { handicap_comite: 37 }),
      players: [player('p'), player('h')],
      ronda1: ronda9,
      creatorId: 'org',
      hcpEquipos: contexto,
    })
    expect(res.ok).toBe(false)
    expect(insertado(db.ops, 'ronda_equipos')).toBeUndefined()
    expect(db.ops.some((o) => o.kind === 'delete' && o.table === 'rondas_libres')).toBe(true)
  })

  it('Ryder: match de 2 por el 1 con el anotador de la salida', async () => {
    const db = fakeDb()
    await materializeGroupScorecard(db.svc, {
      tournament: { format: 'match_play', formato_juego: 'match_play', modo_juego: 'neto', tees: 'azul', course_name: 'Los Leones', courses: null, hcp_calc_mode: 'whs', hcp_pct: null, hoyo_inicio: 1 },
      group: startGroup(['j', 's'], { anotador_user_id: 'u-j' }),
      players: [player('j'), player('s')],
      ronda1: ronda9,
      creatorId: 'org',
    })
    expect(insertado(db.ops, 'rondas_libres')).toMatchObject({ formato_juego: 'match_play', hoyo_inicio: 1, admin_mode: true, admin_user_id: 'u-j' })
  })
})

describe('motivoHoyoDeSalida — por el 10 solo un 9 hoyos de bola compartida (PR3 LB Open)', () => {
  const dos = [jugador('a'), jugador('b')]
  const grupos = [grupo('G1', ['a', 'b'])]

  it('sale por el 1 o sin el dato: inicia', () => {
    expect(motivoHoyoDeSalida(1)).toBeNull()
    expect(motivoHoyoDeSalida(null)).toBeNull()
    expect(motivoHoyoDeSalida(undefined)).toBeNull()
    expect(motivoParaNoIniciar('stroke_play', dos, grupos, undefined, { hoyoInicio: 1 })).toBeNull()
  })

  it('scramble o foursome de 9 hoyos por el 10: el hoyo de salida no frena (el Padre-Hijo)', () => {
    expect(motivoHoyoDeSalida(10, 9, 'scramble')).toBeNull()
    expect(motivoHoyoDeSalida(10, 9, 'foursome')).toBeNull()
  })

  it('por el 10 en 18 hoyos, en individual, mejor bola o match play: no inicia y dice qué cambiar', () => {
    const motivo = 'Por ahora solo un torneo de 9 hoyos en scramble o foursome puede salir por el hoyo 10 (este está configurado para salir por el 10). Cambia el hoyo de salida a 1 para iniciarlo.'
    expect(motivoHoyoDeSalida(10, 18, 'scramble')).toBe(motivo)
    expect(motivoHoyoDeSalida(10, null, 'scramble')).toBe(motivo)
    for (const f of ['stroke_play', 'stableford', 'best_ball', 'match_play']) expect(motivoHoyoDeSalida(10, 9, f)).toBe(motivo)
    expect(motivoParaNoIniciar('stroke_play', dos, grupos, undefined, { hoyoInicio: 10, holeCount: 9 })).toBe(motivo)
    expect(motivoParaNoIniciar('scramble', dos, grupos, undefined, { hoyoInicio: 10, holeCount: 18 })).toBe(motivo)
  })
})

describe('inicio: el comité cambia un grupo o el hoyo de salida mientras se arma (revisión Fable #933, P2-2)', () => {
  const usado = { id: 'g1', handicap_comite: 7, anotador_user_id: 'u-a' }

  it('mismos valores (null y ausente cuentan igual): no cambió', () => {
    expect(gruposDelComiteCambiaron([usado], [{ ...usado }])).toBe(false)
    expect(gruposDelComiteCambiaron([{ id: 'g2' }], [{ id: 'g2', handicap_comite: null, anotador_user_id: null }])).toBe(false)
  })

  it('otro hándicap u otro anotador: cambió', () => {
    expect(gruposDelComiteCambiaron([usado], [{ ...usado, handicap_comite: 8 }])).toBe(true)
    expect(gruposDelComiteCambiaron([usado], [{ ...usado, anotador_user_id: 'u-b' }])).toBe(true)
    expect(gruposDelComiteCambiaron([usado], [{ ...usado, handicap_comite: null }])).toBe(true)
  })

  it('un grupo que ya no está no es un cambio del comité (lo frena gruposSinTarjeta si dejó gente sin tarjeta)', () => {
    expect(gruposDelComiteCambiaron([usado], [])).toBe(false)
  })

  const svcCon = (resp: { data: unknown; error: unknown }) =>
    ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => resp }) }) }) }) as unknown as SupabaseClient

  // Lo que se usó para armar las tarjetas: Padre-Hijo scramble de 9 por el 10.
  const scramble9 = { hoyo_inicio: 10, format: 'scramble', formato_juego: 'scramble', hcp_pct: 100, modo_juego: 'neto' }
  const releido = (cambios: Record<string, unknown>) =>
    svcCon({ data: { ...scramble9, hole_count: 9, course_id: 'c', date_start: '2026-12-10', ...cambios }, error: null })

  it('hoyo de salida releído: igual, distinto o error de lectura', async () => {
    const porEl1 = { hoyo_inicio: 1, format: 'stroke_play', formato_juego: null, course_id: 'c', hcp_pct: 100, modo_juego: 'neto' }
    expect(await rondaDeSalidaCambioAlIniciar(svcCon({ data: { ...porEl1, hole_count: 18 }, error: null }), 't', porEl1, { holeCount: 18, courseId: 'c' })).toBe(false)
    expect(await rondaDeSalidaCambioAlIniciar(svcCon({ data: { ...porEl1, hoyo_inicio: null, hole_count: 18 }, error: null }), 't', porEl1, { holeCount: 18, courseId: 'c' })).toBe(false)
    expect(await rondaDeSalidaCambioAlIniciar(releido({}), 't', scramble9, { holeCount: 9, courseId: 'c' })).toBe(false)
    expect(await rondaDeSalidaCambioAlIniciar(releido({ hoyo_inicio: 1 }), 't', scramble9, { holeCount: 9, courseId: 'c' })).toBe(true)
    expect(await rondaDeSalidaCambioAlIniciar(svcCon({ data: null, error: new Error('x') }), 't', scramble9, { holeCount: 9, courseId: 'c' })).toBe('error')
  })

  it('el hoyo_inicio crudo sigue en 10 pero el efectivo pasó al 1: cambió (P2-2 de #934)', async () => {
    // De 9 a 18 hoyos: un 18 sale siempre por el 1; la tarjeta armada por el 10 quedaría mal.
    expect(await rondaDeSalidaCambioAlIniciar(releido({ hole_count: 18 }), 't', scramble9, { holeCount: 9, courseId: 'c' })).toBe(true)
    // De scramble a stroke play: un individual no sale por el 10.
    expect(await rondaDeSalidaCambioAlIniciar(releido({ format: 'stroke_play', formato_juego: 'stroke_play' }), 't', scramble9, { holeCount: 9, courseId: 'c' })).toBe(true)
  })

  it('mismo hoyo de salida pero cambiaron los hoyos o el formato: cambió (relectura completa)', async () => {
    const usado18 = { hoyo_inicio: 1, format: 'stroke_play', formato_juego: 'stroke_play', hcp_pct: 100, modo_juego: 'neto' }
    // 18 → 9 en stroke play: sale por el 1 antes y después, pero las tarjetas quedarían a 18.
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...usado18, hole_count: 9 }), 't', usado18, { holeCount: 18, courseId: 'c' })).toBe(true)
    // Stroke play → stableford a 18: mismo hoyo, mismos hoyos, otro formato.
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...usado18, hole_count: 18, format: 'stableford', formato_juego: 'stableford' }), 't', usado18, { holeCount: 18, courseId: 'c' })).toBe(true)
  })

  it('otra cancha releída: cambió (otro par y otro SI)', async () => {
    expect(await rondaDeSalidaCambioAlIniciar(releido({ course_id: 'otra' }), 't', scramble9, { holeCount: 9, courseId: 'c' })).toBe(true)
  })

  it('formato_juego null contra el mismo formato escrito: no cambió (se compara el resuelto, no la columna)', async () => {
    const usadoNull = { hoyo_inicio: 10, format: 'scramble', formato_juego: null, hcp_pct: 100, modo_juego: 'neto' }
    expect(await rondaDeSalidaCambioAlIniciar(releido({}), 't', usadoNull, { holeCount: 9, courseId: 'c' })).toBe(false)
  })

  it('un 10 crudo que no cambia el efectivo (18 hoyos sale por el 1) no frena el inicio', async () => {
    const usado18 = { hoyo_inicio: 1, format: 'stroke_play', formato_juego: 'stroke_play', hcp_pct: 100, modo_juego: 'neto' }
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...usado18, hoyo_inicio: 10, hole_count: 18 }), 't', usado18, { holeCount: 18, courseId: 'c' })).toBe(false)
  })

  it('el hándicap de juego cambió mientras se armaban las tarjetas («Editar torneo» antes de iniciar): cambió', async () => {
    const usado = { hoyo_inicio: 1, format: 'stroke_play', formato_juego: 'stroke_play', hcp_pct: 100, modo_juego: 'neto' }
    const ronda = { holeCount: 18, courseId: 'c' }
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...usado, hole_count: 18, hcp_pct: 85 }), 't', usado, ronda)).toBe(true)
    // Solo cuenta el EFECTIVO: en gross el % guardado no juega, cambiarlo no frena el inicio.
    const gross = { ...usado, modo_juego: 'gross' }
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...gross, hole_count: 18, hcp_pct: 85 }), 't', gross, ronda)).toBe(false)
    // Neto → gross con el % en 85: la tarjeta armada al 85 quedaría mal.
    const neto85 = { ...usado, hcp_pct: 85 }
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...neto85, hole_count: 18, modo_juego: 'gross' }), 't', neto85, ronda)).toBe(true)
    expect(await rondaDeSalidaCambioAlIniciar(releido({ ...usado, hole_count: 18 }), 't', usado, ronda)).toBe(false)
  })

  // Revisión Fable PR 2b, P1-a: cada tarjeta enlazada (también las de un inicio anterior abortado) contra el % releído.
  it('una tarjeta enlazada con otro % que el torneo releído: tarjeta-vieja (no «cambió»: reintentar no la arregla); sin poder leerlas: error', async () => {
    const usado = { hoyo_inicio: 1, format: 'stroke_play', formato_juego: 'stroke_play', hcp_pct: 85, modo_juego: 'neto' }
    const ronda = { holeCount: 18, courseId: 'c' }
    const svc = (tarjetas: { data: unknown; error: unknown }) => ({
      from: (t: string) => t === 'rondas_libres'
        ? { select: () => ({ in: async () => tarjetas }) }
        : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ...usado, hole_count: 18, course_id: 'c', date_start: '2026-12-10' }, error: null }) }) }) },
    }) as unknown as SupabaseClient
    const ok = { data: [{ id: 'r1', hcp_pct: 85 }, { id: 'r2', hcp_pct: 85 }], error: null }
    expect(await rondaDeSalidaCambioAlIniciar(svc(ok), 't', usado, ronda, ['r1', 'r2'])).toBe(false)
    expect(await rondaDeSalidaCambioAlIniciar(svc({ data: [{ id: 'r1', hcp_pct: 85 }, { id: 'r2', hcp_pct: 100 }], error: null }), 't', usado, ronda, ['r1', 'r2'])).toBe('tarjeta-vieja')
    // null en la tarjeta se lee como 100 (`hcpPctDeRonda`, el mismo lector del leaderboard).
    expect(await rondaDeSalidaCambioAlIniciar(svc({ data: [{ id: 'r1', hcp_pct: null }], error: null }), 't', usado, ronda, ['r1'])).toBe('tarjeta-vieja')
    expect(await rondaDeSalidaCambioAlIniciar(svc({ data: null, error: new Error('x') }), 't', usado, ronda, ['r1'])).toBe('error')
    // Una tarjeta que no vuelve en la lectura tampoco se da por buena.
    expect(await rondaDeSalidaCambioAlIniciar(svc({ data: [{ id: 'r1', hcp_pct: 85 }], error: null }), 't', usado, ronda, ['r1', 'r2'])).toBe('error')
    // Sin tarjetas enlazadas no se lee nada.
    expect(await rondaDeSalidaCambioAlIniciar(svc({ data: null, error: new Error('no debió leerse') }), 't', usado, ronda, [])).toBe(false)
  })
})

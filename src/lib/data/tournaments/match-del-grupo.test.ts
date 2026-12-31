/**
 * `leerMatchDelGrupo` / `matchDelGrupoDesdeLaTarjeta`: la fuente única del match de un grupo para la copa y la llave.
 * Cadena real del motor (`buildMatchResult` → `calcularMatchPlay`) con los hoyos 1-9 de Los Leones.
 */
import { describe, it, expect, vi } from 'vitest'
import { LEONES_1_9 } from '@/golf/formats/__fixtures__/los-leones-1-9'

const tarjetas = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/data/ronda-libre', () => ({
  cargarRondaLibreEnVivo: vi.fn(async (_sb: unknown, codigo: string) => tarjetas.get(codigo) ?? { status: 'not_found' }),
}))

import { leerMatchDelGrupo, leerTarjetasDeLosGrupos, matchDelGrupoDesdeLaTarjeta, playerDeFilaDelGrupo, type TarjetaLeida } from './match-del-grupo'

const PAR = LEONES_1_9.map((h) => h.par)
const parMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.par]))
const siMap = Object.fromEntries(LEONES_1_9.map((h) => [h.numero, h.stroke_index]))
const golpes = (arr: readonly number[]) => Object.fromEntries(arr.map((v, i) => [String(i + 1), v]))
const conDelta = (d: Partial<Record<number, number>>) => PAR.map((p, i) => p + (d[i + 1] ?? 0))

function tarjeta(filas: Array<{ id: string; nombre: string; g: readonly number[] }>, estado = 'finalizada') {
  return {
    ronda: {
      id: 'r1', codigo: 'C1', holes: 9, hoyo_inicio: 1, formato_juego: 'match_play', modo_juego: 'neto', estado,
      ronda_libre_jugadores: filas.map((f) => ({ id: f.id, nombre: f.nombre, scores: golpes(f.g) })),
    },
    parMap, siMap, courseHcpMap: Object.fromEntries(filas.map((f) => [f.id, 0])),
  } as unknown as TarjetaLeida
}

/** Ana (fila fA) contra Bea (fB). */
const ENLACE = new Map([['fA', 'pAna'], ['fB', 'pBea']])
const AS = () => tarjeta([{ id: 'fA', nombre: 'Ana', g: conDelta({ 3: 1, 6: -1 }) }, { id: 'fB', nombre: 'Bea', g: PAR }])
/** Bea gana 5&4 en la tarjeta. */
const BEA_5_Y_4 = () => tarjeta([{ id: 'fA', nombre: 'Ana', g: conDelta({ 1: 1, 2: 1, 3: 1, 4: 1, 5: 1 }).slice(0, 5) }, { id: 'fB', nombre: 'Bea', g: PAR.slice(0, 5) }])

describe('matchDelGrupoDesdeLaTarjeta', () => {
  it('los dos jugadores en el orden de la tarjeta y el resultado del motor', () => {
    const m = matchDelGrupoDesdeLaTarjeta(BEA_5_Y_4(), ENLACE)
    expect(m).toMatchObject({
      filas: 2, esMatch: true, sinEnlace: [], tarjetaCerrada: true, estado: 'cerrado',
      a: { filaId: 'fA', playerId: 'pAna', nombre: 'Ana' }, b: { filaId: 'fB', playerId: 'pBea', nombre: 'Bea' },
    })
    expect(m.resultado).toMatchObject({ isFinished: true, winner: 'b', display: '5&4' })
  })

  it('tarjeta abierta con el match terminado: por cerrar', () => {
    const t = BEA_5_Y_4()
    t.ronda.estado = 'en_curso'
    expect(matchDelGrupoDesdeLaTarjeta(t, ENLACE)).toMatchObject({ tarjetaCerrada: false, estado: 'por_cerrar' })
  })

  it('AS al último hoyo con la tarjeta cerrada: lo que dicen los golpes (el desempate de una llave no se lee acá)', () => {
    const m = matchDelGrupoDesdeLaTarjeta(AS(), ENLACE)
    expect(m).toMatchObject({ estado: 'cerrado', tarjetaCerrada: true })
    expect(m.resultado).toMatchObject({ isFinished: true, winner: null })
  })

  it('tarjeta sin golpes: sin empezar', () => {
    const vacia = tarjeta([{ id: 'fA', nombre: 'Ana', g: [] }, { id: 'fB', nombre: 'Bea', g: [] }], 'en_curso')
    expect(matchDelGrupoDesdeLaTarjeta(vacia, ENLACE)).toMatchObject({ estado: 'sin_empezar' })
  })

  it('a mitad del match: en juego', () => {
    const t = tarjeta([{ id: 'fA', nombre: 'Ana', g: PAR.slice(0, 3) }, { id: 'fB', nombre: 'Bea', g: conDelta({ 1: 1 }).slice(0, 3) }], 'en_curso')
    expect(matchDelGrupoDesdeLaTarjeta(t, ENLACE)).toMatchObject({ estado: 'en_juego' })
  })

  it('una tarjeta de 1 fila o sin enlace: no es match; dice qué filas no tienen inscrito', () => {
    const sola = tarjeta([{ id: 'fA', nombre: 'Ana', g: PAR }])
    expect(matchDelGrupoDesdeLaTarjeta(sola, ENLACE)).toMatchObject({ filas: 1, esMatch: false, b: null, resultado: null })
    const sinEnlace = matchDelGrupoDesdeLaTarjeta(AS(), new Map([['fA', 'pAna']]))
    expect(sinEnlace.sinEnlace).toEqual([{ filaId: 'fB', playerId: null, nombre: 'Bea' }])
  })
})

describe('leerMatchDelGrupo', () => {
  it('lee la tarjeta por su código y arma el match', async () => {
    tarjetas.set('C1', { ...BEA_5_Y_4(), status: 'ok' })
    const m = await leerMatchDelGrupo({} as never, { codigo: 'C1', playerDeFila: ENLACE }, null)
    expect(m.resultado?.display).toBe('5&4')
  })
  it('pide la tarjeta fallando cerrado: una lectura del neto caída no arma un match con golpes mal repartidos', async () => {
    const { cargarRondaLibreEnVivo } = await import('@/lib/data/ronda-libre')
    tarjetas.set('C1', { ...BEA_5_Y_4(), status: 'ok' })
    await leerMatchDelGrupo({} as never, { codigo: 'C1', playerDeFila: ENLACE }, null)
    expect(vi.mocked(cargarRondaLibreEnVivo).mock.lastCall?.[3]).toEqual({ respuestaPublica: false, falloCerrado: true })
  })
  it('una tarjeta que no se pudo leer LANZA (nunca un match inventado)', async () => {
    await expect(leerMatchDelGrupo({} as never, { codigo: 'NO', playerDeFila: ENLACE }, null)).rejects.toThrow(/la tarjeta NO respondió not_found/)
  })
})

describe('playerDeFilaDelGrupo', () => {
  it('el enlace del inicio: solo los integrantes con fila', () => {
    expect(playerDeFilaDelGrupo({ tournament_group_players: [{ player_id: 'pAna', jugador_ronda_id: 'fA' }, { player_id: 'pBea', jugador_ronda_id: null }, { player_id: 'pCaro' }] }))
      .toEqual(new Map([['fA', 'pAna']]))
    expect(playerDeFilaDelGrupo({ tournament_group_players: null })).toEqual(new Map())
  })
})

describe('leerTarjetasDeLosGrupos', () => {
  type Err = { message: string } | null
  function db(grupos: unknown[], rondas: unknown[], errGrupos: Err = null, errRondas: Err = null) {
    return {
      from: (tabla: string) => ({
        select: () => ({ in: async () => (tabla === 'tournament_groups' ? { data: grupos, error: errGrupos } : { data: rondas, error: errRondas }) }),
      }),
    } as never
  }
  const G1 = { id: 'g1', ronda_libre_id: 'r1', tournament_group_players: [] }
  it('la tarjeta de cada grupo con su enlace; los grupos sin tarjeta no aparecen', async () => {
    const t = await leerTarjetasDeLosGrupos(db(
      [{ id: 'g1', ronda_libre_id: 'r1', tournament_group_players: [{ player_id: 'pAna', jugador_ronda_id: 'fA' }] }, { id: 'g2', ronda_libre_id: null, tournament_group_players: [] }],
      [{ id: 'r1', codigo: 'C1', estado: 'en_curso' }],
    ), ['g1', 'g2'])
    expect([...t.keys()]).toEqual(['g1'])
    expect(t.get('g1')).toEqual({ rondaId: 'r1', codigo: 'C1', estado: 'en_curso', playerDeFila: new Map([['fA', 'pAna']]) })
  })
  it('la lectura de los grupos que falla LANZA', async () => {
    await expect(leerTarjetasDeLosGrupos(db([], [], { message: 'caída grupos' }), ['g1'])).rejects.toThrow('caída grupos')
  })
  it('la lectura de las tarjetas que falla LANZA', async () => {
    await expect(leerTarjetasDeLosGrupos(db([G1], [], null, { message: 'caída rondas' }), ['g1'])).rejects.toThrow('caída rondas')
  })
  it('un grupo enlazado cuya tarjeta no vuelve LANZA (nunca «sin empezar» en silencio)', async () => {
    await expect(leerTarjetasDeLosGrupos(db([G1], []), ['g1'])).rejects.toThrow('la tarjeta del grupo g1 no se pudo leer')
  })
})

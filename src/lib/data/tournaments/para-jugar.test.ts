import { describe, it, expect } from 'vitest'
import { listaDeChequeoDeInicio } from './lista-de-chequeo-de-inicio'
import type { GrupoParaIniciar } from './motivo-para-no-iniciar'
import { avanceParaJugar, filasParaJugar, sePuedeIniciar, type EntradaParaJugar } from './para-jugar'

type Inscrito = {
  id: string; user_id: string | null; player_name: string; profiles: { name: string; indice: number | null } | null
  handicap_at_registration: number | null; status: string; category_id?: string | null
}
const jugador = (n: number, o: Partial<Inscrito> = {}): Inscrito => ({
  id: `j${n}`, user_id: `u${n}`, player_name: `Jugador ${n}`, profiles: { name: `Jugador ${n}`, indice: 10 },
  handicap_at_registration: 10, status: 'approved', category_id: n % 2 === 1 ? 'jr' : 'sr', ...o,
})
const categorias = [{ id: 'jr', name: 'Team Jr.' }, { id: 'sr', name: 'Team Sr.' }]
const match = (i: number, hora: string, o: Partial<GrupoParaIniciar> = {}): GrupoParaIniciar => ({
  name: `Match ${i}`, ronda_libre_id: null, tee_time: hora,
  players: [{ player_id: `j${2 * i - 1}` }, { player_id: `j${2 * i}` }], anotador_user_id: `u${2 * i - 1}`, ...o,
})
const HORAS = ['08:30', '08:40', '08:50', '09:00', '09:10', '09:20']

/** La LB Ryder Cup del mockup: Match Play neto, Front 9, Team Jr. contra Team Sr. */
function ryder(o: { inscritos: number; grupos: GrupoParaIniciar[]; abierta: boolean; quien?: 'jugadores' | 'comite'; sugeridos?: number; sinTee?: string[]; propuestos?: number }): EntradaParaJugar {
  const players = Array.from({ length: o.inscritos }, (_, i) => jugador(i + 1))
  const lista = listaDeChequeoDeInicio({ format: 'match_play', players, groups: o.grupos, torneo: { categorias } })
  const conJugadores = o.grupos.filter((g) => g.players.length > 0)
  return {
    lista, format: 'match_play', modo: 'neto', esMatch: true, esEquipo: false, nueve: 'Front 9 · Out',
    quienInscribe: o.quien ?? 'jugadores', inscripcionAbierta: o.abierta,
    equipos: [
      { nombre: 'Team Jr.', lado: 'a', jugadores: players.filter((p) => p.category_id === 'jr').length },
      { nombre: 'Team Sr.', lado: 'b', jugadores: players.filter((p) => p.category_id === 'sr').length },
    ],
    armados: conJugadores.length,
    horasDeSalida: conJugadores.map((g) => g.tee_time ?? '').filter(Boolean),
    primeraSalida: '08:30', intervaloMin: 10,
    teesSugeridos: o.sugeridos ?? 0, sinTee: o.sinTee ?? [], propuestos: o.propuestos ?? 0,
  }
}
const por = (f: ReturnType<typeof filasParaJugar>, clave: string) => f.find((x) => x.clave === clave)!

describe('pantalla 4: inscripción abierta, 8 de 12, sin matches', () => {
  const filas = filasParaJugar(ryder({ inscritos: 8, grupos: [], abierta: true }))

  it('cinco filas en el orden del mockup', () => {
    expect(filas.map((f) => f.titulo)).toEqual(['Torneo', 'Equipos', 'Salidas', 'Tees y HCP', 'Matches y anotadores'])
  })
  it('Torneo, Equipos y Salidas listos; Salidas sugerida', () => {
    expect(por(filas, 'torneo')).toMatchObject({ estado: 'listo', detalle: 'Match Play · Neto · Front 9' })
    expect(por(filas, 'equipos')).toMatchObject({ estado: 'listo', detalle: 'Team Jr. 4 · Team Sr. 4' })
    expect(por(filas, 'salidas')).toMatchObject({ estado: 'listo', sugerido: true, detalle: 'Desde 08:30, cada 10 min' })
  })
  it('tees y matches esperan el cierre', () => {
    expect(por(filas, 'tees_y_hcp')).toMatchObject({ estado: 'todavia_no', detalle: 'Se confirman al cerrar la inscripción' })
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'todavia_no', detalle: 'Se arman al cerrar la inscripción' })
  })
  it('3 de 5 y no se puede iniciar', () => {
    expect(avanceParaJugar(filas)).toEqual({ listas: 3, total: 5 })
    expect(sePuedeIniciar(filas)).toBe(false)
  })
})

describe('pantalla 8: cerrada, 12 de 12, 6 matches, falta el tee de Jugador 9', () => {
  const filas = filasParaJugar(ryder({ inscritos: 12, grupos: HORAS.map((h, i) => match(i + 1, h)), abierta: false, sinTee: ['Jugador 9'] }))

  it('salidas con su rango, sin «sugerido»', () => {
    expect(por(filas, 'salidas')).toMatchObject({ estado: 'listo', sugerido: false, detalle: '08:30 a 09:20' })
  })
  it('la fila de tees dice a quién le falta', () => {
    expect(por(filas, 'tees_y_hcp')).toMatchObject({ estado: 'falta', detalle: 'Falta el tee de Jugador 9' })
  })
  it('matches listos, cada uno con anotador; 4 de 5', () => {
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'listo', detalle: '6 matches, cada uno con anotador' })
    expect(avanceParaJugar(filas)).toEqual({ listas: 4, total: 5 })
  })
})

describe('pantalla 10: el comité inscribe, 9 tees sugeridos', () => {
  const filas = filasParaJugar(ryder({ inscritos: 12, grupos: [], abierta: false, quien: 'comite', sugeridos: 9 }))

  it('los tees se confirman con un número', () => {
    expect(por(filas, 'tees_y_hcp')).toMatchObject({ estado: 'por_confirmar', pendientes: 9, detalle: '9 tees sugeridos por confirmar' })
  })
  it('los matches esperan los tees', () => {
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'todavia_no', detalle: 'Se arman cuando confirmes los tees' })
  })
})

describe('todo listo', () => {
  it('se puede iniciar y las cinco filas están listas', () => {
    const filas = filasParaJugar(ryder({ inscritos: 12, grupos: HORAS.map((h, i) => match(i + 1, h)), abierta: false }))
    expect(sePuedeIniciar(filas)).toBe(true)
    expect(avanceParaJugar(filas)).toEqual({ listas: 5, total: 5 })
  })
  it('sin anotadores también se puede: cada jugador anota la suya', () => {
    const filas = filasParaJugar(ryder({ inscritos: 4, grupos: [match(1, '08:30', { anotador_user_id: null }), match(2, '08:40', { anotador_user_id: null })], abierta: false }))
    expect(sePuedeIniciar(filas)).toBe(true)
    expect(por(filas, 'matches_y_anotadores').detalle).toBe('2 matches; cada jugador anota su tarjeta')
  })
})

describe('un torneo individual no tiene fila de equipos', () => {
  it('stroke play de grupos: cuatro filas', () => {
    const players = Array.from({ length: 4 }, (_, i) => jugador(i + 1, { category_id: null }))
    const grupos: GrupoParaIniciar[] = [{ name: 'Grupo 1', ronda_libre_id: null, tee_time: '08:30', players: players.map((p) => ({ player_id: p.id })), anotador_user_id: 'u1' }]
    const filas = filasParaJugar({
      ...ryder({ inscritos: 0, grupos: [], abierta: false }),
      lista: listaDeChequeoDeInicio({ format: 'stroke_play', players, groups: grupos }),
      format: 'stroke_play', esMatch: false, equipos: null, armados: 1, horasDeSalida: ['08:30'],
    })
    expect(filas.map((f) => f.titulo)).toEqual(['Torneo', 'Salidas', 'Tees y HCP', 'Grupos y anotadores'])
    expect(por(filas, 'torneo').detalle).toBe('Stroke Play · Neto · Front 9')
    expect(por(filas, 'matches_y_anotadores').detalle).toBe('1 grupo, cada uno con anotador')
  })
})

describe('invariante: el panel bloquea exactamente lo que bloquea la ruta de inicio', () => {
  const casos: Array<[string, EntradaParaJugar]> = [
    ['sin inscritos', ryder({ inscritos: 0, grupos: [], abierta: true })],
    ['1 inscrito', ryder({ inscritos: 1, grupos: [], abierta: false })],
    ['abierta sin matches', ryder({ inscritos: 8, grupos: [], abierta: true })],
    ['un jugador sin match', ryder({ inscritos: 12, grupos: HORAS.slice(0, 5).map((h, i) => match(i + 1, h)), abierta: false })],
    ['match incompleto', ryder({ inscritos: 4, grupos: [match(1, '08:30'), { ...match(2, '08:40'), players: [{ player_id: 'j3' }] }], abierta: false })],
    ['dos del mismo equipo', ryder({ inscritos: 4, grupos: [{ ...match(1, '08:30'), players: [{ player_id: 'j1' }, { player_id: 'j3' }] }, { ...match(2, '08:40'), players: [{ player_id: 'j2' }, { player_id: 'j4' }] }], abierta: false })],
    ['falta un anotador', ryder({ inscritos: 4, grupos: [match(1, '08:30'), match(2, '08:40', { anotador_user_id: null })], abierta: false })],
    ['todo listo', ryder({ inscritos: 12, grupos: HORAS.map((h, i) => match(i + 1, h)), abierta: false })],
  ]
  it.each(casos)('%s', (_, entrada) => {
    const filas = filasParaJugar(entrada)
    expect(sePuedeIniciar(filas)).toBe(entrada.lista.motivo === null)
    // Lo que bloquea se ve: una fila que bloquea nunca se pinta como lista.
    for (const f of filas) if (f.bloquea) expect(f.estado).not.toBe('listo')
  })
})

describe('falta armar', () => {
  it('un jugador sin match se nombra', () => {
    const filas = filasParaJugar(ryder({ inscritos: 12, grupos: HORAS.slice(0, 5).map((h, i) => match(i + 1, h)).concat([{ ...match(6, '09:20'), players: [{ player_id: 'j12' }] }]), abierta: false }))
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'falta', detalle: 'Falta el match de Jugador 11' })
  })
})

describe('sin jugadores', () => {
  it('abierta: la fila Torneo sigue lista y los matches esperan', () => {
    const filas = filasParaJugar(ryder({ inscritos: 0, grupos: [], abierta: true }))
    expect(por(filas, 'torneo').estado).toBe('listo')
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'todavia_no', bloquea: true })
  })
  it('cerrada con uno solo: los matches dicen que faltan jugadores', () => {
    const filas = filasParaJugar(ryder({ inscritos: 1, grupos: [], abierta: false }))
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'falta', detalle: 'Faltan jugadores (mínimo 2)' })
  })
})

describe('Salidas sin hora de primera salida', () => {
  const sinPropuesta = (grupos: GrupoParaIniciar[]) => filasParaJugar({ ...ryder({ inscritos: 12, grupos, abierta: false }), primeraSalida: null, intervaloMin: null })

  it('sin matches armados: se arman con los matches', () => {
    expect(por(sinPropuesta([]), 'salidas')).toMatchObject({ estado: 'todavia_no', bloquea: false, detalle: 'Se arman con los matches' })
  })
  it('con matches armados y sin horas: «Sin hora de salida», no bloquea ni contradice la fila de matches', () => {
    const filas = sinPropuesta([1, 2, 3, 4, 5, 6].map((i) => match(i, null as unknown as string)))
    expect(por(filas, 'salidas')).toMatchObject({ estado: 'todavia_no', bloquea: false, detalle: 'Sin hora de salida' })
    expect(por(filas, 'matches_y_anotadores').estado).toBe('listo')
  })
})

describe('revisión 17-dic', () => {
  const seis = () => [1, 2, 3, 4, 5, 6].map((i) => match(i, HORAS[i - 1]))

  it('inscripción abierta con matches armados: un jugador sin tee ya es «falta»', () => {
    const filas = filasParaJugar(ryder({ inscritos: 12, grupos: seis(), abierta: true, sinTee: ['Jugador 3'] }))
    expect(por(filas, 'tees_y_hcp')).toMatchObject({ estado: 'falta', detalle: 'Falta el tee de Jugador 3' })
  })

  it.each([['borrador', 'jugadores'], ['comité', 'comite']] as const)('%s sin inscritos: Tees y HCP «todavía no», nunca listo', (_, quien) => {
    const filas = filasParaJugar(ryder({ inscritos: 0, grupos: [], abierta: false, quien }))
    expect(por(filas, 'tees_y_hcp')).toMatchObject({ estado: 'todavia_no', detalle: 'Cuando haya inscritos' })
  })

  it('scramble de a 2: la unidad es la pareja (unidadDelGrupo)', () => {
    const players = Array.from({ length: 12 }, (_, i) => jugador(i + 1))
    const lista = listaDeChequeoDeInicio({ format: 'scramble', players, groups: [], teamConfig: { size: 2 } })
    const filas = filasParaJugar({ ...ryder({ inscritos: 12, grupos: [], abierta: false }), lista, format: 'scramble', esMatch: false, esEquipo: true, equipos: null, primeraSalida: null })
    expect(por(filas, 'matches_y_anotadores').titulo).toBe('Parejas y anotadores')
    expect(por(filas, 'salidas').detalle).toBe('Se arman con las parejas')
  })

  it('equipo sin team_config: la misma palabra que la hoja y la pestaña Grupos (pareja, por el default de 2)', () => {
    const players = Array.from({ length: 12 }, (_, i) => jugador(i + 1))
    const lista = listaDeChequeoDeInicio({ format: 'best_ball', players, groups: [], teamConfig: null })
    const filas = filasParaJugar({ ...ryder({ inscritos: 12, grupos: [], abierta: false }), lista, format: 'best_ball', esMatch: false, esEquipo: true, equipos: null, primeraSalida: null })
    expect(por(filas, 'matches_y_anotadores').titulo).toBe('Parejas y anotadores')
  })

  it('nada armado: «Falta armar los matches», sin lista de nombres', () => {
    const filas = filasParaJugar(ryder({ inscritos: 12, grupos: [], abierta: false }))
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({ estado: 'falta', detalle: 'Falta armar los matches' })
  })

  it('con matches armados y uno suelto, su nombre; con varios, cuántos', () => {
    const uno = [...[1, 2, 3, 4, 5].map((i) => match(i, HORAS[i - 1])), match(6, HORAS[5], { players: [{ player_id: 'j11' }] })]
    expect(por(filasParaJugar(ryder({ inscritos: 12, grupos: uno, abierta: false })), 'matches_y_anotadores').detalle).toBe('Falta el match de Jugador 12')
    expect(por(filasParaJugar(ryder({ inscritos: 12, grupos: seis().slice(0, 5), abierta: false })), 'matches_y_anotadores').detalle).toBe('Faltan 2 jugadores por ubicar')
  })
})

describe('pantalla 7: la app propone los matches al cierre', () => {
  it('nada armado y 6 matches propuestos: número dorado, «6 matches propuestos por confirmar», bloquea y abre la propuesta', () => {
    const filas = filasParaJugar(ryder({ inscritos: 12, grupos: [], abierta: false, propuestos: 6 }))
    expect(por(filas, 'matches_y_anotadores')).toMatchObject({
      estado: 'por_confirmar', pendientes: 6, detalle: '6 matches propuestos por confirmar', bloquea: true, donde: 'propuesta',
    })
    expect(sePuedeIniciar(filas)).toBe(false)
  })

  it('uno a medias: «1 match propuesto por confirmar»', () => {
    const uno = [...[1, 2, 3, 4, 5].map((i) => match(i, HORAS[i - 1])), match(6, '09:20', { players: [{ player_id: 'j11' }] })]
    const f = por(filasParaJugar(ryder({ inscritos: 12, grupos: uno, abierta: false, propuestos: 1 })), 'matches_y_anotadores')
    expect(f).toMatchObject({ estado: 'por_confirmar', pendientes: 1, detalle: '1 match propuesto por confirmar' })
  })

  it('con la inscripción abierta todavía no se propone', () => {
    const f = por(filasParaJugar(ryder({ inscritos: 8, grupos: [], abierta: true, propuestos: 4 })), 'matches_y_anotadores')
    expect(f).toMatchObject({ estado: 'todavia_no', detalle: 'Se arman al cerrar la inscripción' })
  })

  it('sin propuesta (nadie con equipo libre) sigue diciendo lo que falta', () => {
    const f = por(filasParaJugar(ryder({ inscritos: 12, grupos: [], abierta: false, propuestos: 0 })), 'matches_y_anotadores')
    expect(f).toMatchObject({ estado: 'falta', detalle: 'Falta armar los matches', donde: 'grupos' })
  })
})

import { describe, expect, it } from 'vitest'
import { huellaDeLaPropuesta, propuestaDeMatches, type JugadorParaArmar, type MatchExistente } from './armado-de-matches'

const horario = { inicio: '08:30', intervalo: 10, porSalida: 1 }
const j = (n: number, lado: 'A' | 'B', indice: number | null, userId: string | null = `u${n}`): JugadorParaArmar =>
  ({ id: `p${n}`, nombre: `Jugador ${n}`, lado, indice, userId })
const DIA = '2026-12-19'
const diaDe = () => DIA
const cuentas = (js: JugadorParaArmar[]) => new Map(js.map((x) => [x.id, x.userId]))

describe('propuestaDeMatches', () => {
  it('12 inscritos, 6 por lado y sin matches: 6 matches cruzados por índice, una salida cada 10 min, anota el del lado A', () => {
    const libres = [
      j(1, 'A', 9), j(3, 'A', 11), j(5, 'A', 6), j(7, 'A', 13), j(9, 'A', 2), j(11, 'A', 20),
      j(2, 'B', 5), j(4, 'B', 9), j(6, 'B', 15), j(8, 'B', 14), j(10, 'B', 1), j(12, 'B', 21),
    ]
    const p = propuestaDeMatches(libres, [], horario, 'org', cuentas(libres), diaDe)
    expect(p.matches.map((m) => m.hora)).toEqual(['08:30', '08:40', '08:50', '09:00', '09:10', '09:20'])
    expect(p.matches.map((m) => m.jugadores.map((x) => x.id))).toEqual([
      ['p9', 'p10'], ['p5', 'p2'], ['p1', 'p4'], ['p3', 'p8'], ['p7', 'p6'], ['p11', 'p12'],
    ])
    expect(p.matches.map((m) => m.nombre)).toEqual(['Match 1', 'Match 2', 'Match 3', 'Match 4', 'Match 5', 'Match 6'])
    expect(p.matches[0].anotadorUserId).toBe('u9')
    expect(p.sinRival).toEqual([])
  })

  it('sin cuenta en el lado A anota el del B; sin nadie con cuenta, sin anotador', () => {
    const libres = [j(1, 'A', 1, null), j(2, 'B', 2), j(3, 'A', 3, null), j(4, 'B', 4, null)]
    const p = propuestaDeMatches(libres, [], horario, 'org', cuentas(libres), diaDe)
    expect(p.matches.map((m) => m.anotadorUserId)).toEqual(['u2', null])
  })

  it('dos matches por salida: un solo anotador para los dos (el del primer match)', () => {
    const libres = [j(1, 'A', 1), j(2, 'B', 2), j(3, 'A', 3), j(4, 'B', 4)]
    const p = propuestaDeMatches(libres, [], { ...horario, porSalida: 2 }, 'org', cuentas(libres), diaDe)
    expect(p.matches.map((m) => m.hora)).toEqual(['08:30', '08:30'])
    expect(p.matches.map((m) => m.anotadorUserId)).toEqual(['u1', 'u1'])
  })

  it('un lado más largo: el que sobra queda solo y se avisa', () => {
    const libres = [j(1, 'A', 1), j(2, 'B', 2), j(3, 'A', 3)]
    const p = propuestaDeMatches(libres, [], horario, 'org', cuentas(libres), diaDe)
    expect(p.matches).toHaveLength(2)
    expect(p.matches[1].jugadores.map((x) => x.id)).toEqual(['p3'])
    expect(p.sinRival).toEqual([{ nombre: 'Jugador 3', match: 'Match 2' }])
  })

  it('completa el match a medias con su hora y su anotador, y los nuevos salen después de la última salida', () => {
    const existente: MatchExistente = {
      id: 'g1', nombre: 'Match 1', orden: 1, hora: '09:00', dia: DIA, anotadorUserId: 'u7',
      jugadores: [{ id: 'p7', nombre: 'Jugador 7', lado: 'B', userId: 'u7', aprobado: true, indice: 10 }],
    }
    const libres = [j(1, 'A', 9), j(3, 'A', 30), j(2, 'B', 31)]
    const p = propuestaDeMatches(libres, [existente], horario, 'org', new Map([...cuentas(libres), ['p7', 'u7']]), diaDe)
    expect(p.matches.map((m) => [m.nombre, m.hora, m.jugadores.map((x) => x.id), m.anotadorUserId])).toEqual([
      ['Match 1', '09:00', ['p1', 'p7'], 'u7'],
      ['Match 2', '09:10', ['p3', 'p2'], 'u3'],
    ])
  })

  it('nadie libre: no propone nada', () => {
    expect(propuestaDeMatches([], [], horario, 'org', new Map(), diaDe).matches).toEqual([])
  })

  it('las 08:30 de otro día son otra salida: cada una con su anotador (como `mismaSalida`)', () => {
    const medio = (id: string, dia: string, jug: { id: string; userId: string }, anotador: string | null): MatchExistente => ({
      id, nombre: id, orden: id === 'g1' ? 1 : 2, hora: '08:30', dia, anotadorUserId: anotador,
      jugadores: [{ id: jug.id, nombre: jug.id, lado: 'B', userId: jug.userId, aprobado: true, indice: 10 }],
    })
    const existentes = [medio('g1', DIA, { id: 'p7', userId: 'u7' }, 'u7'), medio('g2', '2026-12-20', { id: 'p8', userId: 'u8' }, null)]
    const libres = [j(1, 'A', 9), j(3, 'A', 10)]
    const p = propuestaDeMatches(libres, existentes, { ...horario, porSalida: 2 }, 'org', new Map([...cuentas(libres), ['p7', 'u7'], ['p8', 'u8']]), diaDe)
    expect(p.matches.find((m) => m.id === 'g1')?.anotadorUserId).toBe('u7')
    expect(p.matches.find((m) => m.id === 'g2')?.anotadorUserId).toMatch(/^u[13]$/)
  })

  it('la huella cambia si cambia un match, y no si se calcula de nuevo con lo mismo', () => {
    const libres = [j(1, 'A', 1), j(2, 'B', 2), j(3, 'A', 3), j(4, 'B', 4)]
    const a = huellaDeLaPropuesta(propuestaDeMatches(libres, [], horario, 'org', cuentas(libres), diaDe))
    expect(huellaDeLaPropuesta(propuestaDeMatches([...libres], [], horario, 'org', cuentas(libres), diaDe))).toBe(a)
    const otra = [j(1, 'A', 1), j(2, 'B', 2), j(3, 'A', 3), j(4, 'B', 4), j(5, 'A', 0), j(6, 'B', 0)]
    expect(huellaDeLaPropuesta(propuestaDeMatches(otra, [], horario, 'org', cuentas(otra), diaDe))).not.toBe(a)
  })
})

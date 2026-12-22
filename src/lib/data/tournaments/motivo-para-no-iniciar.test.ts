import { describe, it, expect } from 'vitest'
import {
  avisoSinIndice,
  jugadoresSinIndice,
  MOTIVO_VARIAS_RONDAS,
  motivoParaNoIniciar,
  sinIndiceNoVistos,
} from './motivo-para-no-iniciar'

const jugador = (
  id: string,
  handicap_at_registration: number | null,
  profiles: { name: string; indice: number | null } | null,
  player_name: string | null = null,
) => ({ id, handicap_at_registration, profiles, player_name })

describe('jugadoresSinIndice', () => {
  it('lista solo a los que no tienen índice en ninguna parte, con su nombre', () => {
    const aprobados = [
      jugador('p1', 12, { name: 'Ana', indice: 12 }),
      jugador('p2', null, { name: 'Beto', indice: 9.1 }), // perfil: lo completa el inicio
      jugador('p3', 0, null, 'Invitado Scratch'), // 0 tipeado: es un índice
      jugador('p4', null, null, 'Carla'), // invitado sin índice
      jugador('p5', null, { name: 'Diego', indice: null }), // cuenta sin índice
    ]
    expect(jugadoresSinIndice(aprobados, 'whs')).toEqual([
      { id: 'p4', nombre: 'Carla' },
      { id: 'p5', nombre: 'Diego' },
    ])
  })

  it('todos con índice → lista vacía', () => {
    expect(jugadoresSinIndice([jugador('p1', 5, null, 'Ana')], 'whs')).toEqual([])
  })

  it('raw: también avisa al que tiene índice en el perfil pero no hándicap inscrito', () => {
    const aprobados = [jugador('p2', null, { name: 'Beto', indice: 9.1 }), jugador('p3', 0, null, 'Scratch')]
    expect(jugadoresSinIndice(aprobados, 'raw')).toEqual([{ id: 'p2', nombre: 'Beto' }])
  })

  it('no cambia el motivo para no iniciar: sin índice NUNCA bloquea', () => {
    const aprobados = [jugador('p4', null, null, 'Carla'), jugador('p5', null, null, 'Diego')]
    const grupos = [{ name: 'G1', ronda_libre_id: null, players: [{ player_id: 'p4' }, { player_id: 'p5' }] }]
    expect(motivoParaNoIniciar('stroke_play', aprobados, grupos)).toBeNull()
  })
})

describe('avisoSinIndice', () => {
  const sin = [{ id: 'p4', nombre: 'Carla' }, { id: 'p5', nombre: 'Diego' }]

  it('WHS: dice "índice 0" (con índice 0 el hándicap de cancha puede no ser 0)', () => {
    expect(avisoSinIndice(sin, 'whs')).toBe(
      'Sin índice: Carla, Diego. Jugarán con índice 0. Corrígelos en la lista de jugadores.',
    )
  })

  it('raw: no afirma un número (la tarjeta toma el perfil, el board lo inscrito)', () => {
    // raw: la tarjeta toma el perfil y el board lo inscrito → no se afirma un número.
    expect(avisoSinIndice(sin, 'raw')).toBe(
      'Sin hándicap inscrito: Carla, Diego. Su neto puede salir mal. Corrígelos en la lista de jugadores.',
    )
  })

  it('uno solo: singular', () => {
    expect(avisoSinIndice([{ id: 'p4', nombre: 'Carla' }], 'whs')).toBe(
      'Sin índice: Carla. Jugará con índice 0. Corrígelo en la lista de jugadores.',
    )
  })

  it('nadie sin índice → sin aviso', () => {
    expect(avisoSinIndice([], 'whs')).toBeNull()
  })

  it('más de 5: lista corta', () => {
    const muchos = Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, nombre: `J${i}` }))
    expect(avisoSinIndice(muchos, 'whs')).toContain('J0, J1, J2, J3, J4 y 2 más.')
  })
})

describe('sinIndiceNoVistos', () => {
  const sin = [{ id: 'p4', nombre: 'Carla' }, { id: 'p5', nombre: 'Diego' }]
  it('devuelve los que faltan en lo visto', () => {
    expect(sinIndiceNoVistos(sin, ['p4'])).toEqual([{ id: 'p5', nombre: 'Diego' }])
  })
  it('todos vistos (o vistos de más) → vacío', () => {
    expect(sinIndiceNoVistos(sin, ['p5', 'p4', 'otro'])).toEqual([])
  })
})

describe('motivoParaNoIniciar — torneo de varias rondas', () => {
  const aprobados = [jugador('p1', 5, null, 'Ana'), jugador('p2', 9, null, 'Beto')]
  const grupos = [{ name: 'G1', ronda_libre_id: null, players: [{ player_id: 'p1' }, { player_id: 'p2' }] }]

  it('2 rondas → no se inicia (la tarjeta del grupo es solo de la ronda 1)', () => {
    expect(motivoParaNoIniciar('stroke_play', aprobados, grupos, undefined, { totalRounds: 2 })).toBe(MOTIVO_VARIAS_RONDAS)
  })

  it('1 ronda o sin el dato → sigue el resto de las reglas', () => {
    expect(motivoParaNoIniciar('stroke_play', aprobados, grupos, undefined, { totalRounds: 1 })).toBeNull()
    expect(motivoParaNoIniciar('stroke_play', aprobados, grupos, undefined, { totalRounds: null })).toBeNull()
  })
})

describe('motivoParaNoIniciar — tamaño de equipo fijado (team_config.size)', () => {
  const aprobadosDe = (ids: string[]) => ids.map((id) => ({ id, user_id: null, guest_name: id, handicap: 10, indice: 10 }))
  it('scramble de parejas con un grupo de 4 → no inicia y nombra el grupo (lo que también ve la ruta)', () => {
    const grupos = [
      { name: 'P1', ronda_libre_id: null, players: [{ player_id: 'a' }, { player_id: 'b' }] },
      { name: 'P2', ronda_libre_id: null, players: ['c', 'd', 'e', 'f'].map((player_id) => ({ player_id })) },
    ]
    expect(motivoParaNoIniciar('scramble', aprobadosDe(['a', 'b', 'c', 'd', 'e', 'f']) as never, grupos, { size: 2 })).toBe(
      '«P2» tiene 4 jugadores; cada equipo es de 2.',
    )
  })

  describe('trío en scramble de parejas: 7 inscritos = 2 parejas + 1 trío (Juanjo 18-dic)', () => {
    const siete = aprobadosDe(['1', '2', '3', '4', '5', '6', '7'])
    const equipos = (comiteDelTrio: number | null = null) => [
      { name: 'Equipo 1', ronda_libre_id: null, players: [{ player_id: '1' }, { player_id: '2' }] },
      { name: 'Equipo 2', ronda_libre_id: null, players: [{ player_id: '3' }, { player_id: '4' }] },
      { name: 'Equipo 3', ronda_libre_id: null, players: ['5', '6', '7'].map((player_id) => ({ player_id })), handicap_comite: comiteDelTrio },
    ]

    it('con el hándicap oficial inicia: el trío juega con 30/20/10', () => {
      expect(motivoParaNoIniciar('scramble', siete as never, equipos(), { size: 2, handicap: { modo: 'oficial' } })).toBeNull()
    })

    it('con % personalizados de pareja, el trío no inicia hasta que el comité fije su HCP', () => {
      const config = { size: 2, handicap: { modo: 'personalizado', porcentajes: [40, 10] } }
      expect(motivoParaNoIniciar('scramble', siete as never, equipos(), config)).toBe(
        '«Equipo 3» tiene 3 jugadores y los % de hándicap del torneo son para parejas: fija su HCP a mano para que juegue de a 3.',
      )
      expect(motivoParaNoIniciar('scramble', siete as never, equipos(5), config)).toBeNull()
    })

    it('un HCP a mano fuera de rango igual frena (el mismo tope que una pareja)', () => {
      expect(motivoParaNoIniciar('scramble', siete as never, equipos(40), { size: 2 })).toBe(
        'El hándicap del comité de "Equipo 3" va de 0 a 36, sin decimales.',
      )
    })

    it('dos tríos no: solo un equipo puede ser de 3', () => {
      const grupos = [
        { name: 'Equipo 1', ronda_libre_id: null, players: ['1', '2', '3'].map((player_id) => ({ player_id })) },
        { name: 'Equipo 2', ronda_libre_id: null, players: ['4', '5', '6'].map((player_id) => ({ player_id })) },
      ]
      expect(motivoParaNoIniciar('scramble', aprobadosDe(['1', '2', '3', '4', '5', '6']) as never, grupos, { size: 2 })).toBe(
        '«Equipo 2» tiene 3 jugadores; cada equipo es de 2 y solo uno puede ser de 3.',
      )
    })
  })
})

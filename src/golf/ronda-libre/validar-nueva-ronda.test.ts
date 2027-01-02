import { describe, it, expect } from 'vitest'
import { sinIndiceEnLaRonda, validarNuevaRonda, type RondaAValidar } from './validar-nueva-ronda'

function ronda(over: Partial<RondaAValidar> = {}): RondaAValidar {
  return {
    cancha: 'Club de Golf Lomas de La Dehesa',
    formato: 'stroke_play',
    modo: 'gross',
    jugadores: [{ nombre: 'Juanjo', indice: 12.4 }],
    equipos: [],
    ...over,
  }
}

const CUATRO = [
  { nombre: 'Juanjo', indice: 12.4 },
  { nombre: 'Nico', indice: 8.1 },
  { nombre: 'Pedro', indice: 20 },
  { nombre: 'Tomás', indice: 15.5 },
]

const DOS_EQUIPOS = [
  { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
  { nombre: 'Equipo 2', jugadorIndices: [2, 3] },
]

describe('cancha', () => {
  it('sin cancha no hay ronda', () => {
    expect(validarNuevaRonda(ronda({ cancha: '' }))?.titulo).toBe('Selecciona una cancha')
  })

  it('una cancha de puros espacios no cuenta', () => {
    expect(validarNuevaRonda(ronda({ cancha: '   ' }))?.titulo).toBe('Selecciona una cancha')
  })
})

describe('stroke play', () => {
  it('un jugador solo puede crear su ronda', () => {
    expect(validarNuevaRonda(ronda())).toBeNull()
  })

  it('no admite más jugadores de los que la API acepta', () => {
    const cinco = [...CUATRO, { nombre: 'Quinto', indice: 10 }]
    expect(validarNuevaRonda(ronda({ jugadores: cinco }))?.titulo).toBe('Demasiados jugadores')
  })
})

describe('match play', () => {
  it('con un solo jugador pide el rival', () => {
    const problema = validarNuevaRonda(ronda({ formato: 'match_play', modo: 'neto' }))
    expect(problema?.titulo).toContain('2 jugadores')
    expect(problema?.detalle).toContain('Agrega')
  })

  it('con tres jugadores pide sacar los de más', () => {
    const problema = validarNuevaRonda(
      ronda({ formato: 'match_play', modo: 'neto', jugadores: CUATRO.slice(0, 3) }),
    )
    expect(problema?.detalle).toContain('quita')
  })

  it('exactamente dos pasa', () => {
    expect(
      validarNuevaRonda(ronda({ formato: 'match_play', modo: 'neto', jugadores: CUATRO.slice(0, 2) })),
    ).toBeNull()
  })
})

describe('formatos por equipo', () => {
  // Un usuario real jugando scramble de a dos no pudo crear la ronda: la regla
  // exigía dos equipos (4 jugadores). Un equipo juega contra el par.
  it('un solo equipo de dos contra el par se puede crear', () => {
    expect(
      validarNuevaRonda(
        ronda({
          formato: 'scramble',
          jugadores: CUATRO.slice(0, 2),
          equipos: [{ nombre: 'Equipo 1', jugadorIndices: [0, 1] }],
        }),
      ),
    ).toBeNull()
  })

  it('un solo equipo de cuatro contra el par se puede crear en scramble y best ball', () => {
    for (const formato of ['scramble', 'best_ball'] as const) {
      expect(
        validarNuevaRonda(
          ronda({ formato, jugadores: CUATRO, equipos: [{ nombre: 'Equipo 1', jugadorIndices: [0, 1, 2, 3] }] }),
        ),
        formato,
      ).toBeNull()
    }
  })

  it('el creador solo no es un equipo: le falta el compañero', () => {
    const problema = validarNuevaRonda(
      ronda({ formato: 'scramble', jugadores: CUATRO.slice(0, 1), equipos: [{ nombre: 'Equipo 1', jugadorIndices: [0] }] }),
    )
    expect(problema?.titulo).toBe('Falta un compañero')
    expect(problema?.detalle).toContain('compañero')
  })

  it('tres jugadores en dos equipos dejan uno solo: equipos incompletos', () => {
    const problema = validarNuevaRonda(
      ronda({
        formato: 'best_ball',
        jugadores: CUATRO.slice(0, 3),
        equipos: [
          { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
          { nombre: 'Equipo 2', jugadorIndices: [2] },
        ],
      }),
    )
    expect(problema?.titulo).toBe('Equipos incompletos')
  })

  it('sin equipos armados no pasa aunque haya jugadores', () => {
    const problema = validarNuevaRonda(ronda({ formato: 'scramble', jugadores: CUATRO.slice(0, 2), equipos: [] }))
    expect(problema?.titulo).toBe('Equipos incompletos')
  })

  it('cuatro jugadores en dos equipos de dos pasa', () => {
    expect(
      validarNuevaRonda(ronda({ formato: 'best_ball', jugadores: CUATRO, equipos: DOS_EQUIPOS })),
    ).toBeNull()
  })

  it('un jugador sin equipo bloquea la creación', () => {
    const problema = validarNuevaRonda(
      ronda({
        formato: 'scramble',
        jugadores: CUATRO,
        equipos: [
          { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
          { nombre: 'Equipo 2', jugadorIndices: [2] },
        ],
      }),
    )
    expect(problema?.titulo).toBe('Equipos incompletos')
  })

  it('un equipo de uno bloquea aunque estén todos asignados', () => {
    const problema = validarNuevaRonda(
      ronda({
        formato: 'best_ball',
        jugadores: CUATRO,
        equipos: [
          { nombre: 'Equipo 1', jugadorIndices: [0, 1, 2] },
          { nombre: 'Equipo 2', jugadorIndices: [3] },
        ],
      }),
    )
    expect(problema?.titulo).toBe('Equipos incompletos')
  })

  it('foursome exige exactamente dos por equipo y lo dice', () => {
    const problema = validarNuevaRonda(
      ronda({
        formato: 'foursome',
        jugadores: CUATRO,
        equipos: [
          { nombre: 'Equipo 1', jugadorIndices: [0, 1, 2] },
          { nombre: 'Equipo 2', jugadorIndices: [3] },
        ],
      }),
    )
    expect(problema?.detalle).toContain('exactamente 2')
  })

  // El servidor indexa `insertedPlayers[idx]` con estas posiciones: la UI nunca
  // las arma mal (`equiposConIndices`), pero el POST es público para cualquier
  // sesión. Antes, `[0,0] + [1,1]` pasaba (tamaños 2, total 4) y dejaba a dos
  // jugadores sin equipo; un índice fuera de rango tiraba un 500 con la ronda ya
  // creada a medias.
  it('un jugador repetido en dos equipos bloquea aunque los tamaños cuadren', () => {
    const problema = validarNuevaRonda(
      ronda({
        formato: 'best_ball',
        jugadores: CUATRO,
        equipos: [
          { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
          { nombre: 'Equipo 2', jugadorIndices: [1, 2] },
        ],
      }),
    )
    expect(problema?.titulo).toBe('Equipos incompletos')
  })

  it('el mismo jugador dos veces en un equipo bloquea', () => {
    const problema = validarNuevaRonda(
      ronda({
        formato: 'scramble',
        jugadores: CUATRO,
        equipos: [
          { nombre: 'Equipo 1', jugadorIndices: [0, 0] },
          { nombre: 'Equipo 2', jugadorIndices: [1, 1] },
        ],
      }),
    )
    expect(problema?.titulo).toBe('Equipos incompletos')
  })

  it('una posición fuera de la lista de jugadores bloquea', () => {
    for (const fuera of [4, -1, 1.5]) {
      const problema = validarNuevaRonda(
        ronda({
          formato: 'best_ball',
          jugadores: CUATRO,
          equipos: [
            { nombre: 'Equipo 1', jugadorIndices: [0, 1] },
            { nombre: 'Equipo 2', jugadorIndices: [2, fuera] },
          ],
        }),
      )
      expect(problema?.titulo, `posición ${fuera}`).toBe('Equipos incompletos')
    }
  })
})

describe('sinIndiceEnLaRonda — quiénes van sin índice y qué les pasa', () => {
  const JUAN = { nombre: 'Juanjo', indice: 12.4 }
  const NICO = { nombre: 'Nico', indice: null }
  const PEDRO = { nombre: 'Pedro', indice: null }
  const sin = (formato: RondaAValidar['formato'] | 'skins' | 'personalizado', jugadores: RondaAValidar['jugadores'], modo: RondaAValidar['modo'] = 'neto') =>
    sinIndiceEnLaRonda({ formato: formato as RondaAValidar['formato'], modo, jugadores })

  it.each(['stroke_play', 'stableford'] as const)('%s Neto: con uno que tenga, los demás juegan en gross; sin nadie, falta uno', formato => {
    expect(sin(formato, [JUAN, NICO, PEDRO])).toEqual({ jugadores: [NICO, PEDRO], consecuencia: 'juegan-gross' })
    expect(sin(formato, [NICO, PEDRO])).toEqual({ jugadores: [NICO, PEDRO], consecuencia: 'falta-uno' })
  })

  it.each(['skins', 'personalizado', 'match_play', 'scramble', 'best_ball', 'foursome'] as const)(
    '%s Neto: falta el de cada uno, nunca «juega en gross»', formato => {
      expect(sin(formato, [JUAN, NICO])).toEqual({ jugadores: [NICO], consecuencia: 'faltan-todos' })
      expect(validarNuevaRonda(ronda({ formato: formato as RondaAValidar['formato'], modo: 'neto', jugadores: [JUAN, NICO],
        equipos: [{ nombre: 'Equipo 1', jugadorIndices: [0, 1] }] }))?.detalle).toBe('Falta el índice de Nico.')
    })

  it('nadie va sin índice: null (0 es un índice), en Gross y con equipos de club tampoco se pide', () => {
    expect(sin('match_play', [JUAN, { nombre: 'Scratch', indice: 0 }])).toBeNull()
    expect(sin('match_play', [NICO, PEDRO], 'gross')).toBeNull()
    expect(sinIndiceEnLaRonda({ formato: 'scramble', modo: 'neto', jugadores: [NICO], equiposDeClub: { equipos: [], holes: 18, quienAnota: null } })).toBeNull()
  })
})

describe('modo neto', () => {
  it.each(['stroke_play', 'stableford'] as const)('%s: basta que uno tenga índice; el que no tiene juega solo en gross', formato => {
    const con = (...indices: Array<number | null>) => validarNuevaRonda(ronda({
      modo: 'neto', formato, jugadores: indices.map((indice, i) => ({ nombre: `Jugador ${i}`, indice })),
    }))
    expect(con(12.4, null)).toBeNull()
    expect(con(null, null)?.titulo).toBe('Índice requerido')
    expect(con(null, null)?.detalle).toBe('Escribe el índice de al menos un jugador.')
  })

  it('match play exige índice de los dos: su hándicap decide el match', () => {
    const problema = validarNuevaRonda(
      ronda({
        modo: 'neto',
        formato: 'match_play',
        jugadores: [
          { nombre: 'Juanjo', indice: 12.4 },
          { nombre: 'Nico', indice: null },
        ],
      }),
    )
    expect(problema?.titulo).toBe('Índice requerido')
    expect(problema?.detalle).toContain('Nico')
    expect(problema?.detalle).not.toContain('Juanjo')
  })

  it('gross no pide índices a nadie', () => {
    expect(
      validarNuevaRonda(
        ronda({
          modo: 'gross',
          jugadores: [
            { nombre: 'Juanjo', indice: null },
            { nombre: 'Nico', indice: null },
          ],
        }),
      ),
    ).toBeNull()
  })

  it('un índice de 0 es un índice válido, no un faltante', () => {
    expect(
      validarNuevaRonda(ronda({ modo: 'neto', jugadores: [{ nombre: 'Scratch', indice: 0 }] })),
    ).toBeNull()
  })
})

describe('rango del índice', () => {
  it('frena un índice tipeado sin el punto, también en gross', () => {
    const problema = validarNuevaRonda(
      ronda({ jugadores: [{ nombre: 'Juanjo', indice: 12.4 }, { nombre: 'Nico', indice: 185 }] }),
    )
    expect(problema?.titulo).toBe('Índice fuera de rango')
    expect(problema?.detalle).toContain('Nico')
    expect(problema?.detalle).not.toContain('Juanjo')
  })

  it('acepta los extremos: plus 10 y 54', () => {
    expect(validarNuevaRonda(ronda({ jugadores: [{ nombre: 'Plus', indice: -10 }] }))).toBeNull()
    expect(validarNuevaRonda(ronda({ jugadores: [{ nombre: 'Tope', indice: 54 }] }))).toBeNull()
  })

  it('va antes que el índice faltante: primero se corrige lo tipeado', () => {
    const problema = validarNuevaRonda(
      ronda({ modo: 'neto', jugadores: [{ nombre: 'Juanjo', indice: 540 }, { nombre: 'Nico', indice: null }] }),
    )
    expect(problema?.titulo).toBe('Índice fuera de rango')
  })
})

describe('nombres', () => {
  it('un jugador sin nombre frena la ronda — la API valida min(1)', () => {
    const problema = validarNuevaRonda(ronda({ jugadores: [{ nombre: '', indice: 12 }] }))
    expect(problema?.titulo).toBe('Falta un nombre')
  })

  it('un nombre de puros espacios tampoco pasa', () => {
    expect(validarNuevaRonda(ronda({ jugadores: [{ nombre: '   ', indice: 12 }] }))?.titulo)
      .toBe('Falta un nombre')
  })
})

describe('orden de los problemas', () => {
  it('la cancha se reclama antes que los jugadores', () => {
    const problema = validarNuevaRonda(
      ronda({ cancha: '', formato: 'match_play', modo: 'neto', jugadores: [] }),
    )
    expect(problema?.titulo).toBe('Selecciona una cancha')
  })
})

describe('cuentas elegidas para los rivales', () => {
  const CREADOR = '11111111-1111-4111-8111-111111111111'
  const NICO = '22222222-2222-4222-8222-222222222222'
  const PEDRO = '33333333-3333-4333-8333-333333333333'

  it('rivales con cuentas distintas y otros sin cuenta: se puede crear', () => {
    expect(validarNuevaRonda(ronda({
      creadorId: CREADOR,
      jugadores: [
        { nombre: 'Juanjo', indice: 12.4 },
        { nombre: 'Nico', indice: 8.1, perfilId: NICO },
        { nombre: 'Pedro', indice: 20, perfilId: PEDRO },
        { nombre: 'Tomás', indice: 15.5, perfilId: null },
      ],
    }))).toBeNull()
  })

  it('la misma cuenta en dos rivales se frena', () => {
    const p = validarNuevaRonda(ronda({
      creadorId: CREADOR,
      jugadores: [
        { nombre: 'Juanjo', indice: 12.4 },
        { nombre: 'Nico', indice: 8.1, perfilId: NICO },
        { nombre: 'Nicolás', indice: 8.1, perfilId: NICO },
      ],
    }))
    expect(p?.titulo).toBe('Jugador repetido')
    expect(p?.detalle).toContain('Nicolás')
  })

  it('el creador no se puede elegir como rival', () => {
    const p = validarNuevaRonda(ronda({
      creadorId: CREADOR,
      jugadores: [
        { nombre: 'Juanjo', indice: 12.4 },
        { nombre: 'Juanjo 2', indice: 12.4, perfilId: CREADOR },
      ],
    }))
    expect(p?.titulo).toBe('Ya estás en la ronda')
  })
})

describe('esError: dato mal (rojo) vs falta completar (neutro)', () => {
  const esError = (r: RondaAValidar) => validarNuevaRonda(r)?.esError === true
  it.each([
    ['demasiados jugadores', ronda({ jugadores: [...CUATRO, { nombre: 'Quinto', indice: 10 }] })],
    ['match play con 3', ronda({ formato: 'match_play', modo: 'neto', jugadores: CUATRO.slice(0, 3) })],
    ['jugador repetido', ronda({ jugadores: [{ ...CUATRO[0], perfilId: 'p1' }, { ...CUATRO[1], perfilId: 'p1' }] })],
  ])('%s es error', (_, r) => { expect(esError(r)).toBe(true) })
  it.each([
    ['sin cancha', ronda({ cancha: '' })],
    ['match play con 1', ronda({ formato: 'match_play', modo: 'neto' })],
  ])('%s solo falta completar', (_, r) => {
    expect(validarNuevaRonda(r)).not.toBeNull()
    expect(esError(r)).toBe(false)
  })
})

describe('equipos de club (scramble rápido)', () => {
  const club = (over: Partial<RondaAValidar> = {}, clubOver: Partial<NonNullable<RondaAValidar['equiposDeClub']>> = {}) =>
    ronda({
      formato: 'scramble',
      modo: 'neto',
      // El índice del creador no cuenta en este modo: ni sin cargar frena el neto.
      jugadores: [{ nombre: 'Juanjo', indice: null }],
      equiposDeClub: {
        equipos: [{ nombre: 'Los Tigres', handicap: 8 }, { nombre: '', handicap: 12 }],
        holes: 18,
        quienAnota: 'uno',
        ...clubOver,
      },
      ...over,
    })
  const detalle = (r: RondaAValidar) => validarNuevaRonda(r)?.detalle

  it('neto con hándicap del club en cada equipo y quién anota elegido: se crea', () => {
    expect(validarNuevaRonda(club())).toBeNull()
  })

  it('un solo equipo no pregunta quién anota', () => {
    expect(validarNuevaRonda(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 0 }], quienAnota: null }))).toBeNull()
  })

  it('con 2 o más equipos hay que elegir quién anota', () => {
    expect(detalle(club({}, { quienAnota: null }))).toBe('Elige quién anota.')
  })

  it('neto sin hándicap se crea igual: se escribe en la ronda (bug 28-nov, el del club no se sabe al salir)', () => {
    expect(validarNuevaRonda(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 8 }, { nombre: '  ', handicap: null }] }))).toBeNull()
    expect(validarNuevaRonda(club({}, { equipos: [{ nombre: 'A', handicap: null }, { nombre: 'B', handicap: null }] }))).toBeNull()
  })

  it('neto: el que viene escrito igual se valida (null no tapa un 37 o un 8,5 del otro equipo)', () => {
    expect(detalle(club({}, { equipos: [{ nombre: 'A', handicap: null }, { nombre: 'Los Tigres', handicap: 37 }] })))
      .toBe('El hándicap de Los Tigres va de 0 a 36, sin decimales.')
    expect(detalle(club({}, { equipos: [{ nombre: 'A', handicap: null }, { nombre: 'Los Tigres', handicap: 8.5 }] })))
      .toBe('El hándicap de Los Tigres va de 0 a 36, sin decimales.')
  })

  it('hándicap decimal, negativo o sobre el tope: el rango depende de los hoyos', () => {
    const con = (handicap: number, holes: number) =>
      detalle(club({}, { holes, equipos: [{ nombre: 'Los Tigres', handicap }] , quienAnota: null }))
    expect(con(8.5, 18)).toBe('El hándicap de Los Tigres va de 0 a 36, sin decimales.')
    expect(con(-1, 18)).toBe('El hándicap de Los Tigres va de 0 a 36, sin decimales.')
    expect(con(37, 18)).toBe('El hándicap de Los Tigres va de 0 a 36, sin decimales.')
    expect(con(36, 18)).toBeUndefined()
    expect(con(19, 9)).toBe('El hándicap de Los Tigres va de 0 a 18, sin decimales.')
    expect(con(18, 9)).toBeUndefined()
  })

  it('gross no pide hándicap', () => {
    expect(validarNuevaRonda(club({ modo: 'gross' }, { equipos: [{ nombre: 'A', handicap: null }, { nombre: 'B', handicap: null }] }))).toBeNull()
  })

  it('dos equipos con el mismo nombre visible (sin distinguir mayúsculas ni el por defecto)', () => {
    expect(detalle(club({}, { equipos: [{ nombre: 'Los Tigres', handicap: 8 }, { nombre: 'los tigres ', handicap: 9 }] })))
      .toBe('Dos equipos se llaman igual. Cambia uno.')
    expect(detalle(club({}, { equipos: [{ nombre: 'Equipo 2', handicap: 8 }, { nombre: '', handicap: 9 }] })))
      .toBe('Dos equipos se llaman igual. Cambia uno.')
  })

  it('hasta 4 equipos y al menos uno', () => {
    const equipos = (n: number) => Array.from({ length: n }, (_, i) => ({ nombre: `E${i}`, handicap: 10 }))
    expect(validarNuevaRonda(club({}, { equipos: equipos(4) }))).toBeNull()
    expect(detalle(club({}, { equipos: equipos(5) }))).toBe('Este modo admite hasta 4 equipos.')
    expect(detalle(club({}, { equipos: [] }))).toBe('Agrega al menos un equipo.')
  })

  it('solo a 9 o 18 hoyos', () => {
    expect(validarNuevaRonda(club({}, { holes: 9 }))).toBeNull()
    expect(detalle(club({}, { holes: 27 }))).toBe('Este modo se juega a 9 o 18 hoyos.')
  })

  it('solo en scramble', () => {
    expect(validarNuevaRonda(club({ formato: 'foursome' }))?.titulo).toBe('Solo en Scramble')
    expect(validarNuevaRonda(club({ formato: 'best_ball' }))?.titulo).toBe('Solo en Scramble')
  })

  it('el creador es la única tarjeta: más jugadores se rechaza; sin su nombre, perfil cargando', () => {
    expect(validarNuevaRonda(club({ jugadores: CUATRO }))?.titulo).toBe('Sobran jugadores')
    expect(validarNuevaRonda(club({ jugadores: [{ nombre: ' ', indice: null }] }))?.titulo).toBe('Falta un nombre')
  })

  it('la cancha se pide igual que siempre', () => {
    expect(validarNuevaRonda(club({ cancha: '' }))?.titulo).toBe('Selecciona una cancha')
  })

  describe('mínimo de drives por jugador (lo elige el creador)', () => {
    const JUG = (p: string) => [`${p}1`, `${p}2`, `${p}3`, `${p}4`]
    const conDrives = (drivesMinimo: number | undefined, holes = 18) => club({}, {
      holes,
      anotarDrives: true,
      drivesMinimo,
      equipos: [{ nombre: 'Los Tigres', handicap: 8, driveJugadores: JUG('a') }, { nombre: 'Los Leones', handicap: 6, driveJugadores: JUG('b') }],
    })

    it('de 0 (sin mínimo) al tope de los hoyos: se crea; sin el campo, el de siempre (cliente viejo)', () => {
      for (const m of [0, 1, 4]) expect(validarNuevaRonda(conDrives(m))).toBeNull()
      expect(validarNuevaRonda(conDrives(2, 9))).toBeNull()
      expect(validarNuevaRonda(conDrives(undefined))).toBeNull()
    })

    it('sobre el tope, negativo o con decimales: error con el rango de esos hoyos', () => {
      expect(detalle(conDrives(5))).toBe('El mínimo de drives por jugador va de 0 a 4 en 18 hoyos.')
      expect(detalle(conDrives(3, 9))).toBe('El mínimo de drives por jugador va de 0 a 2 en 9 hoyos.')
      expect(validarNuevaRonda(conDrives(-1))?.esError).toBe(true)
      expect(validarNuevaRonda(conDrives(1.5))?.titulo).toBe('Mínimo de drives fuera de rango')
    })

    it('sin «Anotar drives» el mínimo no se mira', () => {
      expect(validarNuevaRonda(club({}, { drivesMinimo: 99 }))).toBeNull()
    })
  })
})

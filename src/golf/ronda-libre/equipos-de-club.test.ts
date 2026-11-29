import { describe, it, expect } from 'vitest'
import {
  conHandicapDeClubEnPantalla,
  llevaHandicapDeClub,
  MAX_EQUIPOS_DE_CLUB,
  adminModeDeEquiposDeClub,
  esHandicapDeClubValido,
  esHoyosDeEquiposDeClub,
  handicapDeClubMaximo,
  handicapsDeEquipoDeClub,
  esEquipoDeClub,
  admiteEquiposDeClub,
  integrantesQueSeMuestran,
  equipoQueJuega,
  vaSoloPorEstructura,
  faltaHandicapDeClub,
  equiposSinHandicapDeClub,
} from './equipos-de-club'

describe('equipos de club — reglas del modo', () => {
  it('hasta 4 equipos', () => {
    expect(MAX_EQUIPOS_DE_CLUB).toBe(4)
  })

  it('se juega a 9 o 18 hoyos, nunca a 27', () => {
    expect(esHoyosDeEquiposDeClub(9)).toBe(true)
    expect(esHoyosDeEquiposDeClub(18)).toBe(true)
    expect(esHoyosDeEquiposDeClub(27)).toBe(false)
    expect(esHoyosDeEquiposDeClub(0)).toBe(false)
  })

  it('el máximo es 36 en 18 hoyos y 18 en 9', () => {
    expect(handicapDeClubMaximo(18)).toBe(36)
    expect(handicapDeClubMaximo(9)).toBe(18)
  })

  it.each([
    [0, 18, true], [36, 18, true], [37, 18, false], [18, 9, true], [19, 9, false], [0, 9, true],
    [-1, 18, false], [8.5, 18, false], [NaN, 18, false], [Infinity, 18, false],
  ])('hándicap %s en %s hoyos → %s', (v, holes, esperado) => {
    expect(esHandicapDeClubValido(v, holes)).toBe(esperado)
  })

  it('null, string o undefined no son hándicap válido (vacío = falta, no 0)', () => {
    expect(esHandicapDeClubValido(null, 18)).toBe(false)
    expect(esHandicapDeClubValido('8', 18)).toBe(false)
    expect(esHandicapDeClubValido(undefined, 18)).toBe(false)
  })

  it('el número del club va igual a las dos columnas; gross va null en las dos', () => {
    expect(handicapsDeEquipoDeClub(8)).toEqual({ completo: 8, juego: 8 })
    expect(handicapsDeEquipoDeClub(0)).toEqual({ completo: 0, juego: 0 })
    expect(handicapsDeEquipoDeClub(null)).toEqual({ completo: null, juego: null })
  })

  it('admin_mode: un celular salvo que se pida uno por equipo con 2 o más equipos', () => {
    expect(adminModeDeEquiposDeClub('uno', 3)).toBe(true)
    expect(adminModeDeEquiposDeClub('cada_equipo', 3)).toBe(false)
    expect(adminModeDeEquiposDeClub('cada_equipo', 1)).toBe(true)
    expect(adminModeDeEquiposDeClub(null, 1)).toBe(true)
  })
})

describe('equipos de club — qué se muestra', () => {
  it('solo handicap_origen "club" es equipo de club; sin la columna o "calculado", no', () => {
    expect(esEquipoDeClub({ handicap_origen: 'club' })).toBe(true)
    expect(esEquipoDeClub({ handicap_origen: 'calculado' })).toBe(false)
    expect(esEquipoDeClub({ handicap_origen: null })).toBe(false)
    expect(esEquipoDeClub({})).toBe(false)
  })

  it('un equipo de club no muestra integrantes (el creador va en el primero solo por la tarjeta)', () => {
    expect(integrantesQueSeMuestran({ handicap_origen: 'club' }, ['Juanjo'])).toEqual([])
  })

  it('un equipo con jugadores muestra a los suyos, en el mismo orden', () => {
    expect(integrantesQueSeMuestran({ handicap_origen: 'calculado' }, ['Ana', 'Beto'])).toEqual(['Ana', 'Beto'])
    expect(integrantesQueSeMuestran({}, ['Ana'])).toEqual(['Ana'])
  })
})

describe('equipos de club — formato', () => {
  it('solo scramble admite equipos de club', () => {
    expect(admiteEquiposDeClub('scramble')).toBe(true)
    for (const f of ['best_ball', 'foursome', 'stroke_play', 'stableford', 'match_play', 'personalizado']) {
      expect(admiteEquiposDeClub(f)).toBe(false)
    }
  })
})

describe('equipos de club — quién juega', () => {
  const deClub = { id: 't', jugadorIds: ['creador'], handicap_origen: 'club' as const }
  const otroDeClub = { id: 'p', jugadorIds: [] as string[], handicap_origen: 'club' as const }
  const conJugadores = { id: 'a', jugadorIds: ['ana', 'beto'], handicap_origen: 'calculado' as const }
  const lecturaVieja = { id: 'v', jugadorIds: ['caro'] }

  it('el creador de una ronda de club no juega en el equipo donde va por estructura', () => {
    expect(equipoQueJuega([deClub, otroDeClub], 'creador')).toBeUndefined()
    expect(vaSoloPorEstructura([deClub, otroDeClub], 'creador')).toBe(true)
  })

  it('en un equipo con jugadores (o una lectura sin la columna) el miembro juega en su equipo', () => {
    expect(equipoQueJuega([conJugadores, lecturaVieja], 'beto')).toBe(conJugadores)
    expect(equipoQueJuega([conJugadores, lecturaVieja], 'caro')).toBe(lecturaVieja)
    expect(vaSoloPorEstructura([conJugadores, lecturaVieja], 'beto')).toBe(false)
  })

  it('alguien que no es miembro de ningún equipo no juega en ninguno ni va por estructura', () => {
    expect(equipoQueJuega([conJugadores, deClub], 'nadie')).toBeUndefined()
    expect(vaSoloPorEstructura([conJugadores, deClub], 'nadie')).toBe(false)
  })
})

describe('equipos de club — falta el hándicap (se escribe en la ronda)', () => {
  const sin = { handicap_origen: 'club' as const, handicap_equipo: null }
  const con = { handicap_origen: 'club' as const, handicap_equipo: 8 }
  const cero = { handicap_origen: 'club' as const, handicap_equipo: 0 }
  const calculado = { handicap_origen: 'calculado' as const, handicap_equipo: null }

  it('falta solo en neto, equipo de club y sin número; 0 escrito no falta', () => {
    expect(faltaHandicapDeClub(sin, 'neto')).toBe(true)
    expect(faltaHandicapDeClub({ handicap_origen: 'club' }, 'neto')).toBe(true)
    expect(faltaHandicapDeClub(con, 'neto')).toBe(false)
    expect(faltaHandicapDeClub(cero, 'neto')).toBe(false)
    expect(faltaHandicapDeClub(sin, 'gross')).toBe(false)
    expect(faltaHandicapDeClub(sin, null)).toBe(false)
    expect(faltaHandicapDeClub(calculado, 'neto')).toBe(false)
  })

  it('equiposSinHandicapDeClub devuelve los que faltan en orden; sin equipos, ninguno', () => {
    const a = { ...sin, id: 'a' }
    const b = { ...con, id: 'b' }
    const c = { ...sin, id: 'c' }
    expect(equiposSinHandicapDeClub([a, b, c], 'neto').map(e => e.id)).toEqual(['a', 'c'])
    expect(equiposSinHandicapDeClub([a, b, c], 'gross')).toEqual([])
    expect(equiposSinHandicapDeClub(null, 'neto')).toEqual([])
  })
})

describe('equipos de club — relectura de fondo no borra el hándicap recién guardado (Fable P1)', () => {
  const club = { handicap_origen: 'club' as const }
  it('servidor en null y pantalla con número: se queda el de pantalla (ambas columnas)', () => {
    const r = conHandicapDeClubEnPantalla({ ...club, id: 'a', handicap_equipo: null, handicap_equipo_juego: null }, { ...club, handicap_equipo: 9, handicap_equipo_juego: 9 })
    expect(r.handicap_equipo).toBe(9)
    expect(r.handicap_equipo_juego).toBe(9)
    expect(r.id).toBe('a')
  })
  it('servidor con número gana siempre (lo escribió otro celular o se corrigió)', () => {
    expect(conHandicapDeClubEnPantalla({ ...club, handicap_equipo: 12, handicap_equipo_juego: 12 }, { ...club, handicap_equipo: 9 }).handicap_equipo).toBe(12)
  })
  it('equipo que no es de club: el servidor manda aunque venga null', () => {
    const eq = { handicap_origen: 'calculado' as const, handicap_equipo: null }
    expect(conHandicapDeClubEnPantalla(eq, { handicap_origen: 'calculado', handicap_equipo: 7 }).handicap_equipo).toBeNull()
  })
  it('sin nada en pantalla o en pantalla también null: lo del servidor', () => {
    expect(conHandicapDeClubEnPantalla({ ...club, handicap_equipo: null }, undefined).handicap_equipo).toBeNull()
    expect(conHandicapDeClubEnPantalla({ ...club, handicap_equipo: null }, { ...club, handicap_equipo: null }).handicap_equipo).toBeNull()
  })
  it('llevaHandicapDeClub: solo equipo de club en neto', () => {
    expect(llevaHandicapDeClub(club, 'neto')).toBe(true)
    expect(llevaHandicapDeClub(club, 'gross')).toBe(false)
    expect(llevaHandicapDeClub({ handicap_origen: 'calculado' }, 'neto')).toBe(false)
  })
})

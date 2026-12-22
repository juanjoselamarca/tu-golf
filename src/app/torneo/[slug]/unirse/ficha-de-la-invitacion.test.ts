import { describe, it, expect } from 'vitest'
import type { JoinInfoTournament } from '@/lib/data/tournaments/joinFlow'
import { conPunto, cuandoDelTorneo, dondeDelTorneo, fichaDeLaInvitacion, formatoDelTorneo, fraseDelFormato } from './ficha-de-la-invitacion'

const torneo = (extra: Partial<JoinInfoTournament> = {}): JoinInfoTournament => ({
  id: 't1', name: 'LB Ryder Cup 2026', slug: 'lb', format: 'match_play', formato_juego: null, modo_juego: 'neto',
  status: 'open', organizer_id: 'o', hcp_calc_mode: null, date_start: '2026-12-12', date_end: null, codigo: null,
  hole_count: 9, hoyo_inicio: 1, course_name: 'C.G. Los Leones', course_id: null, tees: null, courses: null, ...extra,
})

const SIN = { equipos: null }

describe('fichaDeLaInvitacion', () => {
  it('copa completa: las filas en el orden del mockup', () => {
    const f = fichaDeLaInvitacion(
      torneo(),
      { full: false, maxPlayers: 12, approved: 8 },
      { equipos: { A: 'Team Jr.', B: 'Team Sr.' } },
    )
    expect(f.filas.map((x) => x.clave)).toEqual(['Cuándo', 'Dónde', 'Formato', 'Equipos', 'Cupos'])
    expect(f.filas[0]).toMatchObject({ valor: 'sáb 12 dic' })
    expect(f.filas[1]).toMatchObject({ valor: 'C.G. Los Leones · Front 9' })
    expect(f.filas[2]).toMatchObject({ valor: 'Match Play · Neto' })
    expect(f.filas[4]).toEqual({ clave: 'Cupos', tipo: 'cupos', inscritos: 8, maximo: 12 })
    expect(f.frase).toBe('Dos equipos, Team Jr. y Team Sr. Cada match suma puntos para su equipo.')
  })

  it('nunca inventa Índice ni Inscripción (el modelo no los tiene) ni muestra al organizador', () => {
    const f = fichaDeLaInvitacion(torneo(), { full: false, maxPlayers: 12, approved: 8 }, SIN)
    const claves = f.filas.map((x) => x.clave as string)
    expect(claves).not.toContain('Índice')
    expect(claves).not.toContain('Inscripción')
    expect(claves).not.toContain('Organiza')
  })

  it('Dónde: el nueve que se juega sale de la fuente del motor; con 18 hoyos, solo el club', () => {
    const valor = (extra: Partial<JoinInfoTournament>) => {
      const fila = fichaDeLaInvitacion(torneo(extra), null, SIN).filas.find((x) => x.clave === 'Dónde')
      return fila && fila.tipo === 'texto' ? fila.valor : null
    }
    expect(valor({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'scramble' })).toBe('C.G. Los Leones · Back 9')
    // Stroke play no puede salir por el 10 (`puedeSalirPorElDiez`): dice el nueve que de verdad juega.
    expect(valor({ hole_count: 9, hoyo_inicio: 10, formato_juego: 'stroke_play' })).toBe('C.G. Los Leones · Front 9')
    expect(valor({ hole_count: 18, hoyo_inicio: 1 })).toBe('C.G. Los Leones')
    expect(valor({ hole_count: null, hoyo_inicio: null })).toBe('C.G. Los Leones')
  })

  it('el club con su nombre oficial FedeGolf, sin recortar', () => {
    const f = fichaDeLaInvitacion(torneo({ course_name: 'Club de Golf Los Leones' }), null, SIN)
    const donde = f.filas.find((x) => x.clave === 'Dónde')
    expect(donde && donde.tipo === 'texto' && donde.valor.startsWith('C.G. Los Leones')).toBe(true)
    expect(f.club?.nombre).toBe('C.G. Los Leones')
  })

  it('courses.nombre manda sobre course_name', () => {
    const f = fichaDeLaInvitacion(
      torneo({ course_name: 'otra', courses: { nombre: 'C.G. La Dehesa', ciudad: 'Santiago', slope_rating: null, course_rating: null, par_total: null } }),
      null, SIN,
    )
    expect(f.club?.nombre).toBe('C.G. La Dehesa')
  })

  it('el club se resuelve por el id de FedeGolf aunque el nombre no calce con el catálogo', () => {
    const f = fichaDeLaInvitacion(
      torneo({ courses: { nombre: 'Leones cancha principal', ciudad: 'Santiago', slope_rating: null, course_rating: null, par_total: null, fedegolf_club_id: 5 } }),
      null, SIN,
    )
    expect(f.club?.nombre).toBe('C.G. Los Leones')
  })

  it('sin cancha, sin fecha, sin cupo: solo Formato', () => {
    const f = fichaDeLaInvitacion(torneo({ course_name: null, date_start: null }), { full: false, maxPlayers: null, approved: 3 }, SIN)
    expect(f.filas.map((x) => x.clave)).toEqual(['Formato'])
    expect(f.club).toBeNull()
  })

  it('formato_juego manda sobre format', () => {
    const f = fichaDeLaInvitacion(torneo({ format: 'stroke_play', formato_juego: 'stableford', modo_juego: 'gross' }), null, SIN)
    expect(f.filas.find((x) => x.clave === 'Formato')).toMatchObject({ valor: 'Stableford · Gross' })
  })

  it('Stableford con tabla propia dice «puntos propios» en la fila Formato; con la oficial, no', () => {
    const propia = { albatross_or_better: 10, eagle: 7, birdie: 5, par: 3, bogey: 1, double_or_worse: 0 }
    const f = fichaDeLaInvitacion(torneo({ formato_juego: 'stableford', modo_juego: 'neto', stableford_points: propia }), null, SIN)
    expect(f.filas.find((x) => x.clave === 'Formato')).toMatchObject({ valor: 'Stableford · Neto · puntos propios' })
    const oficial = fichaDeLaInvitacion(torneo({ formato_juego: 'stableford', modo_juego: 'neto', stableford_points: null }), null, SIN)
    expect(oficial.filas.find((x) => x.clave === 'Formato')).toMatchObject({ valor: 'Stableford · Neto' })
  })
})

describe('piezas', () => {
  it('cuándo de varios días', () => {
    expect(cuandoDelTorneo('2026-12-12', '2026-12-13')).toBe('sáb 12 dic al dom 13 dic')
    expect(cuandoDelTorneo('2026-12-12', '2026-12-12')).toBe('sáb 12 dic')
    expect(cuandoDelTorneo(null, '2026-12-12')).toBeNull()
  })

  it('formato: match play gross no se dice, neto sí', () => {
    expect(formatoDelTorneo('match_play', 'gross')).toBe('Match Play')
    expect(formatoDelTorneo('match_play', 'neto')).toBe('Match Play · Neto')
    expect(formatoDelTorneo('stroke_play', null)).toBe('Stroke Play')
  })

  it('frase: copa con sus equipos; si no, cómo se gana; formato sin descripción, null', () => {
    expect(fraseDelFormato('stroke_play', null)).toBe('Gana el jugador con menos golpes totales.')
    expect(fraseDelFormato('skins', null)).toBeNull()
    expect(fraseDelFormato('match_play', { A: 'Azul', B: 'Rojo' })).toBe('Dos equipos, Azul y Rojo. Cada match suma puntos para su equipo.')
  })

  it('un solo punto: si el texto ya cierra con punto no se duplica', () => {
    expect(conPunto('Gana quien gane más hoyos')).toBe('Gana quien gane más hoyos.')
    expect(conPunto('Gana quien gane más hoyos.')).toBe('Gana quien gane más hoyos.')
    expect(fraseDelFormato('match_play', { A: 'Team Jr.', B: 'Team Sr.' })).not.toContain('..')
  })

  it('dónde: club, recorrido y nueve, solo los que hay', () => {
    const club = { nombre: 'C.G. Los Leones', recorrido: null, esFederado: true, monograma: 'LL', logo: null }
    expect(dondeDelTorneo(club, 'Front 9')).toBe('C.G. Los Leones · Front 9')
    expect(dondeDelTorneo(club)).toBe('C.G. Los Leones')
    expect(dondeDelTorneo(null, 'Front 9')).toBeNull()
    // El recorrido entre paréntesis, como la ficha del torneo (`nombreConRecorrido`).
    const brisas = { nombre: 'C.G. Las Brisas De Santo Domingo', recorrido: 'Sur - Norte', esFederado: true, monograma: 'LB', logo: null }
    expect(dondeDelTorneo(brisas, 'Front 9')).toBe('C.G. Las Brisas De Santo Domingo (Sur - Norte) · Front 9')
  })
})

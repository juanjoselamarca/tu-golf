import { describe, it, expect } from 'vitest'
import { avisoSinTeeEnGross, elTeeDecideElHcp, idsSinTee, sinTeeSoloInforma, type InscritoConTee } from './jugadores-sin-tee'
import { motivoParaNoIniciar } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import type { CourseTeeRow } from './resolve-player-tee'

// Hacienda Chicureo: el blanco de varones y el rojo de damas, cada uno con su rating (WHS 6.1: el CH sale del tee).
const BLANCO_V: CourseTeeRow = { id: 't-blanco', nombre: 'Blanco', rating: 71.6, slope: 137, yardaje_total: null, genero: 'M' }
const ROJO_D: CourseTeeRow = { id: 't-rojo', nombre: 'Rojo', rating: 72.4, slope: 130, yardaje_total: null, genero: 'F' }
const TEES = [BLANCO_V, ROJO_D]

const varon = (id: string, o: Partial<InscritoConTee> = {}) => ({ id, status: 'approved', genero: 'M', player_name: `Varón ${id}`, profiles: null, ...o })
const dama = (id: string, o: Partial<InscritoConTee> = {}) => ({ id, status: 'approved', genero: 'F', player_name: `Dama ${id}`, profiles: null, ...o })
const match = (a: string, b: string) => ({ name: 'Match 1', ronda_libre_id: null, players: [{ player_id: a }, { player_id: b }] })

/** La cadena entera: el mismo resolver del motor decide quién no tiene tee, y el motivo de la fuente única frena. */
function motivo(inscritos: ReturnType<typeof varon>[], tees: CourseTeeRow[], teesDelTorneo: string | null, modoJuego: string, hcpCalcMode = 'whs') {
  return motivoParaNoIniciar('match_play', inscritos, [match(inscritos[0].id, inscritos[1].id)], undefined, {
    hcpCalcMode, modoJuego, sinTeeIds: idsSinTee(inscritos, tees, teesDelTorneo),
  })
}

describe('motivoSinTee — sin tee no hay HCP neto WHS (diseño v4, pantalla 9)', () => {
  it('dama sin tee bloquea: ni el suyo, ni el de su categoría, ni el del torneo', () => {
    expect(motivo([varon('a', { tee_id: 't-blanco' }), dama('b')], TEES, null, 'neto'))
      .toBe('Falta el tee de Dama b · Sin tee no hay HCP para su match')
  })

  it('dama con el tee del torneo no bloquea (un tee sugerido ya resuelve)', () => {
    expect(motivo([varon('a', { tee_id: 't-blanco' }), dama('b')], TEES, 'Rojo', 'neto')).toBeNull()
  })

  it('gross no bloquea: el tee no cambia el resultado', () => {
    expect(motivo([varon('a', { tee_id: 't-blanco' }), dama('b')], TEES, null, 'gross')).toBeNull()
  })

  it('cancha sin tees no bloquea: no hay nada que elegir', () => {
    expect(motivo([varon('a'), dama('b')], [], null, 'neto')).toBeNull()
  })

  it('con HCP crudo (no WHS) no bloquea', () => {
    expect(motivo([varon('a', { tee_id: 't-blanco' }), dama('b')], TEES, null, 'neto', 'raw')).toBeNull()
  })

  it('tees no leídos (sinTeeIds undefined) no bloquean', () => {
    expect(motivoParaNoIniciar('match_play', [varon('a'), dama('b')], [match('a', 'b')], undefined, { hcpCalcMode: 'whs', modoJuego: 'neto' })).toBeNull()
  })

  it('fuera de match play dice «su neto»', () => {
    const inscritos = [varon('a', { tee_id: 't-blanco' }), dama('b')]
    expect(motivoParaNoIniciar('stroke_play', inscritos, [match('a', 'b')], undefined, {
      hcpCalcMode: 'whs', modoJuego: 'neto', sinTeeIds: idsSinTee(inscritos, TEES, null),
    })).toBe('Falta el tee de Dama b · Sin tee no hay HCP para su neto')
  })
})

describe('idsSinTee: un tee sin rating o slope no sirve para el HCP', () => {
  const SIN_SLOPE: CourseTeeRow = { ...BLANCO_V, id: 't-sin-slope', nombre: 'Azul', slope: null }
  const SIN_RATING: CourseTeeRow = { ...BLANCO_V, id: 't-sin-rating', nombre: 'Negro', rating: null }
  const tees = [...TEES, SIN_SLOPE, SIN_RATING]

  it('el tee resuelto sin slope o sin rating cuenta como sin tee (el motor lo salta: teeConRatings)', () => {
    const inscritos = [varon('a', { tee_id: 't-blanco' }), varon('b', { tee_id: 't-sin-slope' }), varon('c', { tee_id: 't-sin-rating' })]
    expect(idsSinTee(inscritos, tees, null)).toEqual(['b', 'c'])
    expect(motivo([varon('a', { tee_id: 't-blanco' }), varon('b', { tee_id: 't-sin-slope' })], tees, null, 'neto'))
      .toBe('Falta el tee de Varón b · Sin tee no hay HCP para su match')
  })

  it('el tee del torneo sin ratings tampoco sirve', () => {
    expect(idsSinTee([varon('a')], tees, 'Azul')).toEqual(['a'])
  })
})

describe('sinTeeSoloInforma — solo en gross (decisión 18-dic)', () => {
  it('gross (o sin modo) informa; neto, con WHS o crudo, no', () => {
    expect(sinTeeSoloInforma('gross')).toBe(true)
    expect(sinTeeSoloInforma(null)).toBe(true)
    expect(sinTeeSoloInforma('neto')).toBe(false)
  })
  it('el aviso no promete que el tee no cambie nada', () => {
    expect(avisoSinTeeEnGross('Ana')).toBe('Sin tee: Ana · juega con la tarjeta del torneo')
  })
})

describe('elTeeDecideElHcp', () => {
  it('solo WHS y neto', () => {
    expect(elTeeDecideElHcp('whs', 'neto')).toBe(true)
    expect(elTeeDecideElHcp('whs', 'gross')).toBe(false)
    expect(elTeeDecideElHcp('whs', null)).toBe(false)
  })
})

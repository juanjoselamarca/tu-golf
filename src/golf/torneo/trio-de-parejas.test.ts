import { describe, expect, it } from 'vitest'
import type { TeamHandicapConfig } from '@/golf/formats/team-handicap'
import { esParejaCompleta, esTrioSinHandicap, hayOtroTrio, puedeRecibirAlTercero, puedeSerElTrio } from './trio-de-parejas'

const oficial: TeamHandicapConfig = { modo: 'oficial' }
const personalizado: TeamHandicapConfig = { modo: 'personalizado', porcentajes: [35, 15] }

describe('trío de un scramble de parejas', () => {
  it('con un número par de aprobados no sobra nadie: ningún grupo recibe a un tercero (8 aprobados)', () => {
    expect(puedeRecibirAlTercero('scramble', 2, { aprobados: 8, hayOtroTrio: false })).toBe(false)
    expect(puedeSerElTrio('scramble', 2, { handicap: oficial, handicapComite: null, aprobados: 8, hayOtroTrio: false })).toBe(false)
    expect(esTrioSinHandicap('scramble', 2, 3, { handicap: personalizado, handicapComite: null, aprobados: 8, hayOtroTrio: false })).toBe(false)
  })

  it('impar, sin otro trío: recibe al tercero; con otro trío o fuera del scramble de parejas, no', () => {
    expect(puedeRecibirAlTercero('scramble', 2, { aprobados: 7, hayOtroTrio: false })).toBe(true)
    expect(puedeRecibirAlTercero('scramble', 2, { aprobados: 7, hayOtroTrio: true })).toBe(false)
    expect(puedeRecibirAlTercero('scramble', 4, { aprobados: 7, hayOtroTrio: false })).toBe(false)
    expect(puedeRecibirAlTercero('foursome', 2, { aprobados: 7, hayOtroTrio: false })).toBe(false)
  })

  it('personalizado de parejas: recibe al tercero, pero sin HCP a mano es un trío sin hándicap (no puede ser EL trío)', () => {
    const t = { handicap: personalizado, handicapComite: null, aprobados: 7, hayOtroTrio: false }
    expect(puedeRecibirAlTercero('scramble', 2, t)).toBe(true)
    expect(puedeSerElTrio('scramble', 2, t)).toBe(false)
    expect(esTrioSinHandicap('scramble', 2, 3, t)).toBe(true)
    expect(esTrioSinHandicap('scramble', 2, 2, t)).toBe(false)
    expect(esTrioSinHandicap('scramble', 2, 3, { ...t, handicapComite: 6 })).toBe(false)
  })

  it('oficial: el trío juega con 30/20/10 y nunca le falta hándicap', () => {
    const t = { handicap: oficial, handicapComite: null, aprobados: 7, hayOtroTrio: false }
    expect(puedeSerElTrio('scramble', 2, t)).toBe(true)
    expect(esTrioSinHandicap('scramble', 2, 3, t)).toBe(false)
  })
})

describe('hayOtroTrio y esParejaCompleta (una sola respuesta para la propuesta y «Sumarlo a un equipo de 3»)', () => {
  it('otro trío = algún grupo con 3 o más aprobados; 2 o menos no cuenta', () => {
    expect(hayOtroTrio([2, 2, 1])).toBe(false)
    expect(hayOtroTrio([2, 3])).toBe(true)
    expect(hayOtroTrio([4])).toBe(true)
    expect(hayOtroTrio([])).toBe(false)
  })
  it('pareja completa = 2 jugadores y los 2 aprobados (un pendiente no la completa; 3 ya es trío)', () => {
    expect(esParejaCompleta(2, 2)).toBe(true)
    expect(esParejaCompleta(2, 1)).toBe(false)
    expect(esParejaCompleta(3, 3)).toBe(false)
    expect(esParejaCompleta(1, 1)).toBe(false)
  })
})

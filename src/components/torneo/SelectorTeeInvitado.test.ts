// El selector de tee de un invitado no ofrece tees sin rating o slope (`teeConRatings`): contarían como «sin tee».
import { describe, it, expect } from 'vitest'
import { faltaElegirTee, teesConRating } from './SelectorTeeInvitado'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

const azul = { id: 'az', nombre: 'Azul', rating: 71.9, slope: 132, yardaje_total: 6500, genero: 'M' } as CourseTeeRow
const sinSlope = { id: 'bl', nombre: 'Blanco', rating: 69.9, slope: null, yardaje_total: 6000, genero: 'M' } as unknown as CourseTeeRow

describe('SelectorTeeInvitado — solo tees con rating y slope', () => {
  it('teesConRating deja fuera al que no tiene slope', () => {
    expect(teesConRating([azul, sinSlope]).map((t) => t.id)).toEqual(['az'])
  })
  it('faltaElegirTee: marcado uno sin slope, falta elegir; marcado uno válido, no', () => {
    expect(faltaElegirTee({ courseTees: [azul, sinSlope], teeId: 'bl' })).toBe(true)
    expect(faltaElegirTee({ courseTees: [azul, sinSlope], teeId: null })).toBe(true)
    expect(faltaElegirTee({ courseTees: [azul, sinSlope], teeId: 'az' })).toBe(false)
  })
  it('sin ningún tee válido no hay nada que elegir (el campo no aparece)', () => {
    expect(faltaElegirTee({ courseTees: [sinSlope], teeId: null })).toBe(false)
  })
})

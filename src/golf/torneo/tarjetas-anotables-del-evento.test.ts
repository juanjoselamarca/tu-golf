import { describe, it, expect } from 'vitest'
import { tarjetaQueLeToca, tarjetasAnotablesDelEvento } from './tarjetas-anotables-del-evento'

const RYDER = { slug: 'lb-ryder', status: 'in_progress' }
const PH = { slug: 'lb-ph', status: 'in_progress' }
const ph3 = { torneoSlug: 'lb-ph', href: '/ronda-libre/PH3/score-grupo' }
const ph5 = { torneoSlug: 'lb-ph', href: '/ronda-libre/PH5/score-grupo' }
const ryder4 = { torneoSlug: 'lb-ryder', href: '/ronda-libre/RY4/score-grupo' }

describe('tarjetasAnotablesDelEvento', () => {
  it('solo las de un torneo que todavía acepta golpes', () => {
    expect(tarjetasAnotablesDelEvento([ph3, ryder4], [RYDER, { slug: 'lb-ph', status: 'completed' }])).toEqual([ryder4])
    expect(tarjetasAnotablesDelEvento([ph3, ryder4], [RYDER, PH])).toEqual([ph3, ryder4])
  })
})

describe('tarjetaQueLeToca (nunca adivina entre dos)', () => {
  it('una sola: esa', () => {
    expect(tarjetaQueLeToca([ph3], 'lb-ryder')).toEqual({ tipo: 'una', tarjeta: ph3 })
  })
  it('dos anotables, una del torneo que mira: esa (no la más nueva de la base)', () => {
    expect(tarjetaQueLeToca([ph3, ryder4], 'lb-ryder')).toEqual({ tipo: 'una', tarjeta: ryder4 })
    expect(tarjetaQueLeToca([ryder4, ph3], 'lb-ph')).toEqual({ tipo: 'una', tarjeta: ph3 })
  })
  it('dos anotables y ninguna (o las dos) del torneo que mira: que elija en la portada', () => {
    expect(tarjetaQueLeToca([ph3, ph5], 'lb-ryder')).toEqual({ tipo: 'elegir' })
    expect(tarjetaQueLeToca([ph3, ph5], 'lb-ph')).toEqual({ tipo: 'elegir' })
    expect(tarjetaQueLeToca([ph3, ryder4], null)).toEqual({ tipo: 'elegir' })
  })
  it('ninguna', () => {
    expect(tarjetaQueLeToca([], 'lb-ph')).toEqual({ tipo: 'ninguna' })
  })
})

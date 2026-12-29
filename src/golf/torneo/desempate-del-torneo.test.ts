import { describe, it, expect } from 'vitest'
import { desempateDelTorneo, desempateParaGuardar } from './desempate-del-torneo'
import { notaDelDesempate, opcionDeUltimosHoyos } from '../core/countback'

describe('desempateDelTorneo', () => {
  it('NULL es empate; un torneo anterior a la opción y una base sin la columna conservan el desempate', () => {
    expect(desempateDelTorneo({ formato_juego: 'stroke_play', desempate: null })).toBe('empate')
    expect(desempateDelTorneo({ formato_juego: 'stroke_play', desempate: 'ultimos_hoyos' })).toBe('ultimos_hoyos')
    expect(desempateDelTorneo({ formato_juego: 'stroke_play', desempate: undefined })).toBe('ultimos_hoyos')
    expect(desempateDelTorneo(null)).toBe('ultimos_hoyos')
  })

  it('Match Play no tiene la opción: nada cambia en él', () => {
    expect(desempateDelTorneo({ formato_juego: 'match_play', desempate: null })).toBe('ultimos_hoyos')
  })
})

describe('desempateParaGuardar', () => {
  it('un borrador anterior a la opción se guarda como empate', () => {
    expect(desempateParaGuardar({ format: 'stroke_play' })).toBeNull()
    expect(desempateParaGuardar({ format: 'stroke_play', desempate: 'empate' })).toBeNull()
    expect(desempateParaGuardar({ format: 'scramble', desempate: 'ultimos_hoyos' })).toBe('ultimos_hoyos')
    expect(desempateParaGuardar({ format: 'match_play', desempate: 'ultimos_hoyos' })).toBeNull()
  })
})

describe('textos: salen de los segmentos del motor', () => {
  it('la opción dice los tramos según los hoyos de la ronda', () => {
    expect(opcionDeUltimosHoyos(18)).toBe('Desempatar por últimos 9, 6 y 3')
    expect(opcionDeUltimosHoyos(9)).toBe('Desempatar por últimos 6 y 3')
  })

  it('en neto dice cómo se restan los golpes; en gross no', () => {
    expect(notaDelDesempate(18, 'neto')).toMatch(/^Empate en neto: desempata el neto de los últimos 9, 6 y 3 hoyos.*Los golpes se restan hoyo a hoyo por stroke index\.$/)
    expect(notaDelDesempate(18, 'gross')).not.toMatch(/stroke index/)
  })

  it('en puntos habla en plural', () => {
    expect(notaDelDesempate(9, 'puntos')).toBe('Empate en puntos: desempatan los puntos de los últimos 6 y 3 hoyos de la tarjeta, después los del último y luego hoyo a hoyo desde el primero.')
  })
})

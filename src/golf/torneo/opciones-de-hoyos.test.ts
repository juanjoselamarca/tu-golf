// Selector «Hoyos» del organizador: el Padre-Hijo del LB Open (scramble de 9 por el 10) tiene que poder elegir
// «Hoyos 10-18»; un formato que el motor no sabe jugar por el 10 (match play: el Ryder) no lo ofrece.
import { describe, it, expect } from 'vitest'
import { opcionDeHoyosActual, opcionDeHoyosPorValor, opcionesDeHoyosDelTorneo } from './opciones-de-hoyos'
import { bajadaDelTorneo } from './dos-formatos'

describe('opcionesDeHoyosDelTorneo', () => {
  it('scramble y foursome ofrecen 18, 1-9 y 10-18', () => {
    for (const f of ['scramble', 'foursome']) {
      expect(opcionesDeHoyosDelTorneo(f).map((o) => [o.label, o.holeCount, o.hoyoInicio])).toEqual([
        ['18 hoyos', 18, 1],
        ['Hoyos 1-9', 9, 1],
        ['Hoyos 10-18', 9, 10],
      ])
    }
  })

  it('match play, stroke play y mejor bola no ofrecen salir por el 10', () => {
    for (const f of ['match_play', 'stroke_play', 'best_ball', null]) {
      expect(opcionesDeHoyosDelTorneo(f).map((o) => o.label)).toEqual(['18 hoyos', 'Hoyos 1-9'])
    }
  })
})

describe('opcionDeHoyosActual', () => {
  it('lee lo guardado: 9 por el 10 en scramble es «Hoyos 10-18»', () => {
    expect(opcionDeHoyosActual(9, 10, 'scramble')).toMatchObject({ valor: '9-10', label: 'Hoyos 10-18' })
  })

  it('un 10 que el motor no juega se muestra como lo que de verdad juega (por el 1)', () => {
    expect(opcionDeHoyosActual(18, 10, 'scramble')).toMatchObject({ valor: '18', hoyoInicio: 1 })
    expect(opcionDeHoyosActual(9, 10, 'match_play')).toMatchObject({ valor: '9', label: 'Hoyos 1-9', hoyoInicio: 1 })
    expect(opcionDeHoyosActual(null, undefined, 'scramble')).toMatchObject({ valor: '18', hoyoInicio: 1 })
  })
})

describe('opcionDeHoyosPorValor', () => {
  it('devuelve lo que se guarda', () => {
    expect(opcionDeHoyosPorValor('9-10', 'scramble')).toMatchObject({ holeCount: 9, hoyoInicio: 10 })
    expect(opcionDeHoyosPorValor('9', 'scramble')).toMatchObject({ holeCount: 9, hoyoInicio: 1 })
    expect(opcionDeHoyosPorValor('18', 'scramble')).toMatchObject({ holeCount: 18, hoyoInicio: 1 })
  })

  it('el 10 de un formato que no lo admite (o un valor raro) nunca se guarda', () => {
    expect(opcionDeHoyosPorValor('9-10', 'match_play')).toMatchObject({ holeCount: 18, hoyoInicio: 1 })
    expect(opcionDeHoyosPorValor('x', 'scramble')).toMatchObject({ holeCount: 18, hoyoInicio: 1 })
  })
})

describe('la portada dice el mismo rango que eligió el organizador', () => {
  it('Padre-Hijo scramble neto por el 10 → «Hoyos 10-18»; Ryder match play de 9 → «Hoyos 1-9»', () => {
    const base = { id: 't', slug: 's', name: 'n', status: 'open', total_rounds: 1 }
    const ph = opcionDeHoyosPorValor('9-10', 'scramble')
    expect(bajadaDelTorneo({ ...base, formato_juego: 'scramble', format: null, modo_juego: 'neto', hole_count: ph.holeCount, hoyo_inicio: ph.hoyoInicio }))
      .toContain('Hoyos 10-18')
    expect(bajadaDelTorneo({ ...base, formato_juego: 'match_play', format: null, modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1 }))
      .toContain('Hoyos 1-9')
  })
})

describe('rondas siguientes: heredan la salida del torneo (el motor la aplica a toda ronda de 9)', () => {
  it('ronda 1 por el 10 → el 9 de la ronda 2 es «Hoyos 10-18»; no se elige salida', () => {
    expect(opcionesDeHoyosDelTorneo('scramble', 10).map((o) => o.label)).toEqual(['18 hoyos', 'Hoyos 10-18'])
    expect(opcionDeHoyosActual(9, 1, 'scramble', 10)).toMatchObject({ holeCount: 9, hoyoInicio: 10, label: 'Hoyos 10-18' })
    expect(opcionDeHoyosPorValor('9-10', 'scramble', 10)).toMatchObject({ holeCount: 9, hoyoInicio: 10 })
  })
  it('ronda 1 por el 1 → la ronda 2 no ofrece el 10 aunque tenga uno guardado', () => {
    expect(opcionesDeHoyosDelTorneo('scramble', 1).map((o) => o.label)).toEqual(['18 hoyos', 'Hoyos 1-9'])
    expect(opcionDeHoyosActual(9, 10, 'scramble', 1)).toMatchObject({ hoyoInicio: 1 })
  })
})

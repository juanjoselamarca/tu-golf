import { describe, it, expect } from 'vitest'
import {
  equiposEnElPrimerLugar,
  etiquetaDelResultadoDeEquipos,
  hayEmpateDeEquipos,
  sinGanadorNeto,
  juegaContraElPar,
  nombrarEquipos,
  posicionesDeEquiposRondaLibre,
} from './resultado-de-equipos'

describe('etiquetaDelResultadoDeEquipos', () => {
  it('un solo equipo juega contra el par: no le gana a nadie, ni empata', () => {
    expect(etiquetaDelResultadoDeEquipos(1, false)).toBe('Contra el par')
    expect(etiquetaDelResultadoDeEquipos(1, true)).toBe('Contra el par')
    expect(juegaContraElPar(1)).toBe(true)
  })

  it('con rival hay ganador o empate', () => {
    expect(etiquetaDelResultadoDeEquipos(2, false)).toBe('Equipo ganador')
    expect(etiquetaDelResultadoDeEquipos(2, true)).toBe('Empate')
    expect(juegaContraElPar(2)).toBe(false)
  })
})

describe('hayEmpateDeEquipos / equiposEnElPrimerLugar', () => {
  it('se decide por diff (vs par), no por golpes brutos', () => {
    // En neto, con distinta cantidad de hoyos anotados, score y diff no van juntos.
    const ranking = [
      { nombre: 'Uno', score: 70, diff: -2, holesPlayed: 18 },
      { nombre: 'Dos', score: 68, diff: -2, holesPlayed: 17 },
      { nombre: 'Tres', score: 74, diff: 2, holesPlayed: 18 },
    ]
    expect(hayEmpateDeEquipos(ranking)).toBe(true)
    expect(equiposEnElPrimerLugar(ranking).map(t => t.nombre)).toEqual(['Uno', 'Dos'])
  })

  it('sin rival o con un líder claro no hay empate', () => {
    expect(hayEmpateDeEquipos([{ diff: 0, holesPlayed: 9 }])).toBe(false)
    expect(hayEmpateDeEquipos([])).toBe(false)
    expect(hayEmpateDeEquipos([{ diff: -1, holesPlayed: 9 }, { diff: 0, holesPlayed: 9 }])).toBe(false)
    expect(equiposEnElPrimerLugar([{ diff: -1, holesPlayed: 9 }, { diff: 0, holesPlayed: 9 }])).toEqual([{ diff: -1, holesPlayed: 9 }])
  })

  it('un equipo que no anotó nada no empata ni gana, aunque su diff sea 0', () => {
    // El ranking canónico lo deja al final; acá se defiende igual por si llega primero.
    const alFinal = [{ nombre: 'Jugó', diff: 0, holesPlayed: 9 }, { nombre: 'Vacío', diff: 0, holesPlayed: 0 }]
    expect(hayEmpateDeEquipos(alFinal)).toBe(false)
    expect(equiposEnElPrimerLugar(alFinal).map(t => t.nombre)).toEqual(['Jugó'])

    // Si nadie anotó no hay primer lugar: ni cuadro ganador ni imagen.
    const nadieAnoto = [{ nombre: 'Vacío 1', diff: 0, holesPlayed: 0 }, { nombre: 'Vacío 2', diff: 0, holesPlayed: 0 }]
    expect(hayEmpateDeEquipos(nadieAnoto)).toBe(false)
    expect(equiposEnElPrimerLugar(nadieAnoto)).toEqual([])
  })
})

describe('nombrarEquipos', () => {
  it('uno, dos y tres equipos', () => {
    expect(nombrarEquipos(['Equipo 1'])).toBe('Equipo 1')
    expect(nombrarEquipos(['Equipo 1', 'Equipo 2'])).toBe('Equipo 1 y Equipo 2')
    expect(nombrarEquipos(['Uno', 'Dos', 'Tres'])).toBe('Uno, Dos y Tres')
    expect(nombrarEquipos([])).toBe('')
  })
})

describe('posicionesDeEquiposRondaLibre — una sola cuenta para tabla, imagen y cuadro ganador', () => {
  const ranking = [
    { diff: -2, holesPlayed: 18 }, { diff: 0, holesPlayed: 18 }, { diff: 0, holesPlayed: 18 },
    { diff: 3, holesPlayed: 18 }, { diff: 0, holesPlayed: 0 },
  ]
  it('mismo vs par = mismo lugar; el que no anotó, sin lugar', () => {
    expect(posicionesDeEquiposRondaLibre(ranking)).toEqual(['1', 'T2', 'T2', '4', null])
  })
  it('equiposEnElPrimerLugar son exactamente los "1"/"T1" de posicionesDeEquiposRondaLibre', () => {
    const empatados = [{ diff: -1, holesPlayed: 9 }, { diff: -1, holesPlayed: 18 }, { diff: 2, holesPlayed: 18 }]
    expect(posicionesDeEquiposRondaLibre(empatados).slice(0, 2)).toEqual(['T1', 'T1'])
    expect(equiposEnElPrimerLugar(empatados)).toHaveLength(2)
    expect(equiposEnElPrimerLugar(ranking)).toHaveLength(1)
  })
})

describe('sinGanadorNeto — equipo de club sin hándicap (Fable P2-1)', () => {
  const fila = (diff: number, holesPlayed: number, sinHandicap?: boolean) => ({ diff, holesPlayed, sinHandicap })
  it('dos equipos y a uno que anotó le falta el hándicap: no hay ganador neto', () => {
    expect(sinGanadorNeto([fila(-8, 18), fila(1, 18, true)])).toBe(true)
    expect(etiquetaDelResultadoDeEquipos(2, false, true)).toBe('Sin ganador neto')
  })
  it('el que falta no anotó nada: no cuenta', () => {
    expect(sinGanadorNeto([fila(-8, 18), fila(0, 0, true)])).toBe(false)
  })
  it('un equipo solo sigue siendo «Contra el par»', () => {
    expect(sinGanadorNeto([fila(1, 18, true)])).toBe(false)
    expect(etiquetaDelResultadoDeEquipos(1, false, true)).toBe('Contra el par')
  })
  it('todos con hándicap: lo de siempre', () => {
    expect(sinGanadorNeto([fila(-8, 18, false), fila(1, 18)])).toBe(false)
    expect(etiquetaDelResultadoDeEquipos(2, false)).toBe('Equipo ganador')
  })
})

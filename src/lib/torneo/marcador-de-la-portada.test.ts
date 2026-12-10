import { describe, expect, it } from 'vitest'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import { calcularCopaMatchPlay, type MatchDeCopa } from '@/golf/formats/copa-match-play'
import { lineasDelMarcadorDeLaPortada } from './marcador-de-la-portada'

const lados = { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } } as unknown as CopaEnVivo['lados']

function copaDe(matches: MatchDeCopa[]): CopaEnVivo {
  return { lados, marcador: calcularCopaMatchPlay(matches), sinMarcador: [], matches: matches.map((m) => ({ valor: m.valor })) as unknown as CopaEnVivo['matches'] }
}

let n = 0
const sinEmpezar = (valor = 1): MatchDeCopa => ({ id: `m${n++}`, ladoDeA: 'A', resultado: null, valor })

describe('marcador de la portada (variante B)', () => {
  it('antes de iniciar: solo las tiras 0 a 0, sin «N puntos por jugar · gana con N» (Juanjo 10-dic)', () => {
    const copa = copaDe([sinEmpezar(2), sinEmpezar(), sinEmpezar(), sinEmpezar(), sinEmpezar(), sinEmpezar()])
    const l = lineasDelMarcadorDeLaPortada(copa)
    expect(l).toEqual({ puntos: { A: '0', B: '0' }, decidida: null, titular: null })
  })
  it('copa decidida: el titular de prod, sin línea de puntos', () => {
    const marcador = { ...calcularCopaMatchPlay([sinEmpezar()]), oficial: { A: 3, B: 4 }, decidida: 'B' as const, puntosEnJuego: 7 }
    const l = lineasDelMarcadorDeLaPortada({ lados, marcador, sinMarcador: [], matches: [] })
    expect(l?.decidida).toEqual({ ganador: 'B', titular: 'Senior gana la copa' })
    expect(l?.puntos).toEqual({ A: '3', B: '4' })
  })
  it('sin marcador (copa mal armada): nada', () => {
    expect(lineasDelMarcadorDeLaPortada({ lados: null, marcador: null, sinMarcador: [], matches: [] })).toBeNull()
  })
  it('torneo terminado sin decidir: nada «por jugar»; dice cuántos matches faltan', () => {
    const copa = copaDe([sinEmpezar(2), sinEmpezar()])
    const l = lineasDelMarcadorDeLaPortada(copa, { final: true })
    expect(l?.decidida).toBeNull()
    expect(l?.titular).toBe('Copa sin definir · faltan 2 matches')
  })
  it('torneo terminado con matches cortados: el titular de prod («Falta resolver N matches»)', () => {
    const marcador = { ...calcularCopaMatchPlay([sinEmpezar()]), sinEmpezar: 0, enJuego: 0, sinTerminar: 1, oficial: { A: 3, B: 3 }, decidida: null, virtual: null }
    const l = lineasDelMarcadorDeLaPortada({ lados, marcador, sinMarcador: [], matches: [] }, { final: true })
    expect(l?.titular).toBe('Falta resolver 1 match')
  })
})

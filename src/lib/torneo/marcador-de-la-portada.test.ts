import { describe, expect, it } from 'vitest'
import type { CopaEnVivo } from '@/lib/data/tournaments/copa'
import { calcularCopaMatchPlay, type MatchDeCopa } from '@/golf/formats/copa-match-play'
import { lineasDelMarcadorDeLaPortada, puntosPorJugar, textoDePuntosPorJugar } from './marcador-de-la-portada'

const lados = { A: { nombre: 'Junior' }, B: { nombre: 'Senior' } } as unknown as CopaEnVivo['lados']

function copaDe(matches: MatchDeCopa[]): CopaEnVivo {
  return { lados, marcador: calcularCopaMatchPlay(matches), sinMarcador: [], matches: matches.map((m) => ({ valor: m.valor })) as unknown as CopaEnVivo['matches'] }
}

let n = 0
const sinEmpezar = (valor = 1): MatchDeCopa => ({ id: `m${n++}`, ladoDeA: 'A', resultado: null, valor })

describe('marcador de la portada (variante B)', () => {
  it('antes de iniciar: 0 a 0, con Capitanes ×2 son 7 por jugar y se gana con 4 (nada fijo)', () => {
    const copa = copaDe([sinEmpezar(2), sinEmpezar(), sinEmpezar(), sinEmpezar(), sinEmpezar(), sinEmpezar()])
    const l = lineasDelMarcadorDeLaPortada(copa)
    expect(l?.puntos).toEqual({ A: '0', B: '0' })
    expect(l?.porJugar).toBe('7 puntos por jugar · gana con 4')
    expect(l?.titular).toBeNull()
    expect(l?.decidida).toBeNull()
  })
  it('todo a 1: 6 por jugar, gana con 3½', () => {
    const copa = copaDe(Array.from({ length: 6 }, () => sinEmpezar()))
    expect(lineasDelMarcadorDeLaPortada(copa)?.porJugar).toBe('6 puntos por jugar · gana con 3½')
  })
  it('por jugar descuenta los puntos ya ganados', () => {
    expect(puntosPorJugar({ marcador: { puntosEnJuego: 7, oficial: { A: 1.5, B: 1.5 } } as CopaEnVivo['marcador'] })).toBe(4)
    expect(textoDePuntosPorJugar(1, 7)).toBe('1 punto por jugar · gana con 4')
    expect(textoDePuntosPorJugar(0.5, 7)).toBe('½ puntos por jugar · gana con 4')
  })
  it('copa decidida: el titular de prod, sin línea de puntos', () => {
    const marcador = { ...calcularCopaMatchPlay([sinEmpezar()]), oficial: { A: 3, B: 4 }, decidida: 'B' as const, puntosEnJuego: 7 }
    const l = lineasDelMarcadorDeLaPortada({ lados, marcador, sinMarcador: [], matches: [] })
    expect(l?.decidida).toEqual({ ganador: 'B', titular: 'Senior gana la copa' })
    expect(l?.porJugar).toBeNull()
    expect(l?.puntos).toEqual({ A: '3', B: '4' })
  })
  it('sin marcador (copa mal armada): nada', () => {
    expect(lineasDelMarcadorDeLaPortada({ lados: null, marcador: null, sinMarcador: [], matches: [] })).toBeNull()
  })
  it('torneo terminado sin decidir: nada «por jugar»; dice cuántos matches faltan', () => {
    const copa = copaDe([sinEmpezar(2), sinEmpezar()])
    const l = lineasDelMarcadorDeLaPortada(copa, { final: true })
    expect(l?.porJugar).toBeNull()
    expect(l?.decidida).toBeNull()
    expect(l?.titular).toBe('Copa sin definir · faltan 2 matches')
  })
  it('torneo terminado con matches cortados: el titular de prod («Falta resolver N matches»)', () => {
    const marcador = { ...calcularCopaMatchPlay([sinEmpezar()]), sinEmpezar: 0, enJuego: 0, sinTerminar: 1, oficial: { A: 3, B: 3 }, decidida: null, virtual: null }
    const l = lineasDelMarcadorDeLaPortada({ lados, marcador, sinMarcador: [], matches: [] }, { final: true })
    expect(l?.titular).toBe('Falta resolver 1 match')
    expect(l?.porJugar).toBeNull()
  })
})

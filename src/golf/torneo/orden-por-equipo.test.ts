import { describe, expect, it } from 'vitest'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import { ordenarPorEquipo } from './orden-por-equipo'

type J = { n: string; lado: LadoDeCopa | null }
const nombres = (js: J[]) => ordenarPorEquipo(js, (j) => j.lado).map((j) => j.n)

describe('ordenarPorEquipo', () => {
  it('el equipo 1 arriba aunque se haya inscrito segundo', () => {
    expect(nombres([{ n: 'Senior', lado: 'B' }, { n: 'Junior', lado: 'A' }])).toEqual(['Junior', 'Senior'])
    expect(nombres([{ n: 'Junior', lado: 'A' }, { n: 'Senior', lado: 'B' }])).toEqual(['Junior', 'Senior'])
  })
  it('sin equipo al final; dentro de un equipo, el orden de llegada', () => {
    expect(nombres([{ n: 'x', lado: null }, { n: 'b1', lado: 'B' }, { n: 'a1', lado: 'A' }, { n: 'a2', lado: 'A' }]))
      .toEqual(['a1', 'a2', 'b1', 'x'])
  })
  it('no muta la lista de entrada', () => {
    const js: J[] = [{ n: 'b', lado: 'B' }, { n: 'a', lado: 'A' }]
    ordenarPorEquipo(js, (j) => j.lado)
    expect(js.map((j) => j.n)).toEqual(['b', 'a'])
  })
})

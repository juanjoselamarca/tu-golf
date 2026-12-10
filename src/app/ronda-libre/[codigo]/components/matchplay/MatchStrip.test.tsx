// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { LEYENDA_DEL_PUNTO_DE_GOLPE } from '../PuntoDeGolpe'
import { MatchStrip, type DueloDeEquipos, type HoyoDelDuelo } from './MatchStrip'

afterEach(cleanup)

const equipos: DueloDeEquipos = {
  colores: { a: { bg: '#1e3a8a', fg: '#fff' }, b: { bg: '#9a3412', fg: '#fff' } } as unknown as DueloDeEquipos['colores'],
  texto: { a: '#1e3a8a', b: '#9a3412' }, etiquetas: { a: 'J', b: 'S' }, nombres: { a: 'Junior', b: 'Senior' },
}
const hoyo = (numero: number, strokesA = 0, strokesB = 0): HoyoDelDuelo => ({
  numero, par: 4, grossA: 4, grossB: 4, strokesA, strokesB, netoA: 4 - strokesA, netoB: 4 - strokesB,
  result: 'halved', matchState: 0, afterMatchEnd: false,
} as HoyoDelDuelo)

describe('MatchStrip (copa): el punto de golpe se explica', () => {
  it('con algún hoyo con golpe, la tira lleva la leyenda del punto', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1), hoyo(2, 1, 0), hoyo(3)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    expect(screen.getByTestId('leyenda-punto-de-golpe').textContent).toBe(`${LEYENDA_DEL_PUNTO_DE_GOLPE}: Junior`)
  })
  it('el punto dice quién recibe: color del equipo en la casilla y una leyenda por equipo (revisión LB Open, 10-dic)', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1, 1, 0), hoyo(2, 0, 1)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    expect(screen.getAllByTestId('leyenda-punto-de-golpe').map(p => p.textContent)).toEqual([
      `${LEYENDA_DEL_PUNTO_DE_GOLPE}: Junior`, `${LEYENDA_DEL_PUNTO_DE_GOLPE}: Senior`,
    ])
    const punto = (n: number) => [...screen.getByRole('img', { name: new RegExp(`^Hoyo ${n} `) }).querySelectorAll('span')]
      .filter(s => s.style.width === '8px').map(s => s.style.background) // con color, 8 px (se lee al sol)
    expect(punto(1)).toEqual(['rgb(30, 58, 138)'])
    expect(punto(2)).toEqual(['rgb(154, 52, 18)'])
    expect(screen.getByRole('img', { name: /^Hoyo 2 .* golpe para Senior$/ })).toBeTruthy()
  })
  it('sin golpes en ningún hoyo, sin leyenda (no explica algo que no está)', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1), hoyo(2)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    expect(screen.queryByTestId('leyenda-punto-de-golpe')).toBeNull()
  })
})

// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { LEYENDA_DEL_PUNTO_DE_GOLPE } from '../PuntoDeGolpe'
import { calcularMatchPlay } from '@/golf/formats/match-play'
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

describe('MatchStrip: los 18 hoyos a la vista', () => {
  it('match de 18: nueve por fila y sin deslizar (los hoyos 10-18 quedaban escondidos)', () => {
    const { container } = render(<MatchStrip mr={{ holes: Array.from({ length: 18 }, (_, i) => hoyo(i + 1)) }} nombreA="Tomás" nombreB="Juan" />)
    const tira = screen.getByRole('img', { name: /^Hoyo 18 ·/ }).parentElement!
    expect(tira.childElementCount).toBe(18)
    expect(tira.style.gridTemplateColumns).toBe('repeat(9, minmax(0, 1fr))')
    expect([...container.querySelectorAll<HTMLElement>('*')].some(e => e.style.overflowX === 'auto')).toBe(false)
  })
})

describe('MatchStrip (copa): tantas pelotas como golpes recibe (inbox 10-dic: con 2 palos se veía 1)', () => {
  /** Pelotas bajo la casilla del hoyo: los hijos de la fila de puntos (último hijo de la casilla). */
  const pelotasDelHoyo = (numero: number) => {
    const casilla = screen.getByRole('img', { name: new RegExp(`^Hoyo ${numero} ·`) })
    return casilla.lastElementChild?.childElementCount ?? -1
  }

  it('dibuja 2 pelotas en el hoyo donde el que recibe tiene 2 golpes', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1, 0, 1), hoyo(4, 0, 2), hoyo(5)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    expect(pelotasDelHoyo(1)).toBe(1)
    expect(pelotasDelHoyo(4)).toBe(2)
    expect(pelotasDelHoyo(5)).toBe(0)
  })

  it('a quién va el golpe: A o B según quién recibe (nunca fijo en un lado)', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1, 2, 0), hoyo(2, 0, 1)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    expect(screen.getByRole('img', { name: /^Hoyo 1 ·/ }).getAttribute('aria-label')).toMatch(new RegExp(`con 2 golpes para ${equipos.nombres.a}$`))
    expect(screen.getByRole('img', { name: /^Hoyo 2 ·/ }).getAttribute('aria-label')).toMatch(new RegExp(`con golpe para ${equipos.nombres.b}$`))
    const esperado = document.createElement('span')
    esperado.style.backgroundColor = equipos.texto.a
    const pelotaA = screen.getByRole('img', { name: /^Hoyo 1 ·/ }).lastElementChild?.firstElementChild as HTMLElement
    expect(pelotaA.style.backgroundColor || pelotaA.style.background).toBe(esperado.style.backgroundColor)
  })

  it('las filas de pelotas tienen el mismo alto con y sin golpe (los números quedan alineados)', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1, 0, 2), hoyo(2)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    const alto = (n: number) => (screen.getByRole('img', { name: new RegExp(`^Hoyo ${n} ·`) }).lastElementChild as HTMLElement).style.height
    expect(alto(2)).toBe(alto(1))
  })

  it('las pelotas llevan el color del lado que recibe (así se sabe de quién es el golpe)', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1, 0, 2)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    const casilla = screen.getByRole('img', { name: /^Hoyo 1 ·/ })
    const pelotas = Array.from(casilla.lastElementChild?.children ?? []) as HTMLElement[]
    expect(pelotas).toHaveLength(2)
    // jsdom devuelve el color en rgb: se normaliza el esperado igual.
    const esperado = document.createElement('span')
    esperado.style.backgroundColor = equipos.texto.b
    for (const p of pelotas) expect(p.style.backgroundColor || p.style.background).toBe(esperado.style.backgroundColor)
  })

  it('el lector oye cuántos golpes hay en el hoyo', () => {
    render(<MatchStrip mr={{ holes: [hoyo(1, 1, 0), hoyo(4, 2, 0)] }} nombreA="Tomás" nombreB="Juan" equipos={equipos} />)
    expect(screen.getByRole('img', { name: /^Hoyo 1 ·/ }).getAttribute('aria-label')).toMatch(/con golpe para \S/)
    expect(screen.getByRole('img', { name: /^Hoyo 4 ·/ }).getAttribute('aria-label')).toMatch(/con 2 golpes para \S/)
  })

  it('con los golpes del motor: 9 hoyos, CH 5 vs 15 (Match 3 del Ryder de prueba) → 2 pelotas en el SI 1', () => {
    const si = { 1: 7, 2: 4, 3: 8, 4: 1, 5: 6, 6: 9, 7: 2, 8: 5, 9: 3 } as Record<number, number>
    const hoyos = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: si[i + 1] }))
    const mr = calcularMatchPlay({ 1: 4, 2: 4, 3: 3 }, { 1: 4, 2: 4, 3: 3 }, hoyos, { courseHandicapA: 5, courseHandicapB: 15, totalHoles: 9 })
    render(<MatchStrip mr={mr} nombreA="Alberto Chadwick" nombreB="Sergio Vergara" equipos={equipos} />)
    expect(pelotasDelHoyo(4)).toBe(2)
    expect(pelotasDelHoyo(6)).toBe(1)
  })
})

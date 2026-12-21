import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TablaDeEquipos } from './TablaDeEquipos'
import { MatchStrip, type DueloDeEquipos, type HoyoDelDuelo } from './MatchStrip'

afterEach(cleanup)

const EQUIPOS: DueloDeEquipos = {
  colores: { a: { bg: '#1d4e89', fg: '#fff' }, b: { bg: '#b4471a', fg: '#fff' } },
  texto: { a: '#1d4e89', b: '#b4471a' },
  etiquetas: { a: 'J', b: 'S' },
  nombres: { a: 'Junior', b: 'Senior' },
}
const hoyo = (numero: number, over: Partial<HoyoDelDuelo>): HoyoDelDuelo => ({
  numero, par: 4, grossA: 5, grossB: 5, strokesA: 0, strokesB: 0, netoA: 5, netoB: 5, result: 'halved', matchState: 0, afterMatchEnd: false, ...over,
})
// Hoyo 4: Juan (B) recibe 1 golpe y pierde con 6; hoyo 7: recibe 1 y gana con 5 (círculo naranjo); hoyo 9: recibe 2.
const HOYOS = [
  hoyo(4, { par: 5, grossA: 4, grossB: 6, strokesB: 1, netoB: 5, result: 'won_a', matchState: 1 }),
  hoyo(7, { grossB: 5, strokesB: 1, netoB: 4, result: 'won_b', matchState: 0 }),
  hoyo(9, { grossB: 5, strokesB: 2, netoB: 3, result: 'won_b', matchState: -1 }),
]

/** Las pelotas doradas dentro de un nodo: spans de 6 px rellenos con el oro de texto. */
const pelotas = (el: Element) => [...el.querySelectorAll('span')].filter(s => s.style.width === '6px' && s.style.background === 'var(--brand-on-bg)')

describe('TablaDeEquipos: el golpe de ventaja es la pelota dorada de la tira, no un anillo (inbox 08-dic)', () => {
  it('quien recibe golpe lleva una pelota rellena por golpe bajo el score, y el score no lleva anillo', () => {
    render(<TablaDeEquipos holes={HOYOS} nombreA="Lamarca" nombreB="Juan" equipos={EQUIPOS} />)
    const h4 = screen.getByRole('img', { name: 'Juan: 6, recibe 1 golpe' })
    expect(pelotas(h4)).toHaveLength(1)
    expect([...h4.querySelectorAll('span')].some(s => s.style.boxShadow !== '')).toBe(false)
    expect(pelotas(screen.getByRole('img', { name: 'Juan: 5, ganó el hoyo, recibe 1 golpe' }))).toHaveLength(1)
    expect(pelotas(screen.getByRole('img', { name: 'Juan: 5, ganó el hoyo, recibe 2 golpes' }))).toHaveLength(2)
    // Quien no recibe, sin pelota.
    expect(pelotas(screen.getByRole('img', { name: 'Lamarca: 4, ganó el hoyo' }))).toHaveLength(0)
  })

  it('la pelota va fuera del círculo del ganador: no se pinta sobre el azul ni el naranjo', () => {
    render(<TablaDeEquipos holes={HOYOS} nombreA="Lamarca" nombreB="Juan" equipos={EQUIPOS} />)
    const h7 = screen.getByRole('img', { name: 'Juan: 5, ganó el hoyo, recibe 1 golpe' })
    const circulo = [...h7.querySelectorAll('span')].find(s => s.style.width === '32px') as HTMLElement
    expect(circulo.style.background).toBe('rgb(180, 71, 26)')
    expect(pelotas(circulo)).toHaveLength(0)
  })

  it('la leyenda «Palo» usa la misma pelota', () => {
    render(<TablaDeEquipos holes={HOYOS} nombreA="Lamarca" nombreB="Juan" equipos={EQUIPOS} />)
    expect(pelotas(screen.getByText('Palo'))).toHaveLength(1)
  })

  it('la tira de hoyos dibuja la misma pelota (un solo concepto)', () => {
    render(<MatchStrip mr={{ holes: HOYOS }} nombreA="Lamarca" nombreB="Juan" equipos={EQUIPOS} />)
    // Misma pelota redonda (8 px con color), del color del equipo que recibe el golpe: Senior (revisión LB Open, 10-dic).
    const casilla = screen.getByRole('img', { name: /^Hoyo 4 .* golpe para Senior$/ })
    const puntos = [...casilla.querySelectorAll('span')].filter(s => s.style.width === '8px' && s.style.borderRadius === '50%')
    expect(puntos.map(s => s.style.background)).toEqual(['rgb(180, 71, 26)']) // EQUIPOS.texto.b
  })
})

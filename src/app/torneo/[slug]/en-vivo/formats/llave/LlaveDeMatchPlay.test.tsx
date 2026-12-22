// La vista de la llave en pantalla: abre en la ronda en juego, el botón de cada cruce lleva a la ronda siguiente y
// tocar un cruce con hoyos abre su tira. Los textos de cada fila los fija `llave-texto.test.ts`.
import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { CruceEnVivo, LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { llaveDeEjemplo } from '@/lib/torneo/datos-de-ejemplo'
import LlaveDeMatchPlay, { COPY_LLAVE_SIN_ARMAR, LlaveSinArmar } from './LlaveDeMatchPlay'

const ANA = { id: 'p1', nombre: 'Ana Rojas', siembra: 1 }
const BEA = { id: 'p2', nombre: 'Bea Soto', siembra: 2 }
const base = (c: Partial<CruceEnVivo>): CruceEnVivo => ({ ronda: 1, posicion: 0, a: ANA, b: BEA, ganador: null, decision: null, resultado: null, groupId: 'g', estado: 'sin_empezar', match: null, ...c })

const EN_JUEGO: LlaveEnVivo = {
  tamano: 4, campeon: null,
  rondas: [
    { ronda: 1, nombre: 'Semifinal', cruces: [
      base({ estado: 'en_juego', match: { a: 'p1', b: 'p2', marcador: '1 UP', lider: 'a', jugados: 1, hoyos: [
        { numero: 1, par: 4, golpesA: 4, golpesB: 5, recibeA: 0, recibeB: 0, resultado: 'won_a', estado: 1, trasElCierre: false },
        { numero: 2, par: 4, golpesA: null, golpesB: null, recibeA: 0, recibeB: 0, resultado: 'not_played', estado: 1, trasElCierre: false },
      ] } }),
      base({ posicion: 1, a: { id: 'p3', nombre: 'Cata Díaz', siembra: 3 }, b: { id: 'p4', nombre: 'Dani Paz', siembra: 4 } }),
    ] },
    { ronda: 2, nombre: 'Final', cruces: [base({ ronda: 2, a: null, b: null, groupId: null, estado: 'por_definir' })] },
  ],
}

describe('LlaveDeMatchPlay', () => {
  it('abre en la ronda en juego, con su punto en vivo', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    expect(screen.getByTestId('llave-pestana-1').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('llave-en-juego-1')).toBeTruthy()
    expect(screen.getByTestId('llave-resumen').textContent).toBe('0 de 2 terminados · 1 en juego')
  })
  it('tocar el cruce en juego abre y cierra su tira hoyo a hoyo', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    const fila = screen.getAllByTestId('fila-del-cruce')[0]
    fireEvent.click(fila)
    expect(screen.getByTestId('tira-del-cruce')).toBeTruthy()
    expect(fila.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(fila)
    expect(screen.queryByTestId('tira-del-cruce')).toBeNull()
  })
  it('el botón del cruce lleva a la ronda siguiente', () => {
    render(<LlaveDeMatchPlay llave={EN_JUEGO} />)
    fireEvent.click(screen.getAllByTestId('cruce-siguiente')[0])
    expect(screen.getByTestId('llave-pestana-2').getAttribute('aria-selected')).toBe('true')
    expect(screen.getAllByTestId('cruce-por-definir')[0].textContent).toBe('A. Rojas o B. Soto')
  })
  it('sin campeón no hay bloque de campeón; antes de iniciar no hay resumen ni cruces que se abran', () => {
    render(<LlaveDeMatchPlay llave={llaveDeEjemplo()} />)
    expect(screen.queryByTestId('llave-campeon')).toBeNull()
    expect(screen.queryByTestId('llave-resumen')).toBeNull()
    expect(screen.getAllByTestId('fila-del-cruce').every((f) => f.tagName !== 'BUTTON')).toBe(true)
  })
  it('llave sin armar: el estado vacío', () => {
    render(<LlaveSinArmar />)
    expect(screen.getByTestId('llave-sin-armar').textContent).toBe(COPY_LLAVE_SIN_ARMAR)
  })
})

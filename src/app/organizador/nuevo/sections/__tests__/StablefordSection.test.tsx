// La tabla de puntos propios admite negativos (Stableford modificado). Con `type="number"` el «-» suelto se perdía
// (el valor intermedio es inválido y el campo saltaba a 0) y el teclado numérico de iOS no tiene «-». El campo es
// texto: «-1» queda −1, lo inválido no entra y al salir se normaliza.
import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { render, fireEvent, screen } from '@testing-library/react'
import { StablefordSection } from '../StablefordSection'
import type { TournamentConfig } from '@/lib/draft/types'
import { TABLA_STABLEFORD_OFICIAL } from '@/golf/core/stableford-score'

function Con() {
  const [config, setConfig] = useState({
    format: 'stableford', stableford_config: { points_table: { ...TABLA_STABLEFORD_OFICIAL } },
  } as unknown as TournamentConfig)
  return (
    <>
      <StablefordSection config={config} applyChange={(p) => setConfig((c) => ({ ...c, ...p }))} />
      <output data-testid="tabla">{JSON.stringify(config.stableford_config?.points_table)}</output>
    </>
  )
}
const tabla = () => JSON.parse(screen.getByTestId('tabla').textContent ?? '{}')
const campo = () => screen.getByLabelText('Doble bogey o peor') as HTMLInputElement

describe('StablefordSection', () => {
  it('copy: la oficial con su regla, sin inglés ni «custom»', () => {
    render(<Con />)
    expect(screen.getByText('Oficiales: 5 · 4 · 3 · 2 · 1 · 0 (Regla 21.1).')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/USGA|custom|Default/i)
  })

  it('escribir «-» y luego «-1» deja −1 (el «-» suelto no salta a 0)', () => {
    render(<Con />)
    fireEvent.change(campo(), { target: { value: '-' } })
    expect(campo().value).toBe('-')
    fireEvent.change(campo(), { target: { value: '-1' } })
    fireEvent.blur(campo())
    expect(campo().value).toBe('-1')
    expect(tabla().double_or_worse).toBe(-1)
  })

  it('el campo es texto con un teclado que tiene «-» y mide al menos 44 px', () => {
    render(<Con />)
    expect(campo().type).toBe('text')
    expect(campo().inputMode).not.toBe('numeric')
    expect(campo().style.minHeight).toBe('44px')
  })

  it('lo que no es un entero no entra; un «-» suelto al salir vuelve al valor', () => {
    render(<Con />)
    fireEvent.change(campo(), { target: { value: 'a' } })
    expect(campo().value).toBe('0')
    fireEvent.change(campo(), { target: { value: '-' } })
    fireEvent.blur(campo())
    expect(campo().value).toBe('0')
    expect(tabla().double_or_worse).toBe(0)
  })

  it('fuera de rango se acota a −99..99', () => {
    render(<Con />)
    const eagle = screen.getByLabelText('Eagle') as HTMLInputElement
    fireEvent.change(eagle, { target: { value: '999' } })
    fireEvent.blur(eagle)
    expect(tabla().eagle).toBeLessThanOrEqual(99)
    expect(eagle.value).toBe(String(tabla().eagle))
  })
})

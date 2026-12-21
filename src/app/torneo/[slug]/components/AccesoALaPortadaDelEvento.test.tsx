import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AccesoALaPortadaDelEvento } from './AccesoALaPortadaDelEvento'

describe('AccesoALaPortadaDelEvento', () => {
  it('lleva a la portada con el nombre del evento y un área táctil de 44 px', () => {
    render(<AccesoALaPortadaDelEvento href="/evento/lb-open-abc" nombre="LB Open" />)
    const link = screen.getByTestId('ficha-acceso-portada-evento')
    expect(link.getAttribute('href')).toBe('/evento/lb-open-abc')
    expect(link.textContent).toBe('Ver el evento LB Open →')
    expect(link.style.minHeight).toBe('44px')
  })
})

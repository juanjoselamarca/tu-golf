import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { AvisoSinScores } from './AvisoSinScores'

describe('AvisoSinScores', () => {
  // «Jugadores» no es una pestaña del panel: se nombra y se abre la que tiene la acción.
  it('sin empezar: dice cómo iniciarlo y lleva a Preparar', () => {
    render(<AvisoSinScores motivo="no_empezo" status="open" slug="t" />)
    expect(screen.getByText('El torneo todavía no empieza')).toBeTruthy()
    expect(screen.getByText('Inícialo desde Preparar para anotar scores.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir a Preparar' }).getAttribute('href')).toBe('/organizador/t/jugadores?paso=preparar')
  })

  it('cerrado: ofrece reabrir (el servidor sólo reabre un torneo closed)', () => {
    render(<AvisoSinScores motivo="cerrado" status="closed" slug="t" />)
    expect(screen.getByText('Torneo cerrado')).toBeTruthy()
    expect(screen.getByText(/reábrelo desde Cierre\./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ir a Cierre' }).getAttribute('href')).toBe('/organizador/t/jugadores?paso=cierre')
  })

  // Revisión del PR #588: un torneo publicado decía "reábrelo desde Jugadores" y allá no hay cómo.
  it('publicado: no promete reabrir', () => {
    render(<AvisoSinScores motivo="cerrado" status="published" slug="t" />)
    expect(screen.getByText('Publicado')).toBeTruthy()
    expect(screen.queryByText(/reábrelo/)).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })
})

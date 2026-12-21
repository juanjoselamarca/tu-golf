// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FilaDelJugadorDelGrupo } from './FilaDelJugadorDelGrupo'

describe('FilaDelJugadorDelGrupo', () => {
  it('un HCP plus se muestra con «+», nunca «-2» (formatearHandicap)', () => {
    render(
      <FilaDelJugadorDelGrupo
        nombre="Rodrigo Ochagavía Larraín" grupo="Match 3" aprobado equipo={{ lado: 'B', nombre: 'Senior' }}
        match={{ hcp: -2, sinIndice: false, ventaja: 'Da 12 golpes', recibe: false }} moviendo={false} onTocar={null} onSacar={null}
      />,
    )
    const detalle = screen.getByTestId('detalle-jugador').textContent
    expect(detalle).toContain('HCP +2')
    expect(detalle).not.toContain('-2')
  })
})

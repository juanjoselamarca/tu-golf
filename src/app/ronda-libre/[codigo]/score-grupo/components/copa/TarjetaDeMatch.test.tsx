import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { TarjetaDeMatch } from './TarjetaDeMatch'

afterEach(cleanup)

describe('TarjetaDeMatch', () => {
  it('cabecera «Match N» + estado con el color del equipo que va arriba; filas separadas por una línea', () => {
    render(
      <TarjetaDeMatch titulo="Match 3" estado={{ texto: 'Junior 1 UP', lado: 'A' }} theme={SCORER_THEME}>
        <div>Pérez</div>
        <div>Ross</div>
      </TarjetaDeMatch>,
    )
    expect(screen.getByRole('region', { name: 'Match 3: Junior 1 UP' })).toBeTruthy()
    expect(screen.getByText('Junior 1 UP').style.color).toBe(EQUIPO_DE_COPA.A.texto)
    expect(screen.getAllByRole('separator')).toHaveLength(1)
  })

  it('iguales: gris', () => {
    render(<TarjetaDeMatch titulo="Match 1" estado={{ texto: 'Iguales', lado: null }} theme={SCORER_THEME}><div>x</div></TarjetaDeMatch>)
    expect(screen.getByText('Iguales').style.color).toBe('var(--text-2)')
    expect(screen.queryByRole('separator')).toBeNull()
  })
})

// La tarjeta del torneo cuenta los puntos Stableford con la tabla del torneo (`tablaStableford`); sin ella, la
// oficial (lo de hoy). Un hoyo: birdie en un par 4, sin hándicap.
import { render } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import Scorecard from '../Scorecard'

const HOYOS = [{ numero: 1, par: 4, stroke_index: 1 }]
const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }

function puntosDelBirdie(tabla?: typeof PROPIA) {
  const { container } = render(
    <Scorecard holes={HOYOS} scores={{ '1': 3 }} courseHandicap={0} modo="gross" formato="stableford"
      playerName="Jugador 1" {...(tabla ? { tablaStableford: tabla } : {})} />,
  )
  return container.textContent ?? ''
}

describe('Scorecard — puntos Stableford del torneo', () => {
  it('con la tabla propia: 6 puntos por el birdie', () => {
    const texto = puntosDelBirdie(PROPIA)
    expect(texto).toContain('6pts')
    expect(texto).not.toContain('3pts')
  })
  it('sin tabla: los 3 de siempre', () => {
    const texto = puntosDelBirdie()
    expect(texto).toContain('3pts')
    expect(texto).not.toContain('6pts')
  })
})

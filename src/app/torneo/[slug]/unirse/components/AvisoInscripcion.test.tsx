// @vitest-environment jsdom
// LB-13: cada motivo por el que /unirse no inscribe tiene su copy y una salida que sirve. En borrador la ficha
// del torneo no es pública (un «Ver leaderboard» llevaría a «Página no encontrada»): se ofrece volver a revisar.
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AvisoInscripcionesCerradas } from './AvisoInscripcion'

describe('AvisoInscripcionesCerradas', () => {
  it('borrador: «El organizador todavía no abre el torneo» + «Volver a revisar» (44 px), sin link a la ficha', () => {
    const onRevisar = vi.fn()
    render(<AvisoInscripcionesCerradas motivo="borrador" slug="copa" onRevisar={onRevisar} />)
    expect(screen.getByText('El organizador todavía no abre el torneo')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /leaderboard/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a revisar' }))
    expect(onRevisar).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['cerrado', 'Las inscripciones de este torneo están cerradas'],
    ['fecha_vencida', 'La fecha de este torneo ya pasó'],
  ] as const)('%s: su título y el link al leaderboard', (motivo, titulo) => {
    render(<AvisoInscripcionesCerradas motivo={motivo} slug="copa" onRevisar={() => {}} />)
    expect(screen.getByText(titulo)).toBeTruthy()
    expect((screen.getByRole('link', { name: /Ver leaderboard/ }) as HTMLAnchorElement).getAttribute('href')).toBe('/torneo/copa')
    expect(screen.queryByRole('button', { name: 'Volver a revisar' })).toBeNull()
  })
})

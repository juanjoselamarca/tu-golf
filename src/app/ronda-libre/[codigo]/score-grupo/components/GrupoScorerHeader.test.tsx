import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { GrupoScorerHeader } from './GrupoScorerHeader'

const cabecera = (courseName: string) => render(
  <GrupoScorerHeader currentHole={3} modoLabel="Scramble" courseName={courseName} anotadorNombre="Cata Sim Undurraga"
    maxThru={2} totalHoles={9} onExit={vi.fn()} theme={SCORER_THEME} />,
)

describe('GrupoScorerHeader', () => {
  it('cancha de nombre largo: va corta (sin recorrido, género ni «C.G.») y el anotador sigue en la línea', () => {
    cabecera('C.G. Los Leones - Los Leones (VARONES)')
    expect(screen.getByText('Los Leones')).toBeTruthy()
    expect(screen.queryByText(/VARONES|C\.G\./)).toBeNull()
    expect(screen.getByLabelText('Anotador de la ronda: Cata Sim Undurraga')).toBeTruthy()
  })
})

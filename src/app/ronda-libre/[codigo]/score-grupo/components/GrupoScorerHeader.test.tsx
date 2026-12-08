import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { GrupoScorerHeader, ETIQUETA_SALIR_DEL_SCORER } from './GrupoScorerHeader'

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

  it('salir es una ✕ de 44 px con nombre (no una flecha que se confunde con «← Anterior») y llama a onExit', () => {
    const onExit = vi.fn()
    render(<GrupoScorerHeader currentHole={3} modoLabel="Scramble" courseName="Los Leones" anotadorNombre=""
      maxThru={2} totalHoles={9} onExit={onExit} theme={SCORER_THEME} />)
    const boton = screen.getByRole('button', { name: ETIQUETA_SALIR_DEL_SCORER })
    expect(boton.textContent).not.toContain('←')
    expect(boton.querySelector('svg')).toBeTruthy()
    expect(boton.style.width).toBe('44px')
    expect(boton.style.height).toBe('44px')
    fireEvent.click(boton)
    expect(onExit).toHaveBeenCalledTimes(1)
  })
})

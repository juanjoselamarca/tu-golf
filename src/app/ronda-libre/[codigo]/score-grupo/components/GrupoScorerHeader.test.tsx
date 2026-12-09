import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { GrupoScorerHeader, ETIQUETA_SALIR_DEL_SCORER } from './GrupoScorerHeader'

const cabecera = (courseName: string) => render(
  <GrupoScorerHeader currentHole={3} modoLabel="Scramble" courseName={courseName} anotadorNombre="Cata Sim Undurraga"
    maxThru={2} totalHoles={9} onExit={vi.fn()} theme={SCORER_THEME} />,
)

describe('GrupoScorerHeader', () => {
  it('cancha de nombre largo: va sin recorrido ni género, con el nombre oficial completo («C.G.» incluido), y el anotador sigue en la línea', () => {
    cabecera('C.G. Los Leones - Los Leones (VARONES)')
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(screen.queryByText(/VARONES/)).toBeNull()
    expect(screen.getByLabelText('Anotador de la ronda: Cata Sim Undurraga')).toBeTruthy()
  })

  it('el nombre escrito a mano se muestra como el oficial FedeGolf', () => {
    cabecera('Club de Golf La Dehesa — Norte')
    expect(screen.getByText('C.G. La Dehesa')).toBeTruthy()
  })

  it('salir es la flecha lucide del diseño v26, de 44 px y con nombre, y llama a onExit', () => {
    const onExit = vi.fn()
    render(<GrupoScorerHeader currentHole={3} modoLabel="Scramble" courseName="Los Leones" anotadorNombre=""
      maxThru={2} totalHoles={9} onExit={onExit} theme={SCORER_THEME} />)
    const boton = screen.getByRole('button', { name: ETIQUETA_SALIR_DEL_SCORER })
    expect(boton.textContent).toBe('')
    expect(boton.querySelector('svg')).toBeTruthy()
    expect(boton.style.width).toBe('44px')
    expect(boton.style.height).toBe('44px')
    fireEvent.click(boton)
    expect(onExit).toHaveBeenCalledTimes(1)
  })
})

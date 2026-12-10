import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { GrupoScorerHeader, ETIQUETA_SALIR_DEL_SCORER } from './GrupoScorerHeader'

const cabecera = (modoLabel: string) => render(
  <GrupoScorerHeader currentHole={3} modoLabel={modoLabel} anotadorNombre="Cata Sim Undurraga"
    maxThru={2} totalHoles={9} onExit={vi.fn()} theme={SCORER_THEME} />,
)

describe('GrupoScorerHeader', () => {
  it('la modalidad va entera, en texto de 13 px, y el anotador sigue en la línea (inbox 10-dic: «SCRAMBL…»)', () => {
    cabecera('Fourball Neto · 85 %')
    const modalidad = screen.getByTestId('scorer-modalidad')
    expect(modalidad.textContent).toBe('Fourball Neto · 85 %')
    expect(modalidad.style.flexShrink).toBe('0')
    expect(screen.getByLabelText('Anotador de la ronda: Cata Sim Undurraga')).toBeTruthy()
    expect(screen.getByText('HOYO 3')).toBeTruthy()
  })

  it('ningún texto del header bajo el piso de 13 px (DESIGN §4)', () => {
    const { container } = cabecera('Scramble Neto')
    for (const el of container.querySelectorAll<HTMLElement>('[style*="font-size"]')) {
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(13)
    }
  })

  it('salir es la flecha lucide del diseño v26, de 44 px y con nombre, y llama a onExit', () => {
    const onExit = vi.fn()
    render(<GrupoScorerHeader currentHole={3} modoLabel="Scramble" anotadorNombre=""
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

// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { ChipGanaElHoyo, ALTO_CHIP_GANA_EL_HOYO } from './ChipGanaElHoyo'

afterEach(cleanup)

describe('«Gana el hoyo»: la píldora visible mide 44 px y es toda el área de toque (UX LB P1)', () => {
  it('píldora de 44 px, sin márgenes negativos que la fila siguiente tape', () => {
    render(<ChipGanaElHoyo gano={false} porConfirmar={false} onTocar={() => {}} theme={SCORER_THEME} />)
    const boton = screen.getByRole('button', { name: 'Gana el hoyo' }) as HTMLButtonElement
    const pildora = boton.firstElementChild as HTMLElement
    expect(ALTO_CHIP_GANA_EL_HOYO).toBe('44px')
    expect(pildora.style.height).toBe('44px')
    expect(boton.style.minHeight).toBe('44px')
    expect(boton.style.margin).not.toMatch(/-/)
  })
  it('ganado y por confirmar mantienen el alto; el toque llama a onTocar', () => {
    const onTocar = vi.fn()
    const { rerender } = render(<ChipGanaElHoyo gano porConfirmar={false} onTocar={onTocar} theme={SCORER_THEME} />)
    expect((screen.getByRole('button').firstElementChild as HTMLElement).style.height).toBe('44px')
    rerender(<ChipGanaElHoyo gano={false} porConfirmar onTocar={onTocar} theme={SCORER_THEME} />)
    const boton = screen.getByRole('button', { name: 'Gana el hoyo: toca otra vez para confirmar' })
    expect((boton.firstElementChild as HTMLElement).style.height).toBe('44px')
    fireEvent.click(boton)
    expect(onTocar).toHaveBeenCalledTimes(1)
  })
})

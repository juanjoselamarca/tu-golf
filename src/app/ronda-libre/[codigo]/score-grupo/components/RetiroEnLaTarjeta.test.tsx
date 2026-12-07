// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { BotonSeRetiro, ESTILO_AREA_SE_RETIRO } from './RetiroEnLaTarjeta'

afterEach(cleanup)

describe('«Se retiró»: discreto, pero con 44 px tocables de verdad (UX LB P1)', () => {
  it('el área mide 44 × 44 y queda encima de lo que solapa (no la tapa la línea de nombres que viene después)', () => {
    render(<BotonSeRetiro etiqueta="Se retiró" nombre="P1 Lamarca" disabled={false} onClick={() => {}} />)
    const boton = screen.getByRole('button', { name: 'Se retiró: P1 Lamarca' }) as HTMLButtonElement
    expect(boton.style.minHeight).toBe('44px')
    expect(boton.style.minWidth).toBe('44px')
    // Sin posición propia, la franja que el margen negativo solapa es de la línea siguiente y el toque cae en ella.
    expect(boton.style.position).toBe('relative')
    expect(Number(boton.style.zIndex)).toBeGreaterThan(0)
    // El margen negativo de cada lado no puede comerse más que lo que sobra sobre el texto de 13 px (44 − 2·14 = 16).
    expect(ESTILO_AREA_SE_RETIRO.margin).toBe('-14px 0')
    expect(boton.style.flexShrink).toBe('0')
  })
  it('abre la hoja de confirmación (no retira solo): solo llama a onClick', () => {
    const onClick = vi.fn()
    render(<BotonSeRetiro etiqueta="Se retiró" nombre="P1 Lamarca" disabled={false} onClick={onClick} />)
    fireEvent.click(screen.getByRole('button', { name: 'Se retiró: P1 Lamarca' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

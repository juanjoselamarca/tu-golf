// @vitest-environment jsdom
// El error de un campo se anuncia (role="alert") y se lee a 14 px, en crear y en editar (revisión Fable 11b, P2:
// el editor viejo los tenía así y los pasos los dejaban en 12 px sin anunciar).
import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { InlineFieldError } from './InlineFieldError'

afterEach(cleanup)

describe('InlineFieldError', () => {
  it('con motivo: alerta a 14 px en el color de error, con el id que enlaza el input', () => {
    render(<InlineFieldError state={{ message: 'El nombre es obligatorio.', id: 'field-error-name', inputProps: {}, borderStyle: {} }} />)
    const alerta = screen.getByRole('alert')
    expect(alerta.textContent).toBe('El nombre es obligatorio.')
    expect(alerta.id).toBe('field-error-name')
    expect(alerta.style.fontSize).toBe('14px')
    expect(alerta.style.color).toBe('var(--error-fg)')
  })

  it('sin motivo no dibuja nada', () => {
    const { container } = render(<InlineFieldError state={{ message: null, id: 'x', inputProps: {}, borderStyle: {} }} />)
    expect(container.innerHTML).toBe('')
  })
})

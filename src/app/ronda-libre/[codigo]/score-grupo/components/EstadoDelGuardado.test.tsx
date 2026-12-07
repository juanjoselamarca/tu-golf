import { describe, it, expect, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { EstadoDelGuardado, vistaDelGuardado } from './EstadoDelGuardado'

afterEach(cleanup)

const nada = { sinEnviar: false, porEnviar: false, huboGuardado: false }

describe('vistaDelGuardado', () => {
  it('sin enviar gana a todo; luego enviando; «guardado» solo tras un envío aceptado', () => {
    expect(vistaDelGuardado('saving', { ...nada, sinEnviar: true })).toBe('sin_enviar')
    expect(vistaDelGuardado('error', nada)).toBe('sin_enviar')
    expect(vistaDelGuardado('saving', { ...nada, huboGuardado: true })).toBe('enviando')
    expect(vistaDelGuardado('saved', nada)).toBe('guardado')
    expect(vistaDelGuardado('idle', { ...nada, huboGuardado: true })).toBe('guardado')
    expect(vistaDelGuardado('idle', nada)).toBeNull()
  })
  it('con golpes recién anotados que aún no salen, no dice «guardado»', () => {
    expect(vistaDelGuardado('idle', { ...nada, porEnviar: true, huboGuardado: true })).toBeNull()
  })
})

describe('EstadoDelGuardado', () => {
  it('el hueco de 44 px está siempre, aunque no haya ícono (el encabezado no se corre)', () => {
    const { container } = render(<EstadoDelGuardado estado="idle" sinEnviar={false} porEnviar={false} />)
    const hueco = container.firstElementChild as HTMLElement
    expect(hueco.style.width).toBe('44px')
    expect(screen.queryByTestId('estado-del-guardado')).toBeNull()
  })

  it('tras guardar sigue diciendo «Guardado» cuando el hook vuelve a reposo, con nombre y no solo color', () => {
    const { rerender } = render(<EstadoDelGuardado estado="saved" sinEnviar={false} porEnviar={false} />)
    rerender(<EstadoDelGuardado estado="idle" sinEnviar={false} porEnviar={false} />)
    const b = screen.getByTestId('estado-del-guardado')
    expect(b.dataset.vista).toBe('guardado')
    expect(b.getAttribute('aria-label')).toBe('Guardado. Tus golpes ya están en el servidor.')
    expect(parseInt(b.style.width, 10)).toBeGreaterThanOrEqual(44)
    expect(parseInt(b.style.height, 10)).toBeGreaterThanOrEqual(44)
  })

  it('sin enviar: al tocarlo dice en palabras qué pasa', () => {
    render(<EstadoDelGuardado estado="idle" sinEnviar porEnviar={false} />)
    expect(screen.queryByRole('note')).toBeNull()
    fireEvent.click(screen.getByTestId('estado-del-guardado'))
    expect(screen.getByRole('note').textContent).toBe('Sin enviar. Tus golpes quedan en este teléfono y se envían solos cuando vuelva la señal.')
  })
})

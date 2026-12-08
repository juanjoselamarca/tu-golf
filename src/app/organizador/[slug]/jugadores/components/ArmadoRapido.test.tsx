// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ArmadoRapido } from './ArmadoRapido'

const sinPareja = [
  { id: 'a', nombre: 'Juan Lamarca', indice: 12.4 },
  { id: 'b', nombre: 'Tomás Lamarca', indice: null },
  { id: 'c', nombre: 'Max Undurraga', indice: 3 },
]

describe('ArmadoRapido · parejas de a dos toques', () => {
  it('toca a uno (queda marcado), toca a otro y arma la pareja con los dos', async () => {
    const onArmar = vi.fn(async () => true)
    render(<ArmadoRapido copa={null} parejas={{ sinPareja, onArmar }} salidas={null} ocupado={null} />)
    expect(screen.getByRole('status').textContent).toBe('Toca a uno y después a su pareja.')
    expect(screen.getByText('Índice 12.4')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    expect(screen.getByRole('status').textContent).toBe('Elige con quién juega Juan Lamarca')
    expect(screen.getByRole('button', { name: /Juan Lamarca/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Tomás Lamarca/ }))
    await waitFor(() => expect(onArmar).toHaveBeenCalledWith('a', 'b'))
  })

  it('tocar de nuevo al marcado lo desmarca; si la pareja no se guarda, vuelve a quedar marcado', async () => {
    const onArmar = vi.fn(async () => false)
    render(<ArmadoRapido copa={null} parejas={{ sinPareja, onArmar }} salidas={null} ocupado={null} />)
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    expect(screen.getByRole('status').textContent).toBe('Toca a uno y después a su pareja.')
    fireEvent.click(screen.getByRole('button', { name: /Max Undurraga/ }))
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Elige con quién juega Max Undurraga'))
  })
})

describe('ArmadoRapido · copa y salidas', () => {
  it('«Armar matches» con cuántos quedan y el aviso de los sin equipo; el atajo de salidas dice qué hace', () => {
    const onArmar = vi.fn()
    const onCompletar = vi.fn()
    render(<ArmadoRapido copa={{ libres: 12, sinEquipo: 1, onArmar }} parejas={null} salidas={{ detalle: 'Desde las 08:00.', onCompletar }} ocupado={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Armar matches (12 jugadores)' }))
    expect(onArmar).toHaveBeenCalled()
    expect(screen.getByText('Hay 1 inscrito sin equipo: elige su equipo en Inscritos.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Poner horarios y anotadores' }))
    expect(onCompletar).toHaveBeenCalled()
  })

  it('sin nada que armar ni salidas no ocupa lugar', () => {
    const { container } = render(<ArmadoRapido copa={{ libres: 0, sinEquipo: 0, onArmar: vi.fn() }} parejas={{ sinPareja: [], onArmar: vi.fn() }} salidas={null} ocupado={null} />)
    expect(container.innerHTML).toBe('')
  })
})

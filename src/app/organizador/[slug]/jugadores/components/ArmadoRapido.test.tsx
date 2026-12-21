// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ArmadoRapido } from './ArmadoRapido'

const sinPareja = [
  { id: 'a', nombre: 'Juan Lamarca', etiqueta: 'Índice 12.4' },
  { id: 'b', nombre: 'Tomás Lamarca', etiqueta: 'Sin índice' },
  { id: 'c', nombre: 'Max Undurraga', etiqueta: 'HCP 3' },
]

describe('ArmadoRapido · parejas de a dos toques', () => {
  it('toca a uno (queda marcado), toca a otro y arma la pareja con los dos', async () => {
    const onArmar = vi.fn(async () => true)
    render(<ArmadoRapido copa={null} parejas={{ sinPareja, onArmar }} ocupado={null} />)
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
    render(<ArmadoRapido copa={null} parejas={{ sinPareja, onArmar }} ocupado={null} />)
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    expect(screen.getByRole('status').textContent).toBe('Toca a uno y después a su pareja.')
    fireEvent.click(screen.getByRole('button', { name: /Max Undurraga/ }))
    fireEvent.click(screen.getByRole('button', { name: /Juan Lamarca/ }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Elige con quién juega Max Undurraga'))
  })
})

describe('ArmadoRapido · copa y salidas', () => {
  it('«Armar matches» secundario mientras hay tees por confirmar: contorno, no dorado', () => {
    render(<ArmadoRapido copa={{ libres: 12, sinEquipo: 0, onArmar: () => {} }} parejas={null} ocupado={null} secundario />)
    const boton = screen.getByRole('button', { name: /Armar matches/ })
    expect(boton.style.background).toBe('transparent')
    expect(boton.style.border).toContain('var(--brand-on-bg)')
  })

  it('«Armar matches» con cuántos quedan y el aviso de los sin equipo', () => {
    const onArmar = vi.fn()
    render(<ArmadoRapido copa={{ libres: 12, sinEquipo: 1, onArmar }} parejas={null} ocupado={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Armar matches (12 jugadores)' }))
    expect(onArmar).toHaveBeenCalled()
    expect(screen.getByText('Hay 1 inscrito sin equipo: elige su equipo en Inscritos.')).toBeTruthy()
  })

  it('sin nada que armar no ocupa lugar', () => {
    const { container } = render(<ArmadoRapido copa={{ libres: 0, sinEquipo: 0, onArmar: vi.fn() }} parejas={{ sinPareja: [], onArmar: vi.fn() }} ocupado={null} />)
    expect(container.innerHTML).toBe('')
  })
})

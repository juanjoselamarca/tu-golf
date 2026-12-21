import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { EstadoBusquedaPerfil } from '../EstadoBusquedaPerfil'

const base = { search: 'Cata Sim', searching: false, failed: false, abierto: true, cantidad: 0 }

describe('EstadoBusquedaPerfil — la búsqueda nunca queda en silencio', () => {
  it('mientras busca dice «Buscando…»', () => {
    render(<EstadoBusquedaPerfil {...base} searching />)
    expect(screen.getByRole('status').textContent).toBe('Buscando…')
  })

  it('si el servidor falla (p. ej. tope de búsquedas) pide reintentar', () => {
    render(<EstadoBusquedaPerfil {...base} failed />)
    expect(screen.getByRole('status').textContent).toMatch(/No se pudo buscar/)
  })

  it('sin resultados usa el texto del formulario (camino «A mano»)', () => {
    render(<EstadoBusquedaPerfil {...base} sinResultados="Agrégalo en «A mano»." />)
    expect(screen.getByRole('status').textContent).toBe('Agrégalo en «A mano».')
  })

  it('sin texto propio dice «Sin resultados para «…»»', () => {
    render(<EstadoBusquedaPerfil {...base} />)
    expect(screen.getByRole('status').textContent).toBe('Sin resultados para «Cata Sim».')
  })

  it('con resultados o con la lista cerrada no dice nada', () => {
    const { rerender } = render(<EstadoBusquedaPerfil {...base} cantidad={2} />)
    expect(screen.getByRole('status').textContent).toBe('')
    rerender(<EstadoBusquedaPerfil {...base} abierto={false} />)
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('con menos de 2 letras no aparece', () => {
    render(<EstadoBusquedaPerfil {...base} search="C" searching />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

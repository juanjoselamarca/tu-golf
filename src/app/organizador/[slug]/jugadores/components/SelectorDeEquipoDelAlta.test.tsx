import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SelectorDeEquipoDelAlta } from './SelectorDeEquipoDelAlta'

const cats = [{ id: 'j', name: 'Junior' }, { id: 's', name: 'Senior' }]

describe('SelectorDeEquipoDelAlta', () => {
  it('marca el equipo elegido y deja cambiarlo', () => {
    const onElegir = vi.fn()
    render(<SelectorDeEquipoDelAlta categorias={cats} elegida="j" onElegir={onElegir} etiqueta="Equipo" />)
    expect(screen.getByRole('radio', { name: 'Junior' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('radio', { name: 'Senior' }))
    expect(onElegir).toHaveBeenCalledWith('s')
  })

  it('con una sola categoría no aparece', () => {
    const { container } = render(<SelectorDeEquipoDelAlta categorias={[cats[0]]} elegida="j" onElegir={vi.fn()} etiqueta="Categoría" />)
    expect(container.textContent).toBe('')
  })
})

describe('SelectorDeEquipoDelAlta · sin elegir', () => {
  it('en la copa no viene ninguno marcado y, al pedirlo, dice que falta el equipo', () => {
    render(<SelectorDeEquipoDelAlta categorias={cats} elegida="" onElegir={vi.fn()} etiqueta="Equipo" pidiendo />)
    expect(screen.getAllByRole('radio').every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
    expect(screen.getByRole('alert').textContent).toBe('Elige el equipo antes de agregarlo.')
  })
})

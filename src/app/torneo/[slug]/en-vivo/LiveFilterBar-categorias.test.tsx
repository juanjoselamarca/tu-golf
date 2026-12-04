import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import LiveFilterBar from './LiveFilterBar'

const base = {
  groups: [{ id: 'g1', name: 'Grupo 1' }], selectedCategory: null, selectedGroup: null,
  myViewEnabled: false, canEnableMyView: false,
  onCategoryChange: vi.fn(), onGroupChange: vi.fn(), onMyViewToggle: vi.fn(), onTVMode: vi.fn(),
}

describe('LiveFilterBar — filtro de categoría', () => {
  it('sin categorías con jugadores (camino de ronda libre): no se ofrece (sólo vaciaría el board)', () => {
    render(<LiveFilterBar {...base} categories={[]} />)
    expect(screen.queryByLabelText('Categoría')).toBeNull()
    expect(screen.getByLabelText('Grupo')).toBeTruthy()
  })
  it('con categorías: se ofrece', () => {
    render(<LiveFilterBar {...base} categories={[{ id: 'c1', name: 'Damas' }]} />)
    expect(screen.getByLabelText('Categoría')).toBeTruthy()
  })
})

describe('LiveFilterBar — sin nada que filtrar (copa Ryder: grupos ocultos)', () => {
  it('sin grupos no muestra un selector con solo «Todos»', () => {
    render(<LiveFilterBar {...base} groups={[]} categories={[{ id: 'c1', name: 'Damas' }]} />)
    expect(screen.queryByLabelText('Grupo')).toBeNull()
  })
  it('sin categorías, grupos, «Solo mi grupo» ni TV: la barra no se pinta', () => {
    const { container } = render(<LiveFilterBar {...base} groups={[]} categories={[]} onTVMode={undefined} />)
    expect(container.firstChild).toBeNull()
  })
  it('solo el Modo TV: el botón suelto, sin la tarjeta vacía alrededor', () => {
    const { container } = render(<LiveFilterBar {...base} groups={[]} categories={[]} />)
    expect(screen.getByRole('button', { name: 'TV mode' })).toBeTruthy()
    expect((container.firstChild as HTMLElement).style.background).toBe('')
  })
})

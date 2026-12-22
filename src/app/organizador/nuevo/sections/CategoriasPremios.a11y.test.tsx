// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { TournamentConfig } from '@/lib/draft/types'

vi.mock('../hooks/useCourseTeeNames', () => ({ useCourseTeeNames: () => ({}) }))

import { CategoriasSection } from './CategoriasSection'
import { PremiosSection } from './PremiosSection'

afterEach(cleanup)

const conCategoria = (handicap_min: number, handicap_max: number) =>
  ({
    format: 'stroke_play',
    rounds: [],
    categories: [{ id: 'c1', name: 'General', handicap_min, handicap_max, gender: null }],
  }) as unknown as TournamentConfig

describe('Categorías: rango de HCP al revés', () => {
  it('marca los dos campos como inválidos (el editor los pinta rojo por aria-invalid)', () => {
    render(<CategoriasSection config={conCategoria(20, 10)} applyChange={vi.fn()} />)
    expect(screen.getByLabelText('HCP min').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByLabelText('HCP max').getAttribute('aria-invalid')).toBe('true')
  })

  it('con el rango bien, ninguno queda inválido', () => {
    render(<CategoriasSection config={conCategoria(0, 54)} applyChange={vi.fn()} />)
    expect(screen.getByLabelText('HCP min').getAttribute('aria-invalid')).toBeNull()
    expect(screen.getByLabelText('HCP max').getAttribute('aria-invalid')).toBeNull()
  })
})

describe('Premios: cada «Eliminar» dice cuál premio borra', () => {
  it('con dos premios, dos nombres accesibles distintos', () => {
    const config = {
      format: 'stroke_play',
      rounds: [],
      categories: [],
      prizes: [
        { id: 'p1', type: 'category', description: 'Primer lugar', category_id: null, hole_number: null, kind: null },
        { id: 'p2', type: 'category', description: '', category_id: null, hole_number: null, kind: null },
      ],
    } as unknown as TournamentConfig
    render(<PremiosSection config={config} applyChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Eliminar premio Primer lugar' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Eliminar premio 2' })).toBeTruthy()
  })
})

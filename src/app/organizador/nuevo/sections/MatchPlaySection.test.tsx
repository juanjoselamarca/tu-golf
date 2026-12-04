// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { TournamentConfig } from '@/lib/draft/types'
import { MatchPlaySection } from './MatchPlaySection'
import { CategoriasSection } from './CategoriasSection'

const cat = (id: string, name: string) => ({ id, name, handicap_min: null, handicap_max: null, gender: null, default_tee_color: '' })
const cfg = (categories: unknown[], format = 'match_play') =>
  ({ format, modo: 'neto', prizes: [], rounds: [], categories, match_play_config: { bracket_mode: 'single_elimination', extra_holes_on_tie: true } } as unknown as TournamentConfig)
const selector = () => screen.getByLabelText('¿Cómo se juega?') as HTMLSelectElement

afterEach(cleanup)

describe('MatchPlaySection — por equipos (copa)', () => {
  it('ofrece «Por equipos (copa)» junto a las llaves', () => {
    render(<MatchPlaySection config={cfg([cat('a', 'General')])} applyChange={vi.fn()} />)
    expect(screen.getByRole('option', { name: 'Por equipos (copa)' })).toBeTruthy()
    expect(selector().value).toBe('single_elimination')
    expect(screen.getByText('Hoyos de desempate si quedan iguales')).toBeTruthy()
  })

  it('al elegirla deja exactamente dos equipos: conserva la categoría que había y crea «Equipo 2»', () => {
    const applyChange = vi.fn()
    render(<MatchPlaySection config={cfg([cat('a', 'Junior')])} applyChange={applyChange} />)
    fireEvent.change(selector(), { target: { value: 'por_equipos' } })
    const patch = applyChange.mock.calls[0][0].categories
    expect(patch).toHaveLength(1)
    expect(patch[0].name).toBe('Equipo 2')
  })

  it('con dos categorías ES una copa: pide «Equipo 1» y «Equipo 2», sin hoyos de desempate', () => {
    const applyChange = vi.fn()
    render(<MatchPlaySection config={cfg([cat('a', 'Junior'), cat('b', 'Senior')])} applyChange={applyChange} />)
    expect(selector().value).toBe('por_equipos')
    expect((screen.getByLabelText('Equipo 1') as HTMLInputElement).value).toBe('Junior')
    expect((screen.getByLabelText('Equipo 2') as HTMLInputElement).value).toBe('Senior')
    expect(screen.queryByText('Hoyos de desempate si quedan iguales')).toBeNull()
    fireEvent.change(screen.getByLabelText('Equipo 2'), { target: { value: 'Seniors' } })
    expect(applyChange.mock.calls[0][0].categories.map((c: { name: string }) => c.name)).toEqual(['Junior', 'Seniors'])
  })

  it('al volver a una llave queda UNA categoría (con dos el motor la seguiría tratando como copa)', () => {
    const applyChange = vi.fn()
    render(<MatchPlaySection config={cfg([cat('a', 'Junior'), cat('b', 'Senior')])} applyChange={applyChange} />)
    fireEvent.change(selector(), { target: { value: 'round_robin' } })
    expect(applyChange.mock.calls[0][0].categories).toEqual([{ id: 'b', _delete: true }])
    expect(applyChange.mock.calls[0][0].match_play_config.bracket_mode).toBe('round_robin')
    expect(applyChange).toHaveBeenCalledTimes(1)
  })

  it('en una copa la sección Categorías no se muestra; en un torneo normal sí', () => {
    render(<CategoriasSection config={cfg([cat('a', 'Junior'), cat('b', 'Senior')])} applyChange={vi.fn()} />)
    expect(screen.queryByText('Categorías')).toBeNull()
    cleanup()
    render(<CategoriasSection config={cfg([cat('a', 'Damas'), cat('b', 'Varones')], 'stroke_play')} applyChange={vi.fn()} />)
    expect(screen.getByText('Categorías')).toBeTruthy()
  })
})

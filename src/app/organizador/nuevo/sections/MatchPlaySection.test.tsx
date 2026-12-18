// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { TournamentConfig } from '@/lib/draft/types'
import { MatchPlaySection } from './MatchPlaySection'
import { CategoriasSection } from './CategoriasSection'

const cat = (id: string, name: string) => ({ id, name, handicap_min: null, handicap_max: null, gender: null, default_tee_color: '' })
const cfg = (categories: unknown[], format = 'match_play') =>
  ({ format, modo: 'neto', prizes: [], rounds: [], categories, match_play_config: { bracket_mode: 'single_elimination', extra_holes_on_tie: true } } as unknown as TournamentConfig)
const variante = (nombre: string) => screen.getByRole('radio', { name: nombre })

afterEach(cleanup)

describe('MatchPlaySection — «¿Cómo se juega?» Dos equipos / Uno contra uno', () => {
  it('ofrece solo lo que el torneo juega: Dos equipos y Uno contra uno (sin llaves)', () => {
    render(<MatchPlaySection config={cfg([cat('a', 'General')])} applyChange={vi.fn()} variante="juegan" />)
    const opciones = within(screen.getByRole('radiogroup', { name: '¿Cómo se juega?' })).getAllByRole('radio')
    expect(opciones.map((o) => o.getAttribute('aria-label'))).toEqual(['Dos equipos', 'Uno contra uno'])
    expect(variante('Uno contra uno').getAttribute('aria-checked')).toBe('true')
    expect(screen.queryByText(/Eliminación|Round robin|Todos contra todos/)).toBeNull()
  })

  it('«Dos equipos» deja exactamente dos equipos: conserva la categoría que había y crea «Equipo 2»', () => {
    const applyChange = vi.fn()
    render(<MatchPlaySection config={cfg([cat('a', 'Junior')])} applyChange={applyChange} variante="juegan" />)
    fireEvent.click(variante('Dos equipos'))
    const patch = applyChange.mock.calls[0][0].categories
    expect(patch).toHaveLength(1)
    expect(patch[0].name).toBe('Equipo 2')
  })

  it('con dos categorías ES una copa: «Dos equipos» marcado, pide «Equipo 1» y «Equipo 2»', () => {
    const applyChange = vi.fn()
    render(<MatchPlaySection config={cfg([cat('a', 'Junior'), cat('b', 'Senior')])} applyChange={applyChange} variante="juegan" />)
    expect(variante('Dos equipos').getAttribute('aria-checked')).toBe('true')
    expect((screen.getByLabelText('Equipo 1') as HTMLInputElement).value).toBe('Junior')
    expect((screen.getByLabelText('Equipo 2') as HTMLInputElement).value).toBe('Senior')
    fireEvent.change(screen.getByLabelText('Equipo 2'), { target: { value: 'Seniors' } })
    expect(applyChange.mock.calls[0][0].categories.map((c: { name: string }) => c.name)).toEqual(['Junior', 'Seniors'])
  })

  it('«Uno contra uno» escribe lo que escribía «1 vs 1»: el modo y UNA categoría (con dos seguiría siendo copa)', () => {
    const applyChange = vi.fn()
    render(<MatchPlaySection config={cfg([cat('a', 'Junior'), cat('b', 'Senior')])} applyChange={applyChange} variante="juegan" />)
    fireEvent.click(variante('Uno contra uno'))
    expect(applyChange.mock.calls[0][0].categories).toEqual([{ id: 'b', _delete: true }])
    expect(applyChange.mock.calls[0][0].match_play_config.bracket_mode).toBe('one_vs_one')
    expect(applyChange).toHaveBeenCalledTimes(1)
  })

  it('«Ver ejemplo» junto a la pregunta', () => {
    const onVerEjemplo = vi.fn()
    render(<MatchPlaySection config={cfg([])} applyChange={vi.fn()} variante="juegan" onVerEjemplo={onVerEjemplo} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver ejemplo' }))
    expect(onVerEjemplo).toHaveBeenCalled()
  })

  it('en «Más opciones» queda el desempate de los matches sueltos; en la copa, nada', () => {
    render(<MatchPlaySection config={cfg([cat('a', 'General')])} applyChange={vi.fn()} variante="llaves" />)
    expect(screen.getByText('Hoyos de desempate si quedan iguales')).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    cleanup()
    const { container } = render(<MatchPlaySection config={cfg([cat('a', 'A'), cat('b', 'B')])} applyChange={vi.fn()} variante="llaves" />)
    expect(container.textContent).toBe('')
  })

  it('en una copa la sección Categorías no se muestra; en un torneo normal sí', () => {
    render(<CategoriasSection config={cfg([cat('a', 'Junior'), cat('b', 'Senior')])} applyChange={vi.fn()} />)
    expect(screen.queryByText('Categorías')).toBeNull()
    cleanup()
    render(<CategoriasSection config={cfg([cat('a', 'Damas'), cat('b', 'Varones')], 'stroke_play')} applyChange={vi.fn()} />)
    expect(screen.getByText('Categorías')).toBeTruthy()
  })
})

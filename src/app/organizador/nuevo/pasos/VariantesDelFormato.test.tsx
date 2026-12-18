// Variantes del paso 3 en Stroke Play y Stableford: «Juegan» Individual / Por categorías escribe lo mismo que
// «+ Agregar categoría» / «Eliminar» en «Más opciones → Categorías». «Puntos por hoyo» está apagado (18-dic).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { VariantesIndividuales } from './VariantesDelFormato'
import { tablaStablefordVisible, juegan, lineaDeLoElegido, PUNTOS_STABLEFORD_VISIBLES, varianteMatchPlay, VARIANTES_MATCH_PLAY } from './variantes'
import type { TournamentConfig } from '@/lib/draft/types'

const cat = (id: string, name: string) => ({ id, name, handicap_min: null, handicap_max: null, gender: null, default_tee_color: '' })
const cfg = (format: string, categories: unknown[]) => ({ format, modo: 'neto', categories, prizes: [], rounds: [] } as unknown as TournamentConfig)

afterEach(cleanup)

function pintar(config: TournamentConfig) {
  const applyChange = vi.fn()
  const onVerCategorias = vi.fn()
  const onVerEjemplo = vi.fn()
  render(<VariantesIndividuales config={config} applyChange={applyChange} puntosPropios={false} onPuntosPropios={vi.fn()} onVerEjemplo={onVerEjemplo} onVerCategorias={onVerCategorias} />)
  return { applyChange, onVerCategorias, onVerEjemplo }
}

describe('VariantesIndividuales', () => {
  it('con la «General» con que parte el borrador es Individual; «Por categorías» suma una y lleva a nombrarlas', () => {
    const { applyChange, onVerCategorias } = pintar(cfg('stroke_play', [cat('a', 'General')]))
    expect(screen.getByRole('button', { name: 'Individual' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Por categorías' }))
    const nuevas = applyChange.mock.calls[0][0].categories as Array<{ id: string; name: string }>
    expect(nuevas.map((c) => c.name)).toEqual(['General', 'Nueva categoría'])
    expect(onVerCategorias).toHaveBeenCalled()
  })
  it('sin categorías, «Por categorías» deja dos', () => {
    const { applyChange } = pintar(cfg('stableford', []))
    fireEvent.click(screen.getByRole('button', { name: 'Por categorías' }))
    expect(applyChange.mock.calls[0][0].categories).toHaveLength(2)
  })
  it('«Individual» con categorías nombradas pregunta antes; «Borrar» deja la primera y borra el resto con lápida', () => {
    const { applyChange } = pintar(cfg('stroke_play', [cat('a', 'Damas'), cat('b', 'Varones'), cat('c', 'Senior')]))
    expect(screen.getByRole('button', { name: 'Por categorías' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: '3 categorías · Editar' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Individual' }))
    expect(applyChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alertdialog').textContent).toContain('Se borran 2 categorías. Todos juegan juntos en «Damas».')
    screen.getByRole('button', { name: 'Borrar' }).focus()
    fireEvent.click(screen.getByRole('button', { name: 'Borrar' }))
    expect(applyChange.mock.calls[0][0].categories).toEqual([{ id: 'b', _delete: true }, { id: 'c', _delete: true }])
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Individual' }))
  })
  it('«Cancelar» no borra nada', () => {
    const conRango = { ...cat('b', 'Nueva categoría'), handicap_min: 0, handicap_max: 12 }
    const { applyChange } = pintar(cfg('stroke_play', [cat('a', 'General'), conRango]))
    fireEvent.click(screen.getByRole('button', { name: 'Individual' }))
    expect(screen.getByRole('alertdialog').textContent).toContain('Se borra la categoría «Nueva categoría».')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Individual' }))
    expect(applyChange).not.toHaveBeenCalled()
  })
  it('Escape cancela', () => {
    const { applyChange } = pintar(cfg('stroke_play', [cat('a', 'Damas'), cat('b', 'Varones')]))
    fireEvent.click(screen.getByRole('button', { name: 'Individual' }))
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(applyChange).not.toHaveBeenCalled()
  })
  it('recién agregadas y sin tocar, «Individual» las borra sin preguntar', () => {
    const { applyChange } = pintar(cfg('stableford', [cat('a', 'General'), cat('b', 'Nueva categoría')]))
    fireEvent.click(screen.getByRole('button', { name: 'Individual' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(applyChange.mock.calls[0][0].categories).toEqual([{ id: 'b', _delete: true }])
  })
  it('Stableford: sin «Puntos por hoyo» mientras esté apagado; «Ver ejemplo» junto a «Juegan»', () => {
    expect(PUNTOS_STABLEFORD_VISIBLES).toBe(false)
    const { onVerEjemplo } = pintar(cfg('stableford', []))
    expect(screen.queryByText('Puntos por hoyo')).toBeNull()
    expect(screen.queryByRole('radio', { name: 'Propios' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver ejemplo' }))
    expect(onVerEjemplo).toHaveBeenCalled()
  })
  it('otros formatos: nada', () => {
    pintar(cfg('match_play', []))
    expect(screen.queryByText('Juegan')).toBeNull()
  })
})

describe('variantes.ts', () => {
  it('Match Play: Dos equipos con dos categorías, Uno contra uno si no', () => {
    expect(VARIANTES_MATCH_PLAY.map((v) => v.label)).toEqual(['Dos equipos', 'Uno contra uno'])
    expect(varianteMatchPlay(cfg('match_play', [cat('a', 'A'), cat('b', 'B')]))).toBe('dos_equipos')
    expect(varianteMatchPlay(cfg('match_play', [cat('a', 'A')]))).toBe('uno_contra_uno')
  })
  it('juegan: una categoría es Individual', () => {
    expect(juegan([])).toBe('individual')
    expect(juegan([cat('a', 'General')])).toBe('individual')
    expect(juegan([cat('a', 'A'), cat('b', 'B')])).toBe('por_categorias')
  })
  it('la línea de lo elegido', () => {
    expect(lineaDeLoElegido(cfg('match_play', [cat('a', 'A'), cat('b', 'B')]))).toBe('Match Play · Dos equipos')
    expect(lineaDeLoElegido(cfg('match_play', []))).toBe('Match Play · Uno contra uno')
    expect(lineaDeLoElegido(cfg('stableford', []))).toBe('Stableford · Neto · puntos oficiales')
    expect(lineaDeLoElegido(cfg('stroke_play', [cat('a', 'A'), cat('b', 'B')]))).toBe('Stroke Play · Neto · por categorías')
    expect(lineaDeLoElegido(cfg('scramble', []))).toBe('Scramble · Neto')
  })
})

describe('tablaStablefordVisible (Más opciones)', () => {
  const sinErrores = { byPath: {}, sectionMessages: {} }
  const oficial = { double_or_worse: 0, bogey: 1, par: 2, birdie: 3, eagle: 4, albatross_or_better: 5 }
  it('con la tabla oficial y sin errores, escondida', () => {
    expect(tablaStablefordVisible(oficial, sinErrores, [])).toBe(false)
    expect(tablaStablefordVisible(undefined, sinErrores, [])).toBe(false)
  })
  it('vuelve con otra tabla, un error del servidor o un bloqueo del validador', () => {
    expect(tablaStablefordVisible({ ...oficial, eagle: 5, albatross_or_better: 8 }, sinErrores, [])).toBe(true)
    expect(tablaStablefordVisible(oficial, { byPath: { 'stableford_config.points_table.par': 'x' }, sectionMessages: {} }, [])).toBe(true)
    expect(tablaStablefordVisible(oficial, sinErrores, [{ field: 'stableford_config' }])).toBe(true)
    expect(tablaStablefordVisible(oficial, sinErrores, [{ field: 'name' }])).toBe(false)
  })
})


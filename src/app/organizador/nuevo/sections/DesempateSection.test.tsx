// @vitest-environment jsdom
// «Si hay empate» (Juanjo 28-dic-2026): por defecto queda empate; el texto nombra los mismos tramos que usa el motor.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { TournamentConfig } from '@/lib/draft/types'
import { DesempateSection } from './DesempateSection'

const cfg = (over: Partial<TournamentConfig> = {}, hoyos = 18) =>
  ({ format: 'stroke_play', rounds: [{ hole_count: hoyos }], ...over } as unknown as TournamentConfig)
const pintar = (c: TournamentConfig, applyChange = vi.fn()) => { render(<DesempateSection config={c} applyChange={applyChange} />); return applyChange }
const opciones = () => within(screen.getByRole('radiogroup', { name: 'Si hay empate' })).getAllByRole('radio')

afterEach(cleanup)

describe('DesempateSection', () => {
  it.each([[18, 'Desempatar por últimos 9, 6 y 3'], [9, 'Desempatar por últimos 6 y 3']])('en %i hoyos', (hoyos, texto) => {
    pintar(cfg({}, hoyos))
    expect(opciones().map((o) => o.getAttribute('aria-label'))).toEqual(['Queda empate', texto])
  })
  it('un borrador sin la opción parte en «Queda empate»', () => {
    pintar(cfg())
    expect(opciones().map((o) => o.getAttribute('aria-checked'))).toEqual(['true', 'false'])
  })
  it('elegir escribe la opción', () => {
    const applyChange = pintar(cfg())
    fireEvent.click(opciones()[1])
    expect(applyChange).toHaveBeenCalledWith({ desempate: 'ultimos_hoyos' })
    cleanup()
    const volver = pintar(cfg({ desempate: 'ultimos_hoyos' }))
    expect(opciones()[1].getAttribute('aria-checked')).toBe('true')
    fireEvent.click(opciones()[0])
    expect(volver).toHaveBeenCalledWith({ desempate: 'empate' })
  })
  it.each(['stableford', 'scramble', 'best_ball', 'foursome'] as const)('%s la ofrece', (format) => {
    pintar(cfg({ format }))
    expect(opciones()).toHaveLength(2)
  })
  it('match play no la muestra', () => {
    pintar(cfg({ format: 'match_play' }))
    expect(screen.queryByText('Si hay empate')).toBeNull()
  })
})

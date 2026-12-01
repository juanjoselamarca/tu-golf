// @vitest-environment jsdom
// Selector «Hoyos» del borrador: el Padre-Hijo del LB Open (scramble de 9 por el 10) elige «Hoyos 10-18» y queda en
// `rounds[0].hoyo_inicio`; volver a 18 deja la salida en el 1; el Ryder (match play) no ofrece salir por el 10.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { RoundConfig, TournamentConfig } from '@/lib/draft/types'
import { RondasSection } from './RondasSection'

vi.mock('@/components/CourseSelector', () => ({ default: () => null }))

const ronda = (over: Partial<RoundConfig> = {}): RoundConfig => ({
  round_number: 1, date: '2026-12-10', course_id: null, hole_count: 18, tee_assignment_mode: 'per_player', ...over,
})
const cfg = (format: string, r: RoundConfig = ronda()) => ({ format, rounds: [r] } as unknown as TournamentConfig)
const selector = () => screen.getByLabelText('Hoyos') as HTMLSelectElement
const opciones = () => Array.from(selector().options).map((o) => o.textContent)

afterEach(cleanup)

describe('RondasSection — hoyos y salida', () => {
  it('scramble: ofrece 18, 1-9 y 10-18; elegir 10-18 guarda 9 hoyos por el 10', () => {
    const applyChange = vi.fn()
    render(<RondasSection config={cfg('scramble')} applyChange={applyChange} courses={[]} />)
    expect(opciones()).toEqual(['18 hoyos', 'Hoyos 1-9', 'Hoyos 10-18'])
    fireEvent.change(selector(), { target: { value: '9-10' } })
    expect(applyChange).toHaveBeenCalledWith({ rounds: [expect.objectContaining({ hole_count: 9, hoyo_inicio: 10 })] })
  })

  it('lo guardado se muestra: 9 por el 10 es «Hoyos 10-18»', () => {
    render(<RondasSection config={cfg('scramble', ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={vi.fn()} courses={[]} />)
    expect(selector().selectedOptions[0].textContent).toBe('Hoyos 10-18')
  })

  it('volver a 18 hoyos deja la salida en el 1', () => {
    const applyChange = vi.fn()
    render(<RondasSection config={cfg('scramble', ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={applyChange} courses={[]} />)
    fireEvent.change(selector(), { target: { value: '18' } })
    expect(applyChange).toHaveBeenCalledWith({ rounds: [expect.objectContaining({ hole_count: 18, hoyo_inicio: 1 })] })
  })

  it('match play: sin «Hoyos 10-18»; un 10 que quedó guardado se muestra como 1-9', () => {
    render(<RondasSection config={cfg('match_play', ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={vi.fn()} courses={[]} />)
    expect(opciones()).toEqual(['18 hoyos', 'Hoyos 1-9'])
    expect(selector().selectedOptions[0].textContent).toBe('Hoyos 1-9')
  })
})

describe('RondasSection — la salida por el 10 es solo de la ronda 1', () => {
  it('ronda 2 de un scramble: sin «Hoyos 10-18» y un 10 guardado se muestra como 1-9', () => {
    const r2 = ronda({ round_number: 2, hole_count: 9, hoyo_inicio: 10 })
    render(<RondasSection config={{ format: 'scramble', rounds: [r2] } as unknown as TournamentConfig} applyChange={vi.fn()} courses={[]} />)
    expect(opciones()).toEqual(['18 hoyos', 'Hoyos 1-9'])
    expect(selector().selectedOptions[0].textContent).toBe('Hoyos 1-9')
  })
})

// @vitest-environment jsdom
// Selector «Hoyos» del borrador: el Padre-Hijo del LB Open (scramble de 9 por el 10) elige «Back 9 · In» y queda en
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
  it('la fecha se lee en palabras bajo el selector (el teléfono en inglés la muestra mes/día)', () => {
    render(<RondasSection config={cfg('match_play')} applyChange={vi.fn()} courses={[]} />)
    expect(screen.getByTestId('fecha-en-palabras').textContent).toBe('Jueves, 10 de diciembre de 2026')
  })

  it('scramble: ofrece 18, 1-9 y 10-18; elegir 10-18 guarda 9 hoyos por el 10', () => {
    const applyChange = vi.fn()
    render(<RondasSection config={cfg('scramble')} applyChange={applyChange} courses={[]} />)
    expect(opciones()).toEqual(['18 hoyos', 'Front 9 · Out', 'Back 9 · In'])
    fireEvent.change(selector(), { target: { value: '9-10' } })
    expect(applyChange).toHaveBeenCalledWith({ rounds: [expect.objectContaining({ hole_count: 9, hoyo_inicio: 10 })] })
  })

  it('lo guardado se muestra: 9 por el 10 es «Back 9 · In»', () => {
    render(<RondasSection config={cfg('scramble', ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={vi.fn()} courses={[]} />)
    expect(selector().selectedOptions[0].textContent).toBe('Back 9 · In')
  })

  it('volver a 18 hoyos deja la salida en el 1', () => {
    const applyChange = vi.fn()
    render(<RondasSection config={cfg('scramble', ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={applyChange} courses={[]} />)
    fireEvent.change(selector(), { target: { value: '18' } })
    expect(applyChange).toHaveBeenCalledWith({ rounds: [expect.objectContaining({ hole_count: 18, hoyo_inicio: 1 })] })
  })

  it('match play: sin «Back 9 · In»; un 10 que quedó guardado se muestra como 1-9', () => {
    render(<RondasSection config={cfg('match_play', ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={vi.fn()} courses={[]} />)
    expect(opciones()).toEqual(['18 hoyos', 'Front 9 · Out'])
    expect(selector().selectedOptions[0].textContent).toBe('Front 9 · Out')
  })
})

describe('RondasSection — rondas siguientes heredan la salida de la ronda 1', () => {
  const dos = (r1: RoundConfig) =>
    ({ format: 'scramble', rounds: [r1, ronda({ round_number: 2, hole_count: 9 })] } as unknown as TournamentConfig)
  const selectores = () => screen.getAllByLabelText('Hoyos') as HTMLSelectElement[]

  it('ronda 1 por el 10: la ronda 2 dice «Back 9 · In» (lo que juega el motor) y no ofrece elegir salida', () => {
    render(<RondasSection config={dos(ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={vi.fn()} courses={[]} />)
    const r2 = selectores()[1]
    expect(Array.from(r2.options).map((o) => o.textContent)).toEqual(['18 hoyos', 'Back 9 · In'])
    expect(r2.selectedOptions[0].textContent).toBe('Back 9 · In')
  })

  it('cambiar la ronda 2 solo toca su cantidad de hoyos, nunca la salida', () => {
    const applyChange = vi.fn()
    render(<RondasSection config={dos(ronda({ hole_count: 9, hoyo_inicio: 10 }))} applyChange={applyChange} courses={[]} />)
    fireEvent.change(selectores()[1], { target: { value: '18' } })
    const r2 = applyChange.mock.calls[0][0].rounds[1]
    expect(r2.hole_count).toBe(18)
    expect(r2.hoyo_inicio).toBeUndefined()
  })
})

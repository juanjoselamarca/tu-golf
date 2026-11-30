// @vitest-environment jsdom
// La cantidad de hoyos es estructura del torneo, igual que el formato: se bloquea con el mismo predicado.
// Un scramble en juego anota en ronda_equipos (no en hole_scores), así que `has_scores` llega en false
// y el selector de hoyos quedaba editable con el torneo iniciado (revisión Fable de #934, P2-1).
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))

import EditTorneoForm from './EditTorneoForm'

const torneo = (status: string, has_scores = false) => ({
  id: 't1', name: 'Padre-Hijo', slug: 'padre-hijo', format: 'scramble', hole_count: 9,
  tees: 'blanco', use_handicap: true, date_start: '2026-12-10', cover_image_url: null,
  courses: { id: 'c1', nombre: 'La Dehesa' }, has_scores, status,
})

const botonHoyos = (n: number) => screen.getByRole('button', { name: `${n} hoyos` }) as HTMLButtonElement

describe('EditTorneoForm — selector de hoyos', () => {
  it.each(['in_progress', 'open', 'closed'])('torneo "%s" sin hole_scores: hoyos bloqueados', (status) => {
    render(<EditTorneoForm tournament={torneo(status)} courses={[]} />)
    expect(botonHoyos(9).disabled).toBe(true)
    expect(botonHoyos(18).disabled).toBe(true)
    expect(screen.getByText(status === 'open' ? 'Para cambiar los hoyos, vuelve el torneo a borrador.' : 'Los hoyos ya no se pueden cambiar: el torneo empezó.')).toBeTruthy()
    expect(screen.getByText(status === 'open' ? 'Para cambiar el formato, vuelve el torneo a borrador.' : 'El formato ya no se puede cambiar: el torneo empezó.')).toBeTruthy()
  })

  it('borrador: hoyos editables', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    expect(botonHoyos(9).disabled).toBe(false)
    expect(botonHoyos(18).disabled).toBe(false)
  })
})

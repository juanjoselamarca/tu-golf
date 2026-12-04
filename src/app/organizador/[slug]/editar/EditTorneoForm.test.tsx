// @vitest-environment jsdom
// La cantidad de hoyos es estructura del torneo, igual que el formato: se bloquea con el mismo predicado.
// Un scramble en juego anota en ronda_equipos (no en hole_scores), así que `has_scores` llega en false
// y el selector de hoyos quedaba editable con el torneo iniciado (revisión Fable de #934, P2-1).
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const guardar = vi.fn(async (..._args: unknown[]) => true)
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data/tournaments/editar-torneo', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/editar-torneo')>()),
  guardarEdicionDelTorneo: (...a: unknown[]) => guardar(...a),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))

import EditTorneoForm from './EditTorneoForm'

const torneo = (status: string, has_scores = false) => ({
  id: 't1', name: 'Padre-Hijo', slug: 'padre-hijo', format: 'scramble', hole_count: 9, hoyo_inicio: null as number | null,
  tees: 'blanco', use_handicap: true, date_start: '2026-12-10', cover_image_url: null,
  courses: { id: 'c1', nombre: 'La Dehesa' }, has_scores, status,
})

const botonHoyos = (n: number) => screen.getByRole('button', { name: n === 18 ? '18 hoyos' : 'Hoyos 1-9' }) as HTMLButtonElement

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

describe('EditTorneoForm — salida por el 10 (Padre-Hijo LB Open)', () => {
  const boton = (label: string) => screen.queryByRole('button', { name: label }) as HTMLButtonElement | null

  it('scramble en borrador: elegir «Hoyos 10-18» guarda 9 hoyos por el 10', async () => {
    guardar.mockClear()
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    fireEvent.click(boton('Hoyos 10-18')!)
    expect(boton('Hoyos 10-18')!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.submit(boton('Hoyos 10-18')!.closest('form')!)
    await waitFor(() => expect(guardar).toHaveBeenCalled())
    expect(guardar.mock.calls[0][2]).toMatchObject({ holeCount: 9, hoyoInicio: 10, format: 'scramble' })
  })

  it('lo guardado se marca: 9 por el 10 es «Hoyos 10-18»', () => {
    render(<EditTorneoForm tournament={{ ...torneo('draft'), hoyo_inicio: 10 }} courses={[]} />)
    expect(boton('Hoyos 10-18')!.getAttribute('aria-pressed')).toBe('true')
    expect(boton('Hoyos 1-9')!.getAttribute('aria-pressed')).toBe('false')
  })

  it('abierto o iniciado: la salida se bloquea igual que los hoyos', () => {
    render(<EditTorneoForm tournament={{ ...torneo('in_progress'), hoyo_inicio: 10 }} courses={[]} />)
    expect(boton('Hoyos 10-18')!.disabled).toBe(true)
  })

  it('match play: no ofrece salir por el 10', () => {
    render(<EditTorneoForm tournament={{ ...torneo('draft'), format: 'match_play' }} courses={[]} />)
    expect(boton('Hoyos 10-18')).toBeNull()
  })
})

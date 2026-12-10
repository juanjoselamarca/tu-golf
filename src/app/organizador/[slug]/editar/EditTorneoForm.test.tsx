// @vitest-environment jsdom
// «Editar torneo» (reporte de Juanjo 10-dic: «no permite editar el torneo realmente»). Lo estructural (formato,
// hoyos) se bloquea con el mismo predicado que el resto del panel; un scramble en juego anota en ronda_equipos (no en
// hole_scores), así que `has_scores` llega en false y manda el estado (revisión Fable de #934, P2-1).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

const guardar = vi.fn(async (..._args: unknown[]) => true)
const push = vi.fn()
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data/tournaments/editar-torneo', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/tournaments/editar-torneo')>()),
  guardarEdicionDelTorneo: (...a: unknown[]) => guardar(...a),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn(), showSuccess: vi.fn() }) }))

import EditTorneoForm from './EditTorneoForm'
import type { TorneoParaEditar } from './hooks/useEditarTorneo'

const torneo = (status: string, has_scores = false, over: Partial<TorneoParaEditar> = {}): TorneoParaEditar => ({
  id: 't1', name: 'Padre-Hijo', slug: 'padre-hijo', format: 'scramble', modo_juego: 'neto', hole_count: 9,
  hoyo_inicio: null, date_start: '2026-12-10', date_end: '2026-12-10', total_rounds: 1, cover_image_url: null,
  courses: { id: 'c1', nombre: 'La Dehesa' }, has_scores, status, categorias: [], ...over,
})
const copa = (status: string) => torneo(status, false, {
  name: 'Ryder', format: 'match_play', categorias: [{ id: 'k2', name: 'Senior' }, { id: 'k1', name: 'Junior' }],
})
const boton = (label: string) => screen.queryByRole('button', { name: label }) as HTMLButtonElement | null

beforeEach(() => { guardar.mockClear(); push.mockClear() })

describe('EditTorneoForm — formato', () => {
  it('copa match play: no ofrece Stroke Play ni Stableford; muestra el formato, la modalidad y los equipos', () => {
    render(<EditTorneoForm tournament={copa('draft')} courses={[]} />)
    expect(screen.queryByRole('button', { name: /Stroke Play/ })).toBeNull()
    expect(screen.queryByText('Stableford')).toBeNull()
    expect(screen.getByText('Match Play')).toBeTruthy()
    expect(screen.getByText('Neto')).toBeTruthy()
    expect(screen.getByText('Junior')).toBeTruthy()
    expect(screen.getByText(/Senior/)).toBeTruthy()
    expect(screen.getByText('En match play el formato queda fijo: los equipos y los matches dependen de él.')).toBeTruthy()
  })

  it('scramble: formato fijo con su motivo', () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    expect(screen.queryByText('Stroke Play')).toBeNull()
    expect(screen.getByText('Scramble')).toBeTruthy()
    expect(screen.getByText('En un torneo por equipos el formato queda fijo: las parejas dependen de él.')).toBeTruthy()
  })

  it('stroke play en borrador: se cambia a Stableford, con el actual marcado', async () => {
    render(<EditTorneoForm tournament={torneo('draft', false, { format: 'stroke_play' })} courses={[]} />)
    const sp = screen.getByRole('button', { name: /^Stroke Play/ })
    const sf = screen.getByRole('button', { name: /^Stableford/ })
    expect(sp.getAttribute('aria-pressed')).toBe('true')
    expect(sf.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(sf)
    fireEvent.submit(sf.closest('form')!)
    await waitFor(() => expect(guardar).toHaveBeenCalled())
    expect(guardar.mock.calls[0][2]).toMatchObject({ format: 'stableford' })
  })

  it.each(['in_progress', 'open', 'closed'])('torneo "%s": formato y hoyos fijos, con el motivo', (status) => {
    render(<EditTorneoForm tournament={torneo(status, false, { format: 'stroke_play' })} courses={[]} />)
    expect(screen.queryByRole('button', { name: /^Stableford/ })).toBeNull()
    expect(boton('Hoyos 1-9')).toBeNull()
    expect(screen.getByText(status === 'open' ? 'Para cambiar los hoyos, vuelve el torneo a borrador.' : 'Los hoyos ya no se pueden cambiar: el torneo empezó.')).toBeTruthy()
    expect(screen.getByText(status === 'open' ? 'Para cambiar el formato, vuelve el torneo a borrador.' : 'El formato ya no se puede cambiar: el torneo empezó.')).toBeTruthy()
  })
})

describe('EditTorneoForm — hoyos (salida por el 10 del Padre-Hijo)', () => {
  it('scramble en borrador: elegir «Hoyos 10-18» guarda 9 hoyos por el 10', async () => {
    render(<EditTorneoForm tournament={torneo('draft')} courses={[]} />)
    fireEvent.click(boton('Hoyos 10-18')!)
    expect(boton('Hoyos 10-18')!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.submit(boton('Hoyos 10-18')!.closest('form')!)
    await waitFor(() => expect(guardar).toHaveBeenCalled())
    expect(guardar.mock.calls[0][2]).toMatchObject({ holeCount: 9, hoyoInicio: 10, format: 'scramble' })
  })

  it('lo guardado se marca: 9 por el 10 es «Hoyos 10-18»', () => {
    render(<EditTorneoForm tournament={torneo('draft', false, { hoyo_inicio: 10 })} courses={[]} />)
    expect(boton('Hoyos 10-18')!.getAttribute('aria-pressed')).toBe('true')
    expect(boton('Hoyos 1-9')!.getAttribute('aria-pressed')).toBe('false')
  })

  it('iniciado: se muestra «Hoyos 10-18» fijo', () => {
    render(<EditTorneoForm tournament={torneo('in_progress', false, { hoyo_inicio: 10 })} courses={[]} />)
    expect(boton('Hoyos 10-18')).toBeNull()
    expect(screen.getByText('Hoyos 10-18')).toBeTruthy()
  })

  it('match play: no ofrece salir por el 10', () => {
    render(<EditTorneoForm tournament={copa('draft')} courses={[]} />)
    expect(boton('Hoyos 10-18')).toBeNull()
  })
})

describe('EditTorneoForm — guardar y volver', () => {
  it('no manda tee ni «hándicap WHS»: ya no se pisan desde acá', async () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    expect(screen.queryByText(/hándicap WHS/i)).toBeNull()
    fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form')!)
    await waitFor(() => expect(guardar).toHaveBeenCalled())
    const enviado = guardar.mock.calls[0][2] as Record<string, unknown>
    expect(enviado).not.toHaveProperty('tees')
    expect(enviado).not.toHaveProperty('useHandicap')
    expect(enviado).toMatchObject({ name: 'Padre-Hijo', dateStart: '2026-12-10', totalRounds: 1 })
  })

  it('al guardar vuelve a Preparar; «← Preparar» y Cancelar llevan ahí', async () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    for (const name of ['Preparar', 'Cancelar']) {
      expect(screen.getByRole('link', { name: new RegExp(name) }).getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=preparar')
    }
    fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form')!)
    await waitFor(() => expect(push).toHaveBeenCalledWith('/organizador/padre-hijo/jugadores?paso=preparar'))
  })

  it('varias rondas: la fecha no puede quedar después de la última', async () => {
    render(<EditTorneoForm tournament={torneo('open', false, { total_rounds: 2, date_end: '2026-12-11' })} courses={[]} />)
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-12' } })
    fireEvent.submit(screen.getByRole('button', { name: 'Guardar cambios' }).closest('form')!)
    expect(await screen.findByText('La fecha no puede quedar después de la última ronda.')).toBeTruthy()
    expect(guardar).not.toHaveBeenCalled()
  })

  it('el tee lleva a Inscritos, donde se asigna por jugador', () => {
    render(<EditTorneoForm tournament={torneo('open')} courses={[]} />)
    expect(screen.getByRole('link', { name: 'Por jugador, en Inscritos' }).getAttribute('href')).toBe('/organizador/padre-hijo/jugadores?paso=inscritos')
  })
})

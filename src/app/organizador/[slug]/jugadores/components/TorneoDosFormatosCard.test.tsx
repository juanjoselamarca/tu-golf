// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { TorneoDosFormatosCard } from './TorneoDosFormatosCard'
import type { useTorneoDosFormatos } from '../hooks/useTorneoDosFormatos'

type Dos = ReturnType<typeof useTorneoDosFormatos>

function dos(parcial: Partial<Dos>): Dos {
  return {
    cargando: false, errorDeCarga: false, guardando: false, error: null, vinculo: null, candidatos: [],
    recargar: vi.fn(), vincular: vi.fn(async () => true), invertirOrden: vi.fn(async () => true),
    renombrar: vi.fn(async () => true), desvincular: vi.fn(async () => true), limpiarError: vi.fn(),
    ...parcial,
  }
}

const CANDIDATOS = [
  { id: 't2', slug: 'ph', name: 'LB Open — Padre-Hijo', status: 'draft', date_start: '2026-12-10', mismaFecha: true },
  { id: 't3', slug: 'otro', name: 'Copa Otoño', status: 'closed', date_start: '2026-04-01', mismaFecha: false },
]

describe('TorneoDosFormatosCard', () => {
  it('sin vínculo: elige torneo, sugiere el nombre y vincula con el orden explícito', () => {
    const d = dos({ candidatos: CANDIDATOS })
    render(<TorneoDosFormatosCard dos={d} tournamentName="LB Open — Ryder Junior vs Senior" />)
    fireEvent.change(screen.getByLabelText('Se juega junto a'), { target: { value: 't2' } })
    expect((screen.getByLabelText('Nombre del evento') as HTMLInputElement).value).toBe('LB Open')
    // Arriba por defecto: este torneo. Se cambia al otro.
    fireEvent.click(screen.getByLabelText('LB Open — Padre-Hijo'))
    fireEvent.click(screen.getByText('Vincular torneos'))
    expect(d.vincular).toHaveBeenCalledWith('t2', 'LB Open', false)
  })

  it('nombre vacío no deja vincular', () => {
    const d = dos({ candidatos: CANDIDATOS })
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.change(screen.getByLabelText('Se juega junto a'), { target: { value: 't3' } })
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: '   ' } })
    expect((screen.getByText('Vincular torneos').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('sin candidatos lo dice', () => {
    render(<TorneoDosFormatosCard dos={dos({})} tournamentName="Ryder" />)
    expect(screen.getByText(/No tienes otro torneo libre/)).toBeTruthy()
  })

  it('error de carga ofrece reintentar (no un «sin vínculo» falso)', () => {
    const d = dos({ errorDeCarga: true })
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.click(screen.getByText('Reintentar'))
    expect(d.recargar).toHaveBeenCalled()
    expect(screen.queryByTestId('dos-formatos-sin-vinculo')).toBeNull()
  })

  it('vinculado: orden, aviso de borrador, link a la portada, cambiar orden y desvincular con confirmación', () => {
    const d = dos({
      vinculo: {
        id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', compartible: false,
        primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: 'match_play', hole_count: 9, hoyo_inicio: 1 },
        segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'draft', formato_juego: 'scramble', hole_count: 9, hoyo_inicio: 10 },
      },
    })
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    const items = screen.getAllByRole('listitem').map(li => li.textContent)
    expect(items[0]).toContain('Ryder')
    expect(items[1]).toContain('Padre-Hijo')
    expect(screen.getByTestId('dos-formatos-no-compartible')).toBeTruthy()
    expect(screen.getByText('Ver portada').getAttribute('href')).toBe('/evento/lb-open-x?portada=1')
    fireEvent.click(screen.getByText('Cambiar orden'))
    expect(d.invertirOrden).toHaveBeenCalled()
    fireEvent.click(screen.getByText('Desvincular'))
    expect(d.desvincular).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByText('Desvincular').at(-1)!)
    expect(d.desvincular).toHaveBeenCalled()
  })
  it('cambiar nombre: guarda con el nombre nuevo y avisa que el link no cambia', async () => {
    const d = dos({
      vinculo: {
        id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', compartible: true,
        primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
        segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
      },
    } as Partial<Dos>)
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    expect(screen.getByText('El link de la portada no cambia.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: 'LB Open 2026' } })
    fireEvent.click(screen.getByText('Guardar nombre'))
    expect(d.renombrar).toHaveBeenCalledWith('LB Open 2026')
  })

  const VINCULO = {
    id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', compartible: true,
    primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
    segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
  }

  it('cambiar nombre: Enter guarda; si falla el formulario sigue abierto', async () => {
    const d = dos({ vinculo: VINCULO, renombrar: vi.fn(async () => false) } as Partial<Dos>)
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    const input = screen.getByLabelText('Nombre del evento')
    expect(document.activeElement).toBe(input)
    fireEvent.change(input, { target: { value: 'LB Open 2026' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(d.renombrar).toHaveBeenCalledWith('LB Open 2026'))
    expect(screen.getByLabelText('Nombre del evento')).toBeTruthy()
  })

  it('cambiar nombre: vacío no se puede guardar; cancelar cierra y limpia el error', () => {
    const d = dos({ vinculo: VINCULO, error: 'No se pudo guardar.' } as Partial<Dos>)
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    expect(d.limpiarError).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: '  ' } })
    expect((screen.getByText('Guardar nombre').closest('button') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect((screen.getByText('Cambiar orden').closest('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByText('Cancelar'))
    expect(d.limpiarError).toHaveBeenCalledTimes(2)
    expect(screen.queryByLabelText('Nombre del evento')).toBeNull()
  })

  it('desvincular cierra el formulario de nombre abierto', () => {
    const d = dos({ vinculo: VINCULO } as Partial<Dos>)
    const { rerender } = render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    fireEvent.click(screen.getByText('Desvincular'))
    fireEvent.click(screen.getAllByText('Desvincular').at(-1)!)
    rerender(<TorneoDosFormatosCard dos={{ ...d, vinculo: { ...VINCULO, id: 'e2', nombre: 'Otro' } }} tournamentName="Ryder" />)
    expect(screen.queryByLabelText('Nombre del evento')).toBeNull()
    expect(screen.getByText('Cambiar nombre')).toBeTruthy()
  })
})

describe('TorneoDosFormatosCard: unión pendiente (recién creado desde «Evento de dos formatos»)', () => {
  it('lo avisa y deja todo elegido: el otro torneo, el nombre y el otro arriba; un toque y se quita la marca', async () => {
    window.history.replaceState(null, '', '/organizador/ph/jugadores?paso=preparar&unirCon=t2&evento=LB+Open+2026')
    const d = dos({ candidatos: CANDIDATOS })
    render(<TorneoDosFormatosCard dos={d} tournamentName="Padre-Hijo" unionPendiente={{ otroTorneoId: 't2', nombre: 'LB Open 2026' }} />)
    expect(screen.getByTestId('dos-formatos-union-pendiente').textContent).toContain('No se alcanzó a unir a «LB Open 2026»')
    expect((screen.getByLabelText('Nombre del evento') as HTMLInputElement).value).toBe('LB Open 2026')
    fireEvent.click(screen.getByText('Vincular torneos'))
    expect(d.vincular).toHaveBeenCalledWith('t2', 'LB Open 2026', false)
    await waitFor(() => expect(window.location.search).toBe('?paso=preparar'))
  })

  it('si el otro torneo no está entre los libres, lo dice sin asegurar por qué', () => {
    render(<TorneoDosFormatosCard dos={dos({ candidatos: CANDIDATOS })} tournamentName="Padre-Hijo" unionPendiente={{ otroTorneoId: 't9', nombre: 'LB Open 2026' }} />)
    expect(screen.getByTestId('dos-formatos-union-pendiente').textContent).toContain('no aparece entre tus torneos libres')
  })
})

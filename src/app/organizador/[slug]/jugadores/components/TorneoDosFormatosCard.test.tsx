// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { TorneoDosFormatosCard } from './TorneoDosFormatosCard'
import type { useTorneoDosFormatos } from '../hooks/useTorneoDosFormatos'

type Dos = ReturnType<typeof useTorneoDosFormatos>

function dos(parcial: Partial<Dos>): Dos {
  return {
    cargando: false, errorDeCarga: false, guardando: false, error: null, vinculo: null, candidatos: [],
    recargar: vi.fn(), vincular: vi.fn(async () => true), invertirOrden: vi.fn(async () => true),
    renombrar: vi.fn(async () => true), desvincular: vi.fn(async () => true),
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
        primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open' },
        segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'draft' },
      },
    })
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    const items = screen.getAllByRole('listitem').map(li => li.textContent)
    expect(items[0]).toContain('Ryder')
    expect(items[1]).toContain('Padre-Hijo')
    expect(screen.getByTestId('dos-formatos-no-compartible')).toBeTruthy()
    expect(screen.getByText('Ver portada').getAttribute('href')).toBe('/evento/lb-open-x')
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
        primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open' },
        segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'open' },
      },
    } as Partial<Dos>)
    render(<TorneoDosFormatosCard dos={d} tournamentName="Ryder" />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    expect(screen.getByText('El link de la portada no cambia.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: 'LB Open 2026' } })
    fireEvent.click(screen.getByText('Guardar nombre'))
    expect(d.renombrar).toHaveBeenCalledWith('LB Open 2026')
  })
})

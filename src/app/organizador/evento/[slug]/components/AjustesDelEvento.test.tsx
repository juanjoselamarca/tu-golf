// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))

type Dos = ReturnType<typeof import('@/app/organizador/[slug]/jugadores/hooks/useTorneoDosFormatos').useTorneoDosFormatos>
let estado: Dos
vi.mock('@/app/organizador/[slug]/jugadores/hooks/useTorneoDosFormatos', () => ({ useTorneoDosFormatos: () => estado }))

import { AjustesDelEvento } from './AjustesDelEvento'

const VINCULO = {
  id: 'e1', slug: 'lb-open-x', nombre: 'LB Open', compartible: true,
  primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
  segundo: { id: 't2', slug: 'ph', name: 'Padre-Hijo', status: 'open', formato_juego: null, hole_count: 18, hoyo_inicio: 1 },
}

function dos(parcial: Partial<Dos> = {}): Dos {
  return {
    cargando: false, errorDeCarga: false, guardando: false, error: null, vinculo: VINCULO, candidatos: [],
    recargar: vi.fn(), vincular: vi.fn(async () => true), invertirOrden: vi.fn(async () => true),
    renombrar: vi.fn(async () => true), desvincular: vi.fn(async () => true), limpiarError: vi.fn(),
    ...parcial,
  } as Dos
}

describe('AjustesDelEvento («Editar evento» en el panel del evento)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('cambiar nombre: parte con el actual, guarda el nuevo, avisa que el link no cambia y relee', async () => {
    estado = dos()
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    expect(estado.limpiarError).toHaveBeenCalled()
    const input = screen.getByLabelText('Nombre del evento') as HTMLInputElement
    expect(input.value).toBe('LB Open')
    expect(screen.getByText('El link de la portada no cambia.')).toBeTruthy()
    fireEvent.change(input, { target: { value: 'LB Open 2026' } })
    fireEvent.click(screen.getByText('Guardar nombre'))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(estado.renombrar).toHaveBeenCalledWith('LB Open 2026')
    expect(screen.queryByLabelText('Nombre del evento')).toBeNull()
  })

  it('cambiar nombre: si falla sigue abierto y muestra el error; vacío no se guarda', async () => {
    estado = dos({ renombrar: vi.fn(async () => false) })
    const { rerender } = render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    fireEvent.click(screen.getByText('Cambiar nombre'))
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: '   ' } })
    expect((screen.getByText('Guardar nombre').closest('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Nombre del evento'), { target: { value: 'Otro' } })
    fireEvent.submit(screen.getByLabelText('Nombre del evento').closest('form')!)
    await waitFor(() => expect(estado.renombrar).toHaveBeenCalledWith('Otro'))
    expect(router.refresh).not.toHaveBeenCalled()
    estado = { ...estado, error: 'No se pudo guardar.' }
    rerender(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudo guardar.')
    expect(screen.getByLabelText('Nombre del evento')).toBeTruthy()
  })

  it('invertir el orden relee la página', async () => {
    estado = dos()
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    fireEvent.click(screen.getByText('Invertir el orden (torneo 2 arriba)'))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(estado.invertirOrden).toHaveBeenCalled()
  })

  it('a double tap swaps the order once (a second swap would put it back)', async () => {
    estado = dos({ invertirOrden: vi.fn(() => new Promise<boolean>(() => {})) })
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    const boton = screen.getByText('Invertir el orden (torneo 2 arriba)')
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(estado.invertirOrden).toHaveBeenCalledTimes(1)
  })

  it('separar pide confirmación y después vuelve a Mis torneos', async () => {
    estado = dos()
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    fireEvent.click(screen.getByText('Separar los torneos'))
    expect(estado.desvincular).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Separar'))
    await waitFor(() => expect(router.push).toHaveBeenCalled())
    expect(estado.desvincular).toHaveBeenCalled()
  })

  it('si no pudo leer el evento lo dice y no deja tocar el orden ni separar', () => {
    estado = dos({ vinculo: null, errorDeCarga: true })
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar el evento')
    expect((screen.getByText('Invertir el orden (torneo 2 arriba)').closest('button') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByText('Separar los torneos').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('sin poder leer ofrece reintentar', () => {
    estado = dos({ vinculo: null, errorDeCarga: true })
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable />)
    fireEvent.click(screen.getByText('Reintentar'))
    expect(estado.recargar).toHaveBeenCalled()
  })

  it('con un torneo ya empezado no deja separar y dice por qué', () => {
    estado = dos()
    render(<AjustesDelEvento slugDelPrimero="ryder" nombre="LB Open" separable={false} />)
    expect((screen.getByTestId('ajustes-del-evento-separar') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Un torneo ya empezó/)).toBeTruthy()
  })
})

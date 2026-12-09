import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SCORER_THEME } from '@/components/ronda/scorer-theme'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { EstadoHoyoDado } from '@/golf/ronda-libre/hoyo-dado'
import { FilaDeJugadorDelMatch } from './FilaDeJugadorDelMatch'

afterEach(cleanup)

const PEREZ = { id: 'a', nombre: 'Agustín Pérez', lado: 'A' as const }

function fila(p: { golpes?: number; recibe?: number; estado?: EstadoHoyoDado; sinValorPorDefecto?: boolean; noSeJuega?: boolean; pending?: boolean; ganoConGolpes?: boolean } = {}) {
  const onChange = vi.fn()
  const onTocar = vi.fn()
  render(
    <FilaDeJugadorDelMatch
      jugador={PEREZ} golpes={p.golpes} par={4} golpesQueRecibe={p.recibe ?? 0}
      sinValorPorDefecto={p.sinValorPorDefecto} noSeJuega={p.noSeJuega} pending={p.pending ?? false}
      hoyoDado={p.estado ? { estado: p.estado, onTocar } : undefined} ganoConGolpes={p.ganoConGolpes} onChange={onChange} theme={SCORER_THEME}
    />,
  )
  return { onChange, onTocar }
}

describe('FilaDeJugadorDelMatch', () => {
  it('nombre, golpes y − / +; sin totales, sin HCP y sin chip Net', () => {
    const { onChange } = fila({ golpes: 5 })
    expect(screen.getByText('Agustín Pérez')).toBeTruthy()
    expect(screen.getByText('5')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '+' }))
    expect(onChange).toHaveBeenCalledWith(1)
    expect(screen.queryByText(/Net/)).toBeNull()
    expect(screen.queryByText(/HCP/i)).toBeNull()
    expect(screen.queryByText(/Total/i)).toBeNull()
  })

  it('un punto dorado por golpe que recibe; ninguno si no recibe', () => {
    fila({ golpes: 4, recibe: 1 })
    expect(screen.getByLabelText('Recibe 1 golpe').children).toHaveLength(1)
    cleanup()
    fila({ golpes: 4, recibe: 2 })
    expect(screen.getByLabelText('Recibe 2 golpes').children).toHaveLength(2)
    cleanup()
    fila({ golpes: 4 })
    expect(screen.queryByLabelText(/Recibe/)).toBeNull()
  })

  it('tarjeta de torneo sin anotar: caja punteada «Par 4» (como la pareja) que anota par al tocarlo', () => {
    const { onChange } = fila({ sinValorPorDefecto: true })
    const boton = screen.getByRole('button', { name: 'Anotar par 4' })
    // Antes era solo una raya gris sin rótulo: no se sabía que se podía tocar (simulación LB 9-dic).
    expect(boton.textContent).toBe('—Par 4')
    expect(boton.style.border).toContain('dashed')
    fireEvent.click(boton)
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('ganó el hoyo con sus golpes: «✓ Ganó el hoyo» con el borde de su equipo, sin botón que tocar', () => {
    fila({ golpes: 3, estado: 'libre', ganoConGolpes: true })
    const marca = screen.getByTestId('gano-el-hoyo-con-golpes')
    expect(marca.textContent).toBe('✓ Ganó el hoyo')
    expect(marca.closest('button')).toBeNull()
    expect(marca.style.border).toContain(EQUIPO_DE_COPA.A.relleno)
    expect(screen.queryByRole('button', { name: /Gana el hoyo/ })).toBeNull()
    cleanup()
    // El que no ganó sigue con «Gana el hoyo» (dar el hoyo pide su segundo toque si hay golpes).
    fila({ golpes: 5, estado: 'libre' })
    expect(screen.getByRole('button', { name: 'Gana el hoyo' })).toBeTruthy()
    expect(screen.queryByTestId('gano-el-hoyo-con-golpes')).toBeNull()
  })

  it('«Gana el hoyo» con el color del equipo al ganarlo; sin golpes: − y + apagados', () => {
    const { onTocar } = fila({ estado: 'gano' })
    const pildora = screen.getByText('✓ Ganó el hoyo')
    expect(pildora.style.background).toBe(EQUIPO_DE_COPA.A.relleno)
    expect((screen.getByRole('button', { name: '+' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(pildora)
    expect(onTocar).toHaveBeenCalledOnce()
  })

  it('dio el hoyo: fila apagada, «—» y sin controles ni chip a la vista, pero el chip guarda su alto (Fable #1000 P2-2)', () => {
    const { onTocar } = fila({ estado: 'perdio' })
    expect(screen.getByLabelText('Dio el hoyo')).toBeTruthy()
    expect(screen.queryByRole('button', { name: '+' })).toBeNull()
    expect(screen.queryByRole('button', { name: '−' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Gana el hoyo/ })).toBeNull()
    // Sigue en el flujo (mismo alto que en la fila del rival), invisible, fuera del foco y sin responder.
    const lugar = screen.getByText('Gana el hoyo').closest('button') as HTMLButtonElement
    expect(lugar.style.visibility).toBe('hidden')
    expect(lugar.getAttribute('aria-hidden')).toBe('true')
    expect(lugar.tabIndex).toBe(-1)
    expect(lugar.disabled).toBe(true)
    fireEvent.click(lugar)
    expect(onTocar).not.toHaveBeenCalled()
  })

  it('segundo toque pendiente: el aviso aparece', () => {
    fila({ golpes: 4, pending: true })
    expect(screen.getByText('Toca otra vez para cambiar el score')).toBeTruthy()
  })
})

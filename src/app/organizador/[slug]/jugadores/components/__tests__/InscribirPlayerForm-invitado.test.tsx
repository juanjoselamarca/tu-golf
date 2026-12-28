// Invitado del organizador: el hándicap se tipea como texto y se lee con leerCampoHandicap.
// Con type="number", "+2" dejaba el campo en '' y el invitado quedaba inscrito sin hándicap, sin aviso.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { createRef } from 'react'

import { InscribirPlayerForm } from '../InscribirPlayerForm'
import type { TeeDelInvitado } from '@/components/torneo/SelectorTeeInvitado'
import { TAP_COOLDOWN_MS } from '@/hooks/useTapGuard'

const AVISO = 'Escribe un número (12.4, o +2 si es plus) o déjalo vacío.'
let onInscribirGuest = vi.fn()

function pintar(guestHcp: string, teeDelInvitado: TeeDelInvitado = { courseTees: [], teeId: null, onTee: () => {} }) {
  const noop = () => {}
  onInscribirGuest = vi.fn()
  return render(
    <InscribirPlayerForm
      dropdownRef={createRef<HTMLDivElement>()} search="" setSearch={noop} results={[]} searching={false} failed={false} showResults={false}
      setShowResults={noop} selectedProfile={null} setSelectedProfile={noop} loading={false} onInscribir={noop}
      mode="guest" setMode={noop} guestName="Juan" setGuestName={noop} guestHcp={guestHcp} setGuestHcp={noop}
      teeDelInvitado={teeDelInvitado} onInscribirGuest={onInscribirGuest}
      lote={{ texto: '', setTexto: noop, resultado: null, setResultado: noop, agregando: false, setAgregando: noop }}
    />,
  )
}

// El primero es la pestaña; el último, el botón que envía.
const boton = () => screen.getAllByRole('button', { name: 'Agregar' }).at(-1) as HTMLButtonElement

describe('InscribirPlayerForm — hándicap del invitado', () => {
  it('el campo es de texto (acepta el "+" del plus; el teclado decimal del iPhone no tiene signo)', () => {
    pintar('')
    const input = screen.getByLabelText('HCP (opcional)') as HTMLInputElement
    expect(input.type).toBe('text')
    expect(input.inputMode).not.toBe('decimal')
  })

  it.each(['+2', '-2', '18,5', '12.4'])('"%s" es válido: sin aviso y se agrega', v => {
    pintar(v)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(boton())
    expect(onInscribirGuest).toHaveBeenCalledTimes(1)
  })

  it('"abc" avisa en vivo y no agrega', () => {
    pintar('abc')
    expect(screen.getByRole('alert').textContent).toBe(AVISO)
    fireEvent.click(boton())
    expect(onInscribirGuest).not.toHaveBeenCalled()
  })
})

// Ensayo LB Open (7-dic): un toque que no llegó al campo dejó a un jugador inscrito con «--» sin que nadie lo viera.
describe('InscribirPlayerForm — sin hándicap se agrega solo confirmándolo', () => {
  afterEach(() => { vi.useRealTimers() })

  it('vacío: el primer «Agregar» no inscribe, avisa sin abrir el teclado; el segundo («Agregar sin HCP») sí', async () => {
    vi.useFakeTimers()
    pintar('')
    fireEvent.click(boton())
    expect(onInscribirGuest).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Falta el HCP: sin él compite solo en gross. Escríbelo o agrégalo así.')
    // Sin foco en el campo: el teclado tapaba el aviso y el botón de confirmar (revisión visual 390 px, 07-dic).
    expect(document.activeElement).not.toBe(screen.getByLabelText('HCP (opcional)'))
    await act(async () => {})
    await act(async () => { vi.advanceTimersByTime(TAP_COOLDOWN_MS) })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar sin HCP' }))
    expect(onInscribirGuest).toHaveBeenCalledTimes(1)
  })

  it('a double tap on «Agregar» without a handicap warns and does not confirm it', () => {
    pintar('')
    const agregar = boton()
    fireEvent.click(agregar)
    fireEvent.click(agregar)
    expect(onInscribirGuest).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Agregar sin HCP' })).toBeTruthy()
  })

  it('con otro jugador (otro nombre) vuelve a pedirlo', () => {
    const noop = () => {}
    const props = {
      dropdownRef: createRef<HTMLDivElement>(), search: '', setSearch: noop, results: [], searching: false, failed: false, showResults: false,
      setShowResults: noop, selectedProfile: null, setSelectedProfile: noop, loading: false, onInscribir: noop,
      mode: 'guest' as const, setMode: noop, setGuestName: noop, guestHcp: '', setGuestHcp: noop,
      teeDelInvitado: { courseTees: [], teeId: null, onTee: () => {} }, onInscribirGuest: vi.fn(),
      lote: { texto: '', setTexto: noop, resultado: null, setResultado: noop, agregando: false, setAgregando: noop },
    }
    const { rerender } = render(<InscribirPlayerForm {...props} guestName="Juan" />)
    fireEvent.click(boton())
    expect(screen.getByRole('button', { name: 'Agregar sin HCP' })).toBeTruthy()
    rerender(<InscribirPlayerForm {...props} guestName="Pedro" />)
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(boton())
    expect(props.onInscribirGuest).not.toHaveBeenCalled()
  })
})

describe('InscribirPlayerForm — hándicap a medio escribir', () => {
  it.each(['+', '-'])('"%s": sin aviso mientras se tipea; el botón sigue activo y al tocarlo avisa, enfoca y no agrega', v => {
    pintar(v)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(boton().disabled).toBe(false)
    fireEvent.click(boton())
    expect(onInscribirGuest).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe(AVISO)
    expect(document.activeElement).toBe(screen.getByLabelText('HCP (opcional)'))
  })

  it('el aviso queda enlazado al campo (aria-describedby + aria-invalid)', () => {
    pintar('abc')
    const input = screen.getByLabelText('HCP (opcional)')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
  })
})

describe('tee de salida del invitado', () => {
  const TEES = [
  { id: 't-azul', nombre: 'azul', rating: 70, slope: 129, yardaje_total: 6500, genero: 'M' },
  { id: 't-rojo-v', nombre: 'rojo', rating: 66, slope: 115, yardaje_total: 5200, genero: 'M' },
  { id: 't-rojo-d', nombre: 'rojo', rating: 72, slope: 125, yardaje_total: 5200, genero: 'F', deOtraCarta: true },
]

  it('muestra los tees de la cancha con el que le toca marcado, y avisa el que se toca', () => {
    const onTee = vi.fn()
    pintar('', { courseTees: TEES, teeId: 't-azul', onTee })
    const grupo = screen.getByRole('radiogroup', { name: 'Tee de salida' })
    const chips = within(grupo).getAllByRole('radio')
    expect(chips.map(c => c.textContent)).toEqual(['Azul', 'Rojo · Varones', 'Rojo · Damas'])
    expect(chips.map(c => c.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(chips.map(c => c.tabIndex)).toEqual([0, -1, -1])
    expect(chips.every(c => c.style.minHeight === '44px')).toBe(true)
    fireEvent.click(chips[2])
    expect(onTee).toHaveBeenLastCalledWith('t-rojo-d')
    fireEvent.keyDown(chips[0], { key: 'ArrowRight' })
    expect(onTee).toHaveBeenLastCalledWith('t-rojo-v')
    expect(document.activeElement).toBe(chips[1])
  })

  it('cancha sin tees: el campo no aparece', () => {
    pintar('', { courseTees: [], teeId: null, onTee: vi.fn() })
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })
})

describe('tee de salida sin heredado', () => {
  const tee = (teeId: string | null): TeeDelInvitado => ({
    courseTees: [{ id: 't-azul', nombre: 'azul', rating: 70, slope: 129, yardaje_total: 6500 }], teeId, onTee: () => {},
  })

  it('sin ninguno marcado no se envía: avisa en el grupo y enfoca el primer chip', () => {
    pintar('12', tee(null))
    fireEvent.click(boton())
    expect(onInscribirGuest).not.toHaveBeenCalled()
    const aviso = screen.getByRole('alert')
    expect(aviso.textContent).toBe('Elige el tee de salida.')
    const grupo = screen.getByRole('radiogroup', { name: 'Tee de salida' })
    expect(grupo.getAttribute('aria-describedby')).toBe(aviso.id)
    expect(grupo.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(within(grupo).getAllByRole('radio')[0])
  })

  it('con uno marcado (heredado o tocado) se envía', () => {
    pintar('12', tee('t-azul'))
    fireEvent.click(boton())
    expect(onInscribirGuest).toHaveBeenCalledTimes(1)
  })
})

// LB Open (simulación 6-dic): el jugador CON cuenta quedaba sin tee («Elegir tee») y con el HCP de otra carta.
describe('tee de salida del jugador con cuenta', () => {
  const TEES = [
    { id: 't-azul', nombre: 'azul', rating: 70, slope: 129, yardaje_total: 6500, genero: 'M' },
    { id: 't-rojo-d', nombre: 'rojo', rating: 72, slope: 125, yardaje_total: 5200, genero: 'F' },
  ]
  let onInscribir = vi.fn()
  const pintarConCuenta = (teeDelInvitado: TeeDelInvitado, indice: number | null = 12, hcpCalcMode = 'whs') => {
    const noop = () => {}
    onInscribir = vi.fn()
    return render(
      <InscribirPlayerForm
        dropdownRef={createRef<HTMLDivElement>()} search="" setSearch={noop} results={[]} searching={false} failed={false} showResults={false}
        setShowResults={noop} selectedProfile={{ id: 'u1', name: 'Cata', indice } as never} hcpCalcMode={hcpCalcMode} setSelectedProfile={noop}
        loading={false} onInscribir={onInscribir}
        mode="search" setMode={noop} guestName="" setGuestName={noop} guestHcp="" setGuestHcp={noop}
        teeDelInvitado={teeDelInvitado} onInscribirGuest={noop}
        lote={{ texto: '', setTexto: noop, resultado: null, setResultado: noop, agregando: false, setAgregando: noop }}
      />,
    )
  }

  it('pide el tee: sin ninguno marcado avisa y no agrega', () => {
    pintarConCuenta({ courseTees: TEES, teeId: null, onTee: () => {} })
    expect(screen.getByRole('radiogroup', { name: 'Tee de salida' })).toBeTruthy()
    fireEvent.click(boton())
    expect(onInscribir).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Elige el tee de salida.')
  })

  it('con el tee elegido se agrega', () => {
    const onTee = vi.fn()
    pintarConCuenta({ courseTees: TEES, teeId: 't-rojo-d', onTee })
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Tee de salida' })).getAllByRole('radio')[0])
    expect(onTee).toHaveBeenLastCalledWith('t-azul')
    fireEvent.click(boton())
    expect(onInscribir).toHaveBeenCalledTimes(1)
  })

  it('cancha sin tees: no aparece y se agrega igual', () => {
    pintarConCuenta({ courseTees: [], teeId: null, onTee: () => {} })
    expect(screen.queryByRole('radiogroup')).toBeNull()
    fireEvent.click(boton())
    expect(onInscribir).toHaveBeenCalledTimes(1)
  })

  // Revisión #1011: en raw el servidor guarda el HCP de cancha que sale del índice del perfil; no falta nada.
  it('torneo raw con perfil de índice 12.4: se agrega al primer toque', () => {
    pintarConCuenta({ courseTees: [], teeId: null, onTee: () => {} }, 12.4, 'raw')
    fireEvent.click(boton())
    expect(onInscribir).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('torneo raw con perfil sin índice: pide confirmarlo («Agregar sin HCP»)', () => {
    pintarConCuenta({ courseTees: [], teeId: null, onTee: () => {} }, null, 'raw')
    fireEvent.click(boton())
    expect(onInscribir).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar sin HCP' }))
    expect(onInscribir).toHaveBeenCalledTimes(1)
  })

  it('sin índice en su perfil: el primer «Agregar» avisa; «Agregar sin índice» lo agrega', () => {
    pintarConCuenta({ courseTees: [], teeId: null, onTee: () => {} }, null)
    fireEvent.click(boton())
    expect(onInscribir).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toBe('Sin índice compite solo en gross. Agrégalo y escríbelo en la lista.')
    fireEvent.click(screen.getByRole('button', { name: 'Agregar sin índice' }))
    expect(onInscribir).toHaveBeenCalledTimes(1)
  })
})

// The server has no uniqueness check for guests: a second tap would enroll the same guest twice.
describe('InscribirPlayerForm — guest double tap', () => {
  it('enrolls once while the request runs', () => {
    pintar('12')
    onInscribirGuest.mockImplementation(() => new Promise(() => {}))
    fireEvent.click(boton())
    fireEvent.click(boton())
    expect(onInscribirGuest).toHaveBeenCalledTimes(1)
  })
})

// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { CambiarAnotadorSheet } from '../components/CambiarAnotadorSheet'
import type { UseCambiarAnotadorReturn } from '../hooks/useCambiarAnotador'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

afterEach(cleanup)

const ORG = 'u-org'
const tarjeta: TarjetaDeGrupo = {
  grupoId: 'g1', nombre: 'Grupo 1', teeTime: null, rondaId: 'r1', codigo: 'ABC', cerrada: false, esDemo: false,
  jugadores: ['Juan', 'Pedro'], cuentas: [{ userId: 'u-juan', nombre: 'Juan' }, { userId: 'u-pedro', nombre: 'Pedro' }],
  formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'u-juan', nombre: 'Juan' },
}

function cambio(p: Partial<UseCambiarAnotadorReturn> = {}): UseCambiarAnotadorReturn {
  return {
    tarjeta, elegido: null, envio: { estado: 'listo' },
    abrir: vi.fn(), cerrar: vi.fn(), elegir: vi.fn(), confirmar: vi.fn(async () => {}),
    ...p,
  }
}

describe('CambiarAnotadorSheet', () => {
  it('cerrada (sin tarjeta elegida) no muestra nada', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: null })} userId={ORG} />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('ofrece Tomar la tarjeta y los jugadores con cuenta; el que anota no se puede elegir; explica qué pasa', () => {
    const c = cambio()
    render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
    expect(screen.getByRole('dialog', { name: 'Quién anota Grupo 1' })).toBeTruthy()
    expect(screen.getByText('Anota Juan')).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['Tomar la tarjetaAnotas y corriges tú.', 'JuanAnota ahora', 'Pedro'])
    expect((radios[1] as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('El teléfono que anotaba deja de anotar. Lo que anotó sin señal te llega para revisar.')).toBeTruthy()
    const confirmar = screen.getByRole('button', { name: 'Elige quién anota' }) as HTMLButtonElement
    expect(confirmar.disabled).toBe(true)
    fireEvent.click(radios[2])
    expect(c.elegir).toHaveBeenCalledWith('u-pedro')
  })

  it('con el organizador elegido, el botón dice Tomar la tarjeta y confirma', () => {
    const c = cambio({ elegido: ORG })
    render(<CambiarAnotadorSheet cambio={c} userId={ORG} />)
    expect(screen.getAllByRole('radio')[0].getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Tomar la tarjeta' }))
    expect(c.confirmar).toHaveBeenCalledTimes(1)
  })

  it('con un jugador elegido: «Pasarle la tarjeta a Pedro»', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ elegido: 'u-pedro' })} userId={ORG} />)
    expect(screen.getByRole('button', { name: 'Pasarle la tarjeta a Pedro' })).toBeTruthy()
  })

  it('sin jugadores con cuenta: solo Tomar la tarjeta, y lo dice', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, cuentas: [], adminMode: false, anotador: null } })} userId={ORG} />)
    expect(screen.getAllByRole('radio')).toHaveLength(1)
    expect(screen.getByText('Nadie más del grupo tiene cuenta en Golfers+.')).toBeTruthy()
    expect(screen.getByText('Desde ahora anota solo ese teléfono.')).toBeTruthy()
    expect(screen.getByText('Anota cada jugador')).toBeTruthy()
  })

  it('enviando: las opciones se bloquean y el botón queda ocupado', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ elegido: ORG, envio: { estado: 'enviando' } })} userId={ORG} />)
    for (const r of screen.getAllByRole('radio')) expect((r as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Tomar la tarjeta' }).getAttribute('aria-busy')).toBe('true')
  })

  it('aviso (otro cambio llegó antes) va dentro de la hoja', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ envio: { estado: 'aviso', mensaje: 'Otro cambio llegó antes. Revisa quién anota ahora.' } })} userId={ORG} />)
    expect(screen.getByRole('alert').textContent).toBe('Otro cambio llegó antes. Revisa quién anota ahora.')
  })

  it('si la tarjeta se cerró entre medio: el aviso, sin opciones ni botón de confirmar', () => {
    render(<CambiarAnotadorSheet cambio={cambio({ tarjeta: { ...tarjeta, cerrada: true }, envio: { estado: 'aviso', mensaje: 'Esta tarjeta ya se cerró.' } })} userId={ORG} />)
    expect(screen.getByRole('alert').textContent).toBe('Esta tarjeta ya se cerró.')
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeTruthy()
  })
})

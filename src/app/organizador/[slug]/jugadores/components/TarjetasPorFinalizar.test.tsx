// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { EstadoTarjetasDeGrupo } from '../../scoring/hooks/useTarjetasDeGrupo'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

let lectura: EstadoTarjetasDeGrupo
vi.mock('../../scoring/hooks/useTarjetasDeGrupo', () => ({ useTarjetasDeGrupo: () => ({ lectura }) }))

import { TarjetasPorFinalizar } from './TarjetasPorFinalizar'

const tarjeta = (grupoId: string, extra: Partial<TarjetaDeGrupo> = {}): TarjetaDeGrupo => ({
  grupoId, nombre: `Match ${grupoId}`, teeTime: null, rondaId: 'r', codigo: `C${grupoId}`, cerrada: false, jugadores: [], esDemo: false,
  cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'diego', nombre: 'Diego' }, ...extra,
})

describe('TarjetasPorFinalizar', () => {
  it('lista solo las tarjetas abiertas, con quién anota, y lleva a «En juego»', () => {
    lectura = { estado: 'listo', porGrupos: true, userId: 'org', tarjetas: [tarjeta('1', { cerrada: true }), tarjeta('2'), tarjeta('3', { anotador: { userId: 'org', nombre: 'Yo' } })] }
    const ir = vi.fn()
    render(<TarjetasPorFinalizar tournamentId="t1" onIrAEnJuego={ir} />)
    expect(screen.getByRole('heading').textContent).toBe('Falta finalizar 2 tarjetas')
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['Match 2 · Anota Diego', 'Match 3 · Anotas tú'])
    fireEvent.click(screen.getByRole('button', { name: 'Ir a En juego' }))
    expect(ir).toHaveBeenCalled()
  })
  it('sin tarjetas abiertas (o cargando): la línea de siempre', () => {
    lectura = { estado: 'cargando' }
    render(<TarjetasPorFinalizar tournamentId="t1" onIrAEnJuego={vi.fn()} />)
    expect(screen.queryByTestId('tarjetas-por-finalizar')).toBeNull()
    expect(screen.getByText(/aquí cierras el torneo/)).toBeTruthy()
  })
})

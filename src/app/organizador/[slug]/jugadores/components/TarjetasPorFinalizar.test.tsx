// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { LecturaDeLaTorre } from '../hooks/useTorreDeControl'
import type { SalidaDeLaTorre } from '../hooks/salidas-de-la-torre'
import type { EstadoDeLaSalida } from '@/golf/torneo/estado-de-la-salida'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

let lectura: LecturaDeLaTorre
const reintentar = vi.fn(async () => {})
vi.mock('../hooks/useTorreDeControl', () => ({ useTorreDeControl: () => ({ lectura, userId: 'org', reintentar, reintentando: false }) }))

import { TarjetasPorFinalizar } from './TarjetasPorFinalizar'

const tarjeta = (grupoId: string, extra: Partial<TarjetaDeGrupo> = {}): TarjetaDeGrupo => ({
  grupoId, nombre: `Match ${grupoId}`, teeTime: null, rondaId: 'r', codigo: `C${grupoId}`, cerrada: false, jugadores: [], esDemo: false,
  cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'diego', nombre: 'Diego' }, ...extra,
})
const salida = (tarjetas: TarjetaDeGrupo[], estados: Record<string, EstadoDeLaSalida>): SalidaDeLaTorre => ({
  clave: tarjetas[0].grupoId, numero: 1, hora: null, tarjetas, estado: { tipo: 'terminada' }, estadoDeTarjeta: estados, detalle: {}, tardios: { hoyos: 0, envio: null },
})
const lista = (salidas: SalidaDeLaTorre[], extra: { desactualizado?: boolean; horaDeLosDatos?: string } = {}): LecturaDeLaTorre =>
  ({ estado: 'listo', salidas, copa: null, desactualizado: false, soloFaltanResultados: false, horaDeLosDatos: null, ...extra })

describe('TarjetasPorFinalizar', () => {
  it('lista las abiertas con su estado de la torre y quién anota, y lleva a «En juego»', () => {
    lectura = lista([salida(
      [tarjeta('1', { cerrada: true }), tarjeta('2'), tarjeta('3', { anotador: { userId: 'org', nombre: 'Yo' } })],
      { '1': { tipo: 'terminada' }, '2': { tipo: 'en_curso', tras: 5 }, '3': { tipo: 'falta_finalizar' } },
    )])
    const ir = vi.fn()
    render(<TarjetasPorFinalizar slug="ryder" tournamentId="t1" onIrAEnJuego={ir} />)
    expect(screen.getByRole('heading').textContent).toBe('Quedan 2 tarjetas abiertas')
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['Match 2 · tras 5 · Anota Diego', 'Match 3 · Falta finalizar · Anotas tú'])
    fireEvent.click(screen.getByRole('button', { name: 'Ir a En juego' }))
    expect(ir).toHaveBeenCalled()
  })
  it('una sola: «Queda 1 tarjeta abierta»', () => {
    lectura = lista([salida([tarjeta('2')], { '2': { tipo: 'en_curso', tras: 5 } })])
    render(<TarjetasPorFinalizar slug="ryder" tournamentId="t1" onIrAEnJuego={vi.fn()} />)
    expect(screen.getByRole('heading').textContent).toBe('Queda 1 tarjeta abierta')
  })
  it('sin tarjetas abiertas (o cargando): la línea de siempre', () => {
    lectura = { estado: 'cargando' }
    render(<TarjetasPorFinalizar slug="ryder" tournamentId="t1" onIrAEnJuego={vi.fn()} />)
    expect(screen.queryByTestId('tarjetas-por-finalizar')).toBeNull()
    expect(screen.getByText(/aquí cierras el torneo/)).toBeTruthy()
  })
  it('la torre no cargó: no dice que no quedan tarjetas; «No pudimos cargar…» con «Reintentar»', () => {
    lectura = { estado: 'error' }
    render(<TarjetasPorFinalizar slug="ryder" tournamentId="t1" onIrAEnJuego={vi.fn()} />)
    expect(screen.queryByText(/aquí cierras el torneo/)).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar cómo van las salidas.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalled()
  })
  it('datos viejos: «Sin conexión · datos de las HH:MM» sobre la lista', () => {
    lectura = lista([salida([tarjeta('2')], { '2': { tipo: 'en_curso', tras: 5 } })], { desactualizado: true, horaDeLosDatos: '10:42' })
    render(<TarjetasPorFinalizar slug="ryder" tournamentId="t1" onIrAEnJuego={vi.fn()} />)
    expect(screen.getByTestId('torre-desactualizada').textContent).toContain('Sin conexión · datos de las 10:42')
    expect(screen.getByRole('heading').textContent).toBe('Queda 1 tarjeta abierta')
  })
})

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { UseTorreDeControlReturn } from '../hooks/useTorreDeControl'
import type { SalidaDeLaTorre } from '../hooks/salidas-de-la-torre'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))
vi.mock('../../scoring/components/CambiarAnotadorSheet', () => ({ CambiarAnotadorSheet: () => null }))
vi.mock('./HoyosTardiosSheet', () => ({ HoyosTardiosSheet: () => <div data-testid="hoja-tardios" /> }))

let torre: UseTorreDeControlReturn
vi.mock('../hooks/useTorreDeControl', () => ({ useTorreDeControl: () => torre }))

import { TorreDeControl } from './TorreDeControl'

const tarjeta = (grupoId: string, extra: Partial<TarjetaDeGrupo> = {}): TarjetaDeGrupo => ({
  grupoId, nombre: `Match ${grupoId}`, teeTime: null, rondaId: 'r', codigo: `C${grupoId}`, cerrada: false, jugadores: [], esDemo: false,
  cuentas: [], cuentasDeLaSalida: [], formatoJuego: 'match_play', adminMode: true, anotador: { userId: 'diego', nombre: 'Diego' }, ...extra,
})
const salida = (numero: number, estado: SalidaDeLaTorre['estado'], extra: Partial<SalidaDeLaTorre> = {}): SalidaDeLaTorre => ({
  clave: `s${numero}`, numero, hora: null, tarjetas: [tarjeta(`${numero}`)], estado, bajada: ['Junior 1 UP', 'Iguales'],
  tardios: { hoyos: 0, envio: null }, ...extra,
})

const abrir = vi.fn()
const elegir = vi.fn()
const abrirTardios = vi.fn()
const reintentar = vi.fn()

function conLectura(lectura: UseTorreDeControlReturn['lectura']): UseTorreDeControlReturn {
  return {
    lectura, reintentar, userId: 'org',
    cambio: { tarjeta: null, elegido: null, envio: { estado: 'listo' }, abrir, cerrar: vi.fn(), elegir, confirmar: vi.fn() },
    tardios: { envios: [], cargando: false, error: null, resolviendo: null, recargar: vi.fn(), resolver: vi.fn() },
    envioAbierto: null, abrirTardios, cerrarTardios: vi.fn(),
  }
}

beforeEach(() => { abrir.mockReset(); elegir.mockReset(); abrirTardios.mockReset(); reintentar.mockReset() })

describe('TorreDeControl', () => {
  it('cargando: esqueleto y los enlaces secundarios', () => {
    torre = conLectura({ estado: 'cargando' })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByTestId('torre-cargando')).toBeTruthy()
    expect(screen.getByText('Ver scoring').closest('a')?.getAttribute('href')).toBe('/organizador/lb/scoring')
    expect(screen.getByText('Hoja de salida').closest('a')?.getAttribute('href')).toBe('/organizador/lb/salida')
  })

  it('error: «Reintentar»', () => {
    torre = conLectura({ estado: 'error' })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalled()
  })

  it('sin salidas: lo dice', () => {
    torre = conLectura({ estado: 'listo', salidas: [], copa: null })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByText(/no hay salidas/)).toBeTruthy()
  })

  it('cada salida con su estado y bajada; la terminada sin acciones', () => {
    torre = conLectura({ estado: 'listo', copa: null, salidas: [
      salida(1, { tipo: 'terminada' }),
      salida(2, { tipo: 'en_curso', tras: 6 }),
      salida(3, { tipo: 'sin_anotar', tras: 4, minutos: 25 }),
    ] })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const salidas = screen.getAllByTestId('torre-salida')
    expect(salidas.map((s) => within(s).getByTestId('torre-estado').textContent)).toEqual(['Terminada', 'tras 6', 'Sin anotar · 25 min'])
    expect(within(salidas[0]).getByTestId('torre-bajada').textContent).toBe('Junior 1 UP · Iguales')
    expect(within(salidas[0]).queryByRole('button')).toBeNull()
    // En curso: quién anota y un «Cambiar» discreto.
    expect(within(salidas[1]).getByText('Anota Diego')).toBeTruthy()
    fireEvent.click(within(salidas[1]).getByRole('button', { name: 'Cambiar anotador de Match 2' }))
    expect(abrir).toHaveBeenCalledWith('2')
  })

  it('«Sin anotar»: «Cambiar anotador» y «Anotar» (que abre la hoja con «Tomar la tarjeta» elegido)', () => {
    torre = conLectura({ estado: 'listo', copa: null, salidas: [salida(3, { tipo: 'sin_anotar', tras: 4, minutos: 25 })] })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByRole('button', { name: 'Cambiar anotador de Match 3' }).textContent).toBe('Cambiar anotador')
    fireEvent.click(screen.getByRole('button', { name: 'Anotar Match 3' }))
    expect(abrir).toHaveBeenCalledWith('3')
    expect(elegir).toHaveBeenCalledWith('org')
  })

  it('«Anotar» cuando el organizador ya anota esa tarjeta: va directo a anotarla', () => {
    torre = conLectura({ estado: 'listo', copa: null, salidas: [
      salida(3, { tipo: 'sin_anotar', tras: 4, minutos: 25 }, { tarjetas: [tarjeta('3', { anotador: { userId: 'org', nombre: 'Yo' } })] }),
    ] })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByRole('link', { name: 'Anotar Match 3' }).getAttribute('href')).toBe('/ronda-libre/C3/score-grupo')
  })

  it('dos matches en la salida: una fila por match con su nombre', () => {
    torre = conLectura({ estado: 'listo', copa: null, salidas: [
      salida(2, { tipo: 'sin_anotar', tras: 4, minutos: 25 }, { tarjetas: [tarjeta('a'), tarjeta('b', { anotador: { userId: 'x', nombre: 'Ximena' } })] }),
    ] })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    expect(screen.getByText('Match a · Anota Diego')).toBeTruthy()
    expect(screen.getByText('Match b · Anota Ximena')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Cambiar anotador de/ })).toHaveLength(2)
  })

  it('hoyos que llegaron tarde: la fila abre la hoja de esa salida', () => {
    const envio = { clave: 'k' } as never
    torre = conLectura({ estado: 'listo', copa: null, salidas: [salida(2, { tipo: 'en_curso', tras: 6 }, { tardios: { hoyos: 2, envio } })] })
    render(<TorreDeControl slug="lb" tournamentId="t1" />)
    const fila = screen.getByTestId('torre-tardios')
    expect(fila.textContent).toContain('Hoyos que llegaron tarde')
    fireEvent.click(fila)
    expect(abrirTardios).toHaveBeenCalledWith(envio)
  })
})

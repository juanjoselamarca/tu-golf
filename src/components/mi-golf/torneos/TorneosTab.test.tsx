import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { TorneosTab } from './TorneosTab'
import type { TorneoQueJuegoVM, TorneoVM, TorneosVM } from '@/lib/mi-golf/view-models'

const refrescar = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar, push: vi.fn() }), usePathname: () => '/dashboard' }))

const LEONES = { nombre: 'C.G. Los Leones', recorrido: null, esFederado: true, monograma: 'LL' }
const base = (id: string, nombre: string, over: Partial<TorneoVM> = {}): TorneoVM => ({
  id, slug: `slug-${id}`, nombre, club: LEONES, fechaInicio: '2026-12-12', estadoDelTorneo: 'por_jugar', ...over,
})
const juego = (id: string, nombre: string, over: Partial<TorneoQueJuegoVM> = {}): TorneoQueJuegoVM => ({
  ...base(id, nombre), miInscripcion: 'approved', etiquetaDias: 'En 3 días', etiqueta: 'Inscripciones abiertas', ...over,
})
const ok = <T,>(data: T) => ({ estado: 'ok' as const, ...data })

const vacio: TorneosVM = { juegas: ok({ torneos: [] }), organizas: ok({ filas: [] }), terminados: ok({ torneos: [] }) }

describe('TorneosTab', () => {
  it('sin torneos: Unirme y Organizar, Juegas y Organizas ocultas, Terminados lo dice', () => {
    render(<TorneosTab vm={vacio} />)
    expect(screen.getByRole('link', { name: 'Unirme' }).getAttribute('href')).toBe('/torneo/unirme')
    expect(screen.getByRole('link', { name: 'Organizar' }).getAttribute('href')).toBe('/organizador/nuevo')
    expect(screen.queryByRole('heading', { name: 'Juegas' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Organizas' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Terminados' })).toBeTruthy()
    expect(screen.getByText('Aún no tienes torneos terminados.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('Juegas: lo que apura destacado y la inscripción por aprobar dicha', () => {
    render(<TorneosTab vm={{ ...vacio, juegas: ok({ torneos: [
      juego('a', 'LB Open 2026', { etiquetaDias: 'Mañana' }),
      juego('b', 'Copa Primavera', { miInscripcion: 'pending' }),
    ] }) }} />)
    const seccion = screen.getByRole('region', { name: 'Juegas' })
    expect(within(seccion).getByText('Mañana')).toBeTruthy()
    expect(within(seccion).getByText('Por aprobar')).toBeTruthy()
    expect(within(seccion).getByRole('link', { name: /LB Open 2026/ }).getAttribute('href')).toBe('/torneo/slug-a')
  })

  it('Organizas: torneo con inscritos y su menú; el evento de dos formatos en una fila', () => {
    render(<TorneosTab vm={{ ...vacio, organizas: ok({ filas: [
      { tipo: 'torneo', torneo: { ...base('c', 'Fourball Club'), inscritos: 1, etiqueta: 'Inscripciones abiertas' } },
      { tipo: 'evento', evento: { id: 'e1', slug: 'lb-open', nombre: 'LB Open 2026', formatos: ['Ryder', 'Padre-Hijo'], etiqueta: 'En vivo' } },
    ] }) }} />)
    const seccion = screen.getByRole('region', { name: 'Organizas' })
    expect(within(seccion).getByRole('link', { name: /Fourball Club/ }).textContent).toContain('1 inscrito')
    expect(within(seccion).getByRole('button', { name: 'Más opciones de Fourball Club' })).toBeTruthy()
    const evento = screen.getByTestId('mi-golf-evento')
    expect(evento.textContent).toContain('En vivo · Ryder · Padre-Hijo')
    expect(evento.getAttribute('href')).toContain('lb-open')
  })

  it('el menú del organizador abre y se cierra con Escape', () => {
    render(<TorneosTab vm={{ ...vacio, organizas: ok({ filas: [
      { tipo: 'torneo', torneo: { ...base('c', 'Fourball Club'), inscritos: 3, etiqueta: 'Inscripciones abiertas' } },
    ] }) }} />)
    const boton = screen.getByRole('button', { name: 'Más opciones de Fourball Club' })
    fireEvent.click(boton)
    expect(boton.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Jugadores' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(boton.getAttribute('aria-expanded')).toBe('false')
  })

  it('una lista que no cargó lo dice sola, con un único «Reintentar» arriba', () => {
    render(<TorneosTab vm={{ juegas: { estado: 'error' }, organizas: { estado: 'error' }, terminados: ok({ torneos: [base('t', 'Medal Otoño')] }) }} />)
    expect(screen.getAllByText('No cargó')).toHaveLength(2)
    const botones = screen.getAllByRole('button', { name: 'Reintentar' })
    expect(botones).toHaveLength(1)
    fireEvent.click(botones[0])
    expect(refrescar).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: /Medal Otoño/ })).toBeTruthy()
    expect(screen.queryByText('Aún no tienes torneos terminados.')).toBeNull()
  })
})

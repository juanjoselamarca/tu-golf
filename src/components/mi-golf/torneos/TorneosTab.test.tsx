import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import { TorneosTab } from './TorneosTab'
import type { TorneoQueJuegoVM, TorneoVM, TorneosVM } from '@/lib/mi-golf/view-models'

const refrescar = vi.hoisted(() => vi.fn())
const copiado = vi.hoisted(() => vi.fn(async (_texto: string) => true))
vi.mock('@/lib/clipboard', () => ({ copyToClipboard: copiado }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar, push: vi.fn() }), usePathname: () => '/dashboard' }))

const LEONES = { nombre: 'C.G. Los Leones', recorrido: null, esFederado: true, monograma: 'LL', logo: null }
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

  it('«Copiar link» copia el link público del torneo (el mismo del QR), no el panel del organizador', async () => {
    render(<TorneosTab vm={{ ...vacio, organizas: ok({ filas: [
      { tipo: 'torneo', torneo: { ...base('c', 'Fourball Club'), inscritos: 3, etiqueta: 'Inscripciones abiertas' } },
    ] }) }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de Fourball Club' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copiar link' }))
    await waitFor(() => expect(copiado).toHaveBeenCalledTimes(1))
    const url = copiado.mock.calls[0][0]
    expect(url.endsWith('/torneo/slug-c')).toBe(true)
    expect(url).not.toMatch(/organizador|login/)
    expect(await screen.findByText('Link copiado')).toBeTruthy()
  })

  it('el menú ⋮ es simétrico: todas las filas iguales (≥44 px, misma columna de ícono) y el QR se abre desde una fila', () => {
    render(<TorneosTab vm={{ ...vacio, organizas: ok({ filas: [
      { tipo: 'torneo', torneo: { ...base('c', 'Fourball Club'), inscritos: 3, etiqueta: 'Inscripciones abiertas' } },
    ] }) }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Más opciones de Fourball Club' }))
    const menu = screen.getByTestId('menu-torneo')
    const filas = Array.from(menu.querySelectorAll<HTMLElement>('.menu-flotante-fila'))
    expect(filas.map((f) => f.textContent)).toEqual(['Ver torneo', 'Editar', 'Jugadores', 'Copiar link', 'Ver QR'])
    for (const f of filas) {
      expect(f.style.minHeight).toBe('48px')
      expect(f.style.gridTemplateColumns).toBe('20px 1fr')
      expect(f.style.fontWeight).toBe('400')
      expect(f.firstElementChild?.querySelector('svg')).toBeTruthy()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Ver QR' }))
    expect(screen.queryByTestId('menu-torneo')).toBeNull()
    expect(screen.getByText('Escanea y sigue en vivo')).toBeTruthy()
  })

  it('el menú de la última fila abre hacia arriba: hacia abajo lo taparían la barra inferior y su botón central', () => {
    // 390 × 844: la barra inferior empieza en 770 y su botón central sube a 752; la fila está en 700-744.
    document.body.insertAdjacentHTML('beforeend', '<nav data-navbar="bottom"><div id="fab-prueba"></div></nav>')
    const caja = (top: number, height: number) => () => ({ top, height, bottom: top + height, left: 0, right: 390, width: 390, x: 0, y: top, toJSON: () => ({}) }) as DOMRect
    const nav = document.querySelector<HTMLElement>('[data-navbar="bottom"]')!
    nav.getBoundingClientRect = caja(770, 74)
    document.getElementById('fab-prueba')!.getBoundingClientRect = caja(752, 56)
    const alto = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(230)
    try {
      render(<TorneosTab vm={{ ...vacio, organizas: ok({ filas: [
        { tipo: 'torneo', torneo: { ...base('c', 'Fourball Club'), inscritos: 3, etiqueta: 'Inscripciones abiertas' } },
      ] }) }} />)
      const boton = screen.getByRole('button', { name: 'Más opciones de Fourball Club' })
      boton.getBoundingClientRect = caja(700, 44)
      fireEvent.click(boton)
      const menu = screen.getByTestId('menu-torneo')
      expect(menu.getAttribute('data-hacia')).toBe('arriba')
      expect(menu.style.bottom).toBe('calc(100% + 4px)')
      expect(menu.style.top).toBe('')
      // Una fila alta (cabe abajo): abajo.
      fireEvent.click(boton)
      boton.getBoundingClientRect = caja(200, 44)
      fireEvent.click(boton)
      expect(screen.getByTestId('menu-torneo').getAttribute('data-hacia')).toBe('abajo')
    } finally {
      alto.mockRestore()
      nav.remove()
    }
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

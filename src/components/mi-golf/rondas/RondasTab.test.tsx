import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { RondasTab } from './RondasTab'
import type { FilaRondaVM, MesDeRondasVM, RondasVM } from '@/lib/mi-golf/view-models'

const refrescar = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar }) }))

const LEONES = { nombre: 'C.G. Los Leones', recorrido: null, esFederado: true, monograma: 'LL', logo: null }

const fila = (id: string, fecha: string, hoyos: 18 | 9, gross: number, over: Partial<FilaRondaVM> = {}): FilaRondaVM =>
  ({ id, club: LEONES, fecha, hoyos, gross, vsPar: null, formatoJuego: 'stroke_play', modoJuego: null, fueraDePromedios: null, ...over })
const R1 = fila('r1', '2026-12-06', 18, 84)
const R2 = fila('r2', '2026-12-02', 9, 41)
const R3 = fila('r3', '2026-11-20', 18, 88)
const mes = (m: string, rotulo: string, rondas: FilaRondaVM[]): MesDeRondasVM => ({ mes: m, rotulo, rondas })

function vm(over: Partial<Extract<RondasVM['lista'], { estado: 'ok' }>> = {}): RondasVM {
  return {
    enJuego: { estado: 'nada' },
    lista: {
      estado: 'ok', total: 3,
      record18: { score: 84, vsPar: 12, fecha: '2026-12-06', roundId: 'r1', club: LEONES },
      record9: { score: 41, vsPar: 5, fecha: '2026-12-02', roundId: 'r2', club: LEONES },
      porFiltro: {
        todas: [mes('2026-12', 'Diciembre', [R1, R2]), mes('2026-11', 'Noviembre', [R3])],
        '18': [mes('2026-12', 'Diciembre', [R1]), mes('2026-11', 'Noviembre', [R3])],
        '9': [mes('2026-12', 'Diciembre', [R2])],
      },
      ...over,
    },
  }
}

const filas = () => screen.getAllByTestId('mg-ronda-fila')

describe('RondasTab', () => {
  it('total = filas de «Todas», récords con su vs par y acceso a todas las rondas', () => {
    render(<RondasTab vm={vm()} />)
    expect(screen.getByTestId('mg-rondas-total').textContent).toBe('3')
    expect(filas()).toHaveLength(3)
    expect(screen.getByText('Récord 18 hoyos')).toBeTruthy()
    expect(screen.getByText('Récord 9 hoyos')).toBeTruthy()
    expect(screen.getByText('+12')).toBeTruthy()
    expect(screen.getByText('+5')).toBeTruthy()
    const historial = screen.getByRole('link', { name: 'Historial' })
    expect(historial.getAttribute('href')).toBe('/perfil/historial')
    expect(historial.style.minHeight).toBe('44px')
    // En la fila de los filtros (arriba a la derecha), no al pie de la lista.
    expect(screen.getByRole('group', { name: 'Filtrar rondas' }).contains(historial)).toBe(true)
    expect(filas()[0].getAttribute('href')).toBe('/perfil/historial/r1')
    expect(screen.getByRole('heading', { level: 2, name: 'Diciembre' })).toBeTruthy()
  })

  it('la línea bajo el club es solo la fecha; lo que no es score propio lo dice bajo el gross (Equipo, Match Play, hoyos de la parcial)', () => {
    const scramble = fila('s', '2026-12-12', 18, 64, { formatoJuego: 'scramble', fueraDePromedios: 'bola_compartida' })
    const match = fila('m', '2026-12-05', 18, 86, { formatoJuego: 'match_play', fueraDePromedios: 'match_play' })
    const parcial = { ...fila('p', '2026-12-03', 18, 58, { fueraDePromedios: 'parcial' }), hoyos: 12 }
    const normal = fila('n', '2026-12-02', 18, 88)
    const meses = [mes('2026-12', 'Diciembre', [scramble, match, parcial, normal])]
    render(<RondasTab vm={vm({ total: 4, porFiltro: { todas: meses, '18': meses, '9': [] } })} />)
    expect(within(filas()[0]).getByText('Sábado 12')).toBeTruthy()
    expect(within(filas()[0]).getByTestId('mg-ronda-nota').textContent).toBe('Equipo')
    expect(within(filas()[1]).getByText('Sábado 5')).toBeTruthy()
    expect(within(filas()[1]).getByTestId('mg-ronda-nota').textContent).toBe('Match Play')
    expect(within(filas()[2]).getByTestId('mg-ronda-nota').textContent).toBe('12 hoyos')
    expect(within(filas()[3]).queryByTestId('mg-ronda-nota')).toBeNull()
    for (const f of filas()) expect(f.textContent).not.toMatch(/Scramble|18 hoyos/)
  })

  it('el círculo de la fila es el logo del club; sin logo, sus iniciales', () => {
    const conLogo = fila('l', '2026-12-06', 18, 84, { club: { ...LEONES, logo: '/clubes/5.webp' } })
    const sinLogo = fila('x', '2026-12-05', 18, 90, { club: { nombre: 'Smoke Course', recorrido: null, esFederado: false, monograma: 'SC', logo: null } })
    const meses = [mes('2026-12', 'Diciembre', [conLogo, sinLogo])]
    render(<RondasTab vm={vm({ total: 2, porFiltro: { todas: meses, '18': meses, '9': [] } })} />)
    expect(within(filas()[0]).getByTestId('mg-escudo-logo').getAttribute('src')).toContain('clubes%2F5.webp')
    expect(within(filas()[0]).queryByTestId('mg-escudo-monograma')).toBeNull()
    expect(within(filas()[1]).getByTestId('mg-escudo-monograma').textContent).toBe('SC')
  })

  it('cada filtro mide al menos 44 × 44 px de área de toque', () => {
    render(<RondasTab vm={vm()} />)
    for (const n of ['Todas', '18 hoyos', '9 hoyos']) {
      const b = screen.getByRole('button', { name: n }) as HTMLButtonElement
      expect(b.style.minHeight).toBe('44px')
      expect(b.style.minWidth).toBe('44px')
    }
  })

  it('el filtro cambia la lista (y no el total); cada botón dice si está activo', () => {
    render(<RondasTab vm={vm()} />)
    const boton = (n: string) => screen.getByRole('button', { name: n })
    expect(boton('Todas').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(boton('9 hoyos'))
    expect(boton('9 hoyos').getAttribute('aria-pressed')).toBe('true')
    expect(boton('Todas').getAttribute('aria-pressed')).toBe('false')
    expect(filas()).toHaveLength(1)
    expect(within(filas()[0]).getByText('41')).toBeTruthy()
    fireEvent.click(boton('18 hoyos'))
    expect(filas()).toHaveLength(2)
    expect(screen.getByTestId('mg-rondas-total').textContent).toBe('3')
  })

  it('un filtro sin rondas lo dice corto, sin afirmar que no tienes rondas', () => {
    render(<RondasTab vm={vm({ total: 1, record9: null, porFiltro: { todas: [mes('2026-12', 'Diciembre', [R1])], '18': [mes('2026-12', 'Diciembre', [R1])], '9': [] } })} />)
    expect(screen.queryByText('Récord 9 hoyos')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '9 hoyos' }))
    expect(screen.getByText('Sin rondas de 9 hoyos')).toBeTruthy()
    expect(screen.queryAllByTestId('mg-ronda-fila')).toHaveLength(0)
  })

  it('sin rondas: invita a anotar la primera, sin filtros ni total', () => {
    render(<RondasTab vm={vm({ total: 0, record18: null, record9: null, porFiltro: { todas: [], '18': [], '9': [] } })} />)
    expect(screen.getByText('Aún no tienes rondas.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Anotar una ronda' })).toBeTruthy()
    expect(screen.queryByTestId('mg-rondas-total')).toBeNull()
    expect(screen.queryByRole('button', { name: '9 hoyos' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('si no cargan las rondas, lo dice (no afirma que no tienes) con un único «Reintentar»', () => {
    render(<RondasTab vm={{ enJuego: { estado: 'nada' }, lista: { estado: 'error' } }} />)
    expect(screen.getByText('No cargó')).toBeTruthy()
    expect(screen.queryByText(/Aún no tienes rondas/)).toBeNull()
    const botones = screen.getAllByRole('button', { name: 'Reintentar' })
    expect(botones).toHaveLength(1)
    fireEvent.click(botones[0])
    expect(refrescar).toHaveBeenCalledTimes(1)
  })

  it('con todo cargado no ofrece reintentar', () => {
    render(<RondasTab vm={vm()} />)
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })
})

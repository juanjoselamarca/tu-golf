import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import PadreHijoEnVivo from './PadreHijoEnVivo'
import { BASE_PH, CASOS_PH, HOYOS_PH, TERMINADAS_PH } from './__fixtures__/padre-hijo'
import type { LiveTeam } from '../types'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

// Para probar que una falla de la presentación deja la tabla: el GWI revienta cuando se pide.
const romper = vi.hoisted(() => ({ gwi: false }))
vi.mock('./GwiDeLaPareja', async (original) => {
  const real = await original<typeof import('./GwiDeLaPareja')>()
  return {
    GwiDeLaPareja: (p: ComponentProps<typeof real.GwiDeLaPareja>) => {
      if (romper.gwi) throw new Error('GWI roto')
      return real.GwiDeLaPareja(p)
    },
  }
})

const props = (equipos: LiveTeam[], delEvento = true) => ({
  teams: equipos, competencia: equipos, holeCount: HOYOS_PH, formato: 'scramble', delEvento,
})
const filas = () => Array.from(document.querySelectorAll<HTMLTableRowElement>('tbody tr[data-fila]'))
const fila = (nombre: string) => filas().find((tr) => tr.textContent?.includes(nombre))!
const gwiDe = (nombre: string) => fila(nombre).querySelector('[data-testid="gwi-de-la-pareja"]')?.textContent
const flechaDe = (nombre: string) => fila(nombre).querySelector('[data-flecha]')?.getAttribute('data-flecha') ?? null
const marcadas = () => filas().filter((tr) => tr.dataset.marcada).map((tr) => tr.dataset.fila)
const tira = () => screen.queryByTestId('tira-de-la-jugada')?.textContent ?? null

function reducido(si: boolean) {
  window.matchMedia = vi.fn(() => ({ matches: si, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia
}

beforeEach(() => { romper.gwi = false; reducido(false) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Padre-Hijo en vivo', () => {
  it('abrir la pantalla: todo al día y quieto (sin marca, sin tira, sin flechas), con GWI y leyenda', () => {
    render(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    expect(filas().map((tr) => tr.querySelector('td')?.textContent)).toEqual(['1', '2', '3', '4', '5'])
    expect(marcadas()).toEqual([])
    expect(tira()).toBeNull()
    expect(flechaDe('Chadwick')).toBeNull()
    expect(gwiDe('Chadwick')).toBe('52 %')
    expect(screen.getByRole('columnheader', { name: 'GWI' })).toBeTruthy()
    // Columnas del mockup: Pos · Pareja · Neto · Thru · GWI (el bruto queda en la tarjeta de la pareja).
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Pos', 'Pareja', 'Neto', 'Thru', 'GWI'])
    expect(screen.getByTestId('leyenda-del-gwi').textContent).toContain('GWI: % de ganar el torneo según el neto y los hoyos que quedan.')
  })

  it('eagle: marca solo a quien sube y jugó un hoyo más; tira «nuevos líderes»; flechas', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    expect(marcadas()).toEqual(['cha'])
    const cha = fila('Chadwick')
    expect(Array.from(cha.querySelectorAll('td')).every((td) => td.classList.contains('ev-fila'))).toBe(true)
    expect(cha.querySelector('.ev-num')?.textContent).toBe('−5')
    expect(tira()).toBe('Chadwick · Chadwick, eagle en el 16 · nuevos líderes')
    expect(flechaDe('Chadwick')).toBe('sube')
    expect(flechaDe('Lamarca')).toBe('baja')
    expect(flechaDe('Soto')).toBeNull()
  })

  it('empatan el liderato: se marca quien alcanza, no el líder; tira «empatan el liderato»', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.empatan)} />)
    expect(marcadas()).toEqual(['ros'])
    expect(tira()).toBe('Ross · Ross, birdie en el 15 · empatan el liderato')
  })

  it('una pareja baja: nadie marcado, sin tira, flecha roja', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.bajaUna)} />)
    expect(marcadas()).toEqual([])
    expect(tira()).toBeNull()
    expect(flechaDe('Ross')).toBe('baja')
  })

  it('corrección del comité: sin marca ni tira, las cifras saltan al valor nuevo, las flechas sí', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.comite)} />)
    expect(marcadas()).toEqual([])
    expect(tira()).toBeNull()
    expect(gwiDe('Chadwick')).toBe('▲subió17 %')
    expect(flechaDe('Chadwick')).toBe('sube')
  })

  it('una jugada: la cifra corre desde el valor de antes (no salta)', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    const antes = gwiDe('Chadwick')
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    expect(gwiDe('Chadwick')).toBe(`▲subió${antes}`)
  })

  it('movimiento reducido: la cifra no corre (el destello de color sí queda)', () => {
    reducido(true)
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    expect(gwiDe('Chadwick')).toBe('▲subió52 %')
    expect(marcadas()).toEqual(['cha'])
  })

  it('volver a la app: lo que cambió mientras no se miraba aparece quieto', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    expect(marcadas()).toEqual([])
    expect(tira()).toBeNull()
    expect(gwiDe('Chadwick')).toBe('▲subió52 %')
  })

  it('la marca se apaga a los 5 s', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    expect(marcadas()).toEqual(['cha'])
    act(() => { vi.advanceTimersByTime(5000) })
    expect(marcadas()).toEqual([])
  })

  it('todas las parejas terminadas: sin columna GWI ni leyenda (el empate lo resuelve el desempate)', () => {
    render(<PadreHijoEnVivo {...props(TERMINADAS_PH)} />)
    expect(screen.queryByRole('columnheader', { name: 'GWI' })).toBeNull()
    expect(screen.queryByTestId('leyenda-del-gwi')).toBeNull()
    expect(screen.queryAllByTestId('gwi-de-la-pareja')).toHaveLength(0)
    expect(screen.getByRole('columnheader', { name: 'Gross' })).toBeTruthy()
  })

  it('fuera de un evento: la tabla de siempre, sin GWI', () => {
    render(<PadreHijoEnVivo {...props(BASE_PH, false)} />)
    expect(screen.queryByRole('columnheader', { name: 'GWI' })).toBeNull()
  })

  it('si la presentación revienta, la tabla igual muestra posiciones y netos', () => {
    romper.gwi = true
    vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    expect(filas().map((tr) => {
      const c = tr.querySelectorAll('td')
      return `${c[0].textContent} ${c[2].textContent}`
    })).toEqual(['1 −4', '2 −3', 'T3 −2', 'T3 −2', '5 −1'])
    expect(screen.queryByRole('columnheader', { name: 'GWI' })).toBeNull()
  })
})

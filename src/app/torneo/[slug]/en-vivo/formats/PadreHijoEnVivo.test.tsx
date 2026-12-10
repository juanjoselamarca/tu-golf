import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import PadreHijoEnVivo, { esPadreHijoEnVivo } from './PadreHijoEnVivo'
import { BASE_PH, CASOS_PH, HOYOS_PH, TERMINADAS_PH, pareja } from './__fixtures__/padre-hijo'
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

const props = (equipos: LiveTeam[], delEvento = true, extra: { formato?: string; holeCount?: number; cerrado?: boolean } = {}) => ({
  teams: equipos, competencia: equipos, holeCount: HOYOS_PH, formato: 'scramble', delEvento, ...extra,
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
    // Decisión de Juanjo (10-dic): el Gross se queda. Pos · Pareja · Gross · Neto · Thru · GWI.
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Pos', 'Pareja', 'Gross', 'Neto', 'Thru', 'GWI'])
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

describe('Padre-Hijo en vivo: correcciones de la revisión (#1088)', () => {
  it('solo el scramble de 9 por neto de un evento es Padre-Hijo (best ball, foursome y 18 hoyos no)', () => {
    const base = { teams: BASE_PH, delEvento: true, holeCount: HOYOS_PH }
    expect(esPadreHijoEnVivo({ ...base, formato: 'scramble' })).toBe(true)
    expect(esPadreHijoEnVivo({ ...base, formato: 'best_ball' })).toBe(false)
    expect(esPadreHijoEnVivo({ ...base, formato: 'foursome' })).toBe(false)
    expect(esPadreHijoEnVivo({ ...base, formato: 'scramble', holeCount: 18 })).toBe(false)
    expect(esPadreHijoEnVivo({ ...base, formato: 'scramble', delEvento: false })).toBe(false)
    expect(esPadreHijoEnVivo({ ...base, formato: 'scramble', teams: [] })).toBe(false)
    render(<PadreHijoEnVivo {...props(BASE_PH, true, { formato: 'best_ball' })} />)
    expect(screen.queryByRole('columnheader', { name: 'GWI' })).toBeNull()
  })

  it('torneo cerrado: sin columna GWI ni leyenda, con el Gross', () => {
    render(<PadreHijoEnVivo {...props(BASE_PH, true, { cerrado: true })} />)
    expect(screen.queryByRole('columnheader', { name: 'GWI' })).toBeNull()
    expect(screen.queryByTestId('leyenda-del-gwi')).toBeNull()
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Pos', 'Pareja', 'Gross', 'Neto', 'Thru'])
  })

  it('salidas escalonadas (dos terminadas, una sin salir): sigue la columna GWI', () => {
    const escalonadas = [pareja('lam', -6, 9), pareja('ros', -5, 9), pareja('cha', 0, 0)]
    render(<PadreHijoEnVivo {...props(escalonadas)} />)
    expect(screen.getByRole('columnheader', { name: 'GWI' })).toBeTruthy()
    expect(gwiDe('Chadwick')).toMatch(/%$/)
  })

  it('fila marcada: Pos, Gross y Thru en --text; el nombre reserva su ancho en 700 (la fila no salta)', () => {
    const { rerender } = render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    rerender(<PadreHijoEnVivo {...props(CASOS_PH.eagle)} />)
    const celdas = fila('Chadwick').querySelectorAll('td')
    expect(celdas[0].style.color).toBe('var(--text)')
    expect(celdas[2].style.color).toBe('var(--text)')
    expect(celdas[4].style.color).toBe('var(--text)')
    expect(fila('Lamarca').querySelectorAll('td')[4].style.color).toBe('var(--text-2)')
    for (const tr of filas()) {
      const capas = Array.from(tr.querySelectorAll<HTMLElement>('button span[style*="grid-area"]'))
      expect(capas).toHaveLength(2)
      expect(capas[0].getAttribute('aria-hidden')).toBe('true')
      expect(capas[0].style.fontWeight).toBe('700')
      expect(capas[0].style.visibility).toBe('hidden')
    }
  })

  it('sin flecha, su caja de ancho fijo queda vacía: la columna GWI no cambia de ancho cuando aparece la primera', () => {
    render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    for (const tr of filas()) {
      const gwi = tr.querySelector('[data-testid="gwi-de-la-pareja"]')
      if (!gwi) continue
      expect(gwi.querySelector('[data-flecha]')).toBeNull()
      const hueco = gwi.querySelector<HTMLElement>('[data-hueco-flecha]')!
      expect(hueco.textContent).toBe('')
      expect(hueco.style.width).toBe('10px')
      expect(hueco.style.display).toBe('inline-block')
      expect(hueco.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('el «·» entre los dos nombres va pegado al primero (espacio duro): nunca queda solo al inicio de una línea', () => {
    render(<PadreHijoEnVivo {...props(BASE_PH)} />)
    const capas = Array.from(fila('Lamarca').querySelectorAll<HTMLElement>('button span[style*="grid-area"]'))
    for (const c of capas) {
      expect(c.textContent).toContain(' · ')
      expect(c.textContent).not.toContain(' · ')
    }
  })
})

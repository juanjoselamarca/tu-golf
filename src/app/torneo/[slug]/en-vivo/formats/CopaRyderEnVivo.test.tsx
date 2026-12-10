import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import CopaRyder from './CopaRyder'
import { BASE, conValor, copaCon, match, r1, r1f, r2, r2b, r3, r4, r4f, r5, r6, r7 } from './__fixtures__/copa-del-mockup'
import { DURACION_COPA_MS } from '@/lib/en-vivo/transiciones'

// Transiciones de la copa en vivo (criterios §B): cada `rerender` es una respuesta nueva del polling.
const enVivo = (copa: CopaEnVivo) => <CopaRyder copa={copa} enVivo />
const destellos = () => screen.queryAllByTestId('fila-destello').map((d) => d.getAttribute('data-destello'))
const tira = () => screen.queryByTestId('tira-de-la-jugada')?.textContent ?? null
const panel = (lado: 'A' | 'B') => screen.getByTestId(`gwi-panel-${lado}`).getAttribute('aria-label')

// 3-3 con Lamarca-Ross en juego: si Ross gana, Senior llega a 4 y gana la copa.
const r7f = match('m7', 'Pablo Reyes', 'Tomás Morales', 'cerrado', '2&1', 'b', 8)
const ANTES_DE_LA_COPA = copaCon([r1, r2, r3, r4f, r5, r6, r7f], { A: 2, B: 3 })
const COPA_GANADA = copaCon([r1f, r2, r3, r4f, r5, r6, r7f], { A: 2, B: 4 }, 'B')

function movimientoReducido(reducido: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reducido && q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  }))
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('CopaRyder en vivo: transiciones', () => {
  it('abrir es quieto: GWI sin flechas, sin destello, sin tira ni copa', () => {
    render(enVivo(copaCon(BASE)))
    expect(panel('A')).toBe('Junior: 21 % de ganar la copa')
    expect(panel('B')).toBe('Senior: 56 % de ganar la copa')
    expect(screen.getByTestId('gwi-puntos-por-jugar').textContent).toBe('4 puntos por jugar')
    expect(destellos()).toEqual([])
    expect(tira()).toBeNull()
    expect(screen.queryByTestId('celebracion-de-la-copa')).toBeNull()
  })

  it('un hoyo sin punto: destella la fila, el GWI sube con flecha, sin tira', () => {
    const { rerender } = render(enVivo(copaCon(BASE)))
    rerender(enVivo(copaCon([r1, r2b, r3, r4, r5, r6, r7])))
    expect(destellos()).toEqual(['ev-destello-a'])
    expect(panel('A')).toBe('Junior: 29 % de ganar la copa, subió')
    expect(panel('B')).toBe('Senior: 44 % de ganar la copa, bajó')
    expect(tira()).toBeNull()
  })

  it('un punto: la tira dice quién ganó y la fila queda con el tinte del ganador', () => {
    const { rerender } = render(enVivo(copaCon(BASE)))
    rerender(enVivo(copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 })))
    expect(destellos()).toEqual(['ev-cierre-b'])
    expect(tira()).toBe('Punto Senior · Ross gana 3&2 a Lamarca')
    expect(screen.getByTestId('gwi-puntos-por-jugar').textContent).toBe('3 puntos por jugar')
  })

  it('cambios simultáneos: las dos filas destellan y salen las dos tiras', () => {
    const { rerender } = render(enVivo(copaCon(BASE)))
    rerender(enVivo(copaCon([r1f, r2b, r3, r4f, r5, r6, r7], { A: 2, B: 3 })))
    expect(destellos()).toEqual(['ev-cierre-b', 'ev-destello-a', 'ev-cierre-oro'])
    expect(tira()).toContain('Punto Senior · Ross gana 3&2 a Lamarca')
    expect(tira()).toContain('Medio punto para cada uno · Pizarro y Navarro empatan')
  })

  it('una corrección no celebra: sin destello ni tira, flechas sí', () => {
    const { rerender } = render(enVivo(copaCon([r1f, r2, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 })))
    rerender(enVivo(copaCon(BASE)))
    expect(destellos()).toEqual([])
    expect(tira()).toBeNull()
    expect(panel('B')).toBe('Senior: 56 % de ganar la copa, bajó')
  })

  it('la copa ganada se celebra una vez y queda la franja en lugar del GWI', () => {
    vi.useFakeTimers()
    const { rerender } = render(enVivo(ANTES_DE_LA_COPA))
    rerender(enVivo(COPA_GANADA))
    const copa = screen.getByTestId('celebracion-de-la-copa')
    expect(copa.textContent).toContain('Senior')
    expect(copa.textContent).toContain('gana la Copa Ryder')
    expect(copa.textContent).toContain('4 a 2')
    expect(tira()).toBeNull()
    expect(screen.getByTestId('franja-de-la-copa').textContent).toBe('Senior ganó la copa')
    expect(screen.queryByTestId('gwi-de-la-copa')).toBeNull()
    act(() => { vi.advanceTimersByTime(DURACION_COPA_MS + 10) })
    expect(screen.queryByTestId('celebracion-de-la-copa')).toBeNull()
    // Una actualización sin cambios en la copa ya decidida no la vuelve a celebrar.
    rerender(enVivo({ ...COPA_GANADA }))
    expect(screen.queryByTestId('celebracion-de-la-copa')).toBeNull()
    expect(screen.getByTestId('franja-de-la-copa')).toBeTruthy()
  })

  it('el comité la deja sin dueño y el MISMO equipo la gana de nuevo con una jugada: se celebra otra vez', () => {
    vi.useFakeTimers()
    const { rerender } = render(enVivo(ANTES_DE_LA_COPA))
    rerender(enVivo(COPA_GANADA))
    expect(screen.getByTestId('celebracion-de-la-copa')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(DURACION_COPA_MS + 10) })
    rerender(enVivo(ANTES_DE_LA_COPA))
    expect(screen.queryByTestId('franja-de-la-copa')).toBeNull()
    rerender(enVivo(COPA_GANADA))
    expect(screen.getByTestId('celebracion-de-la-copa').textContent).toContain('Senior')
  })

  it('el comité revierte y la copa la gana el OTRO equipo con una jugada: ese resultado nuevo sí se celebra', () => {
    vi.useFakeTimers()
    const { rerender } = render(enVivo(ANTES_DE_LA_COPA))
    rerender(enVivo(COPA_GANADA))
    expect(screen.getByTestId('celebracion-de-la-copa').textContent).toContain('Senior')
    act(() => { vi.advanceTimersByTime(DURACION_COPA_MS + 10) })
    // El comité corrige (Reyes-Morales pasa a Junior) y Lamarca-Ross vuelve a estar en juego: 3 a 2, sin dueño.
    const r7a = match('m7', 'Pablo Reyes', 'Tomás Morales', 'cerrado', '2&1', 'a', 8)
    rerender(enVivo(copaCon([r1, r2, r3, r4f, r5, r6, r7a], { A: 3, B: 2 })))
    expect(screen.queryByTestId('celebracion-de-la-copa')).toBeNull()
    // Lamarca gana su match con una jugada: Junior llega a 4 y gana la copa.
    const r1a = match('m1', 'Tomás Lamarca', 'Cristián Ross', 'cerrado', '3&2', 'a', 7)
    rerender(enVivo(copaCon([r1a, r2, r3, r4f, r5, r6, r7a], { A: 4, B: 2 }, 'A')))
    const copa = screen.getByTestId('celebracion-de-la-copa')
    expect(copa.textContent).toContain('Junior')
    expect(screen.getByTestId('franja-de-la-copa').textContent).toBe('Junior ganó la copa')
  })

  it('match terminado empatado: «½ y ½» en 700, como el generador (pesoSec: final ? 700 : 400)', () => {
    render(enVivo(copaCon(BASE)))
    const fila = screen.getAllByTestId('fila-del-match').find((f) => f.textContent!.includes('Felipe Castro'))!
    expect(within(fila).getByText('½ y ½').style.fontWeight).toBe('700')
  })

  it('abrir con la copa ya decidida: solo la franja, sin celebración', () => {
    render(enVivo(COPA_GANADA))
    expect(screen.queryByTestId('celebracion-de-la-copa')).toBeNull()
    expect(screen.getByTestId('franja-de-la-copa').textContent).toBe('Senior ganó la copa')
  })

  it('copa empatada: se celebra en dorado con «Copa empatada · 3½ a 3½» y queda la franja', () => {
    const antes = copaCon([r1, r2f(), r3, r4f, r5, r6, r7f], { A: 3, B: 3 })
    const ahora = copaCon([{ ...r1f, estado: 'cerrado', marcador: 'AS', lider: null, jugados: 9 }, r2f(), r3, r4f, r5, r6, r7f], { A: 3.5, B: 3.5 }, 'empate')
    const { rerender } = render(enVivo(antes))
    rerender(enVivo(ahora))
    const copa = screen.getByTestId('celebracion-de-la-copa')
    expect(copa.textContent).toContain('Copa empatada')
    expect(copa.textContent).toContain('3½ a 3½')
    expect(copa.textContent).not.toContain('gana la Copa Ryder')
    expect(screen.getByTestId('franja-de-la-copa').textContent).toBe('Copa empatada')
  })

  it('movimiento reducido: sin celebración ni cifras que corren; la franja igual', () => {
    movimientoReducido(true)
    const { rerender } = render(enVivo(ANTES_DE_LA_COPA))
    rerender(enVivo(COPA_GANADA))
    expect(screen.queryByTestId('celebracion-de-la-copa')).toBeNull()
    expect(screen.getByTestId('franja-de-la-copa')).toBeTruthy()
  })

  it('fuera del en vivo (portada, copa cerrada): sin GWI ni transiciones', () => {
    const { rerender } = render(<CopaRyder copa={copaCon(BASE)} />)
    expect(screen.queryByTestId('gwi-de-la-copa')).toBeNull()
    rerender(<CopaRyder copa={copaCon([r1f, r2b, r3, r4, r5, r6, r7], { A: 1.5, B: 2.5 })} />)
    expect(destellos()).toEqual([])
    expect(tira()).toBeNull()
  })
})

describe('CopaRyder en vivo: la C del capitán y el ×N son parámetros', () => {
  const conCapitan = (m: MatchEnVivo): MatchEnVivo => ({ ...m, b: { ...m.b, capitan: true } })
  // NombreDeLaFila lleva copias invisibles (mide si el nombre cabe): se mira que esté en la fila del capitán y en
  // ninguna otra.
  const conC = (quien: string) => {
    for (const b of screen.getAllByTestId('fila-del-match')) {
      expect(within(b).queryAllByTestId('marca-de-capitan').length > 0).toBe(b.textContent?.includes(quien) ?? false)
    }
  }
  const fila = (id: string) => screen.getAllByTestId('fila-del-match').find((b) => b.closest('li')?.textContent?.includes(id)) as HTMLElement

  it('sin C ni ×2: la fila del mockup', () => {
    render(enVivo(copaCon(BASE)))
    expect(screen.queryAllByTestId('marca-de-capitan')).toEqual([])
    expect(screen.queryAllByTestId('fila-multiplicador')).toEqual([])
  })
  it('solo con C: el sello junto al capitán, sin ×2', () => {
    render(enVivo(copaCon([conCapitan(r1), r2, r3, r4, r5, r6, r7])))
    conC('Ross')
    expect(screen.queryAllByTestId('fila-multiplicador')).toEqual([])
  })
  it('con C y ×2: los dos sellos, en juego y terminado; la tira suma 2 puntos', () => {
    const { rerender } = render(enVivo(copaCon([conCapitan(conValor(r1, 2)), r2, r3, r4, r5, r6, r7])))
    conC('Ross')
    expect(within(fila('Ross')).getByTestId('fila-multiplicador').textContent).toBe('×2')
    rerender(enVivo(copaCon([conCapitan(conValor(r1f, 2)), r2, r3, r4, r5, r6, r7], { A: 1.5, B: 3.5 })))
    expect(within(fila('Ross')).getByTestId('fila-multiplicador').textContent).toBe('×2')
    conC('Ross')
    expect(tira()).toBe('2 puntos Senior · Ross gana 3&2 a Lamarca')
  })
  it('×2 empatado: «1 punto para cada uno»', () => {
    const { rerender } = render(enVivo(copaCon([r1, r2, r3, conValor(r4, 2), r5, r6, r7])))
    rerender(enVivo(copaCon([r1, r2, r3, conValor(r4f, 2), r5, r6, r7], { A: 2.5, B: 2.5 })))
    expect(tira()).toBe('1 punto para cada uno · Pizarro y Navarro empatan')
  })
})

/** Vidal-Soto terminado para Junior (2&1). */
function r2f(): MatchEnVivo { return match('m2', 'Pedro Vidal', 'Luis Soto', 'cerrado', '2&1', 'a', 8) }

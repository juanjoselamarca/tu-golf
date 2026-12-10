// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { COPY_PUNTAJE, PuntajeDeLaCopaVista } from './PuntajeDeLaCopaSection'
import type { ValorEnCopa } from '../hooks/useValorEnCopa'

const copa = (extra: Partial<ValorEnCopa> = {}): ValorEnCopa => ({
  cargando: false, disponible: true, bloqueado: false, encendido: false, guardando: false, error: null, errorDeLectura: false,
  matches: [{ id: 'g1', nombre: 'Match 1', valor: 1, capitanes: false }, { id: 'g6', nombre: 'Match 6', valor: 2, capitanes: true }],
  puntosEnJuego: 7, leyendo: false, reintentar: vi.fn(), alternar: vi.fn(), cambiarValor: vi.fn(), alternarCapitanes: vi.fn(),
  confirmModalProps: { isOpen: false, onConfirm: vi.fn(), onCancel: vi.fn(), title: '', description: '' },
  ...extra,
})

describe('PuntajeDeLaCopaVista', () => {
  it('apagado: el interruptor y la línea de la copa, sin la lista de matches', () => {
    render(<PuntajeDeLaCopaVista copa={copa()} />)
    expect(screen.getByRole('switch', { name: 'Puntaje personalizado' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('7 puntos en juego · gana con 4')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Puntos de Match 1' })).toBeNull()
  })

  it('prendido: «vale 1 · 2 · 3» y «Capitanes» por match, marcados según su valor', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ encendido: true })} />)
    expect(screen.getByRole('button', { name: 'Match 6 vale 2 puntos' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Match 1 vale 1 punto' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Match 6: match de capitanes' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Se bloquea al empezar el primer match')).toBeTruthy()
    // Dice que el valor es por match y que «Capitanes» no cambia los puntos (07-dic).
    expect(screen.getByText(COPY_PUNTAJE.ayuda)).toBeTruthy()
  })

  it('bloqueado: todo deshabilitado con el aviso del bloqueo', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ encendido: true, bloqueado: true })} />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Match 1 vale 3 puntos' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Match 6: match de capitanes' }) as HTMLButtonElement).disabled).toBe(true)
    // En pasado y con el texto del rechazo del servidor; el aviso en futuro ya no aparece.
    expect(screen.getByText('La copa ya empezó: el puntaje quedó fijo.')).toBeTruthy()
    expect(screen.queryByText('Se bloquea al empezar el primer match')).toBeNull()
  })

  it('no se pudo leer: la tarjeta queda con el error y «Reintentar» de 44 px', () => {
    const reintentar = vi.fn()
    render(<PuntajeDeLaCopaVista copa={copa({ matches: [], error: 'No se pudo leer el puntaje de la copa.', reintentar })} />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudo leer el puntaje de la copa.')
    const boton = screen.getByRole('button', { name: 'Reintentar' })
    expect(boton.style.minHeight).toBe('44px')
    fireEvent.click(boton)
    expect(reintentar).toHaveBeenCalledTimes(1)
  })

  it('releyendo: «Reintentando…» y el botón deshabilitado (no se apilan lecturas)', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ matches: [], error: 'No se pudo leer el puntaje de la copa.', leyendo: true })} />)
    const boton = screen.getByRole('button', { name: 'Reintentando…' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    expect(boton.getAttribute('aria-busy')).toBe('true')
  })

  it('falla una relectura con matches en pantalla: el error trae «Reintentar» (Fable G v3 P2-1)', () => {
    const reintentar = vi.fn()
    render(<PuntajeDeLaCopaVista copa={copa({ encendido: true, error: 'No se pudo leer el puntaje de la copa.', errorDeLectura: true, reintentar })} />)
    expect(screen.getByRole('alert').textContent).toBe('No se pudo leer el puntaje de la copa.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalledTimes(1)
  })

  it('error al guardar con matches: sin «Reintentar» (se reintenta tocando el control)', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ encendido: true, error: 'No se pudo guardar el puntaje. Intenta de nuevo.' })} />)
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
  })

  it('sin la migración: no disponible y deshabilitado', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ disponible: false })} />)
    expect(screen.getByText('El puntaje personalizado todavía no está disponible.')).toBeTruthy()
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
  })

  // DESIGN.md §4: piso 13 px. La línea del bloqueo y la de «no disponible» iban en 12 px (QA 7-dic).
  it('las líneas de ayuda van a 13 px o más', () => {
    const { unmount } = render(<PuntajeDeLaCopaVista copa={copa({ encendido: true })} />)
    const bloqueo = screen.getByText('Se bloquea al empezar el primer match')
    expect(parseFloat(bloqueo.style.fontSize)).toBeGreaterThanOrEqual(13)
    unmount()
    render(<PuntajeDeLaCopaVista copa={copa({ disponible: false })} />)
    const noDisponible = screen.getByText('El puntaje personalizado todavía no está disponible.')
    expect(parseFloat(noDisponible.style.fontSize)).toBeGreaterThanOrEqual(13)
  })
})

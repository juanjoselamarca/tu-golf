// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PuntajeDeLaCopaVista } from './PuntajeDeLaCopaSection'
import type { ValorEnCopa } from '../hooks/useValorEnCopa'

const copa = (extra: Partial<ValorEnCopa> = {}): ValorEnCopa => ({
  cargando: false, disponible: true, bloqueado: false, encendido: false, guardando: false, error: null,
  matches: [{ id: 'g1', nombre: 'Match 1', valor: 1, capitanes: false }, { id: 'g6', nombre: 'Match 6', valor: 2, capitanes: true }],
  puntosEnJuego: 7, puntosParaGanar: 4, alternar: vi.fn(), cambiarValor: vi.fn(), alternarCapitanes: vi.fn(),
  confirmModalProps: { isOpen: false, onConfirm: vi.fn(), onCancel: vi.fn(), title: '', description: '' },
  ...extra,
})

describe('PuntajeDeLaCopaVista', () => {
  it('apagado: el interruptor y la línea de la copa, sin la lista de matches', () => {
    render(<PuntajeDeLaCopaVista copa={copa()} />)
    expect(screen.getByRole('switch', { name: 'Puntaje personalizado' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('Copa a 7 puntos · gana con 4')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Puntos de Match 1' })).toBeNull()
  })

  it('prendido: «vale 1 · 2 · 3» y «Capitanes» por match, marcados según su valor', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ encendido: true })} />)
    expect(screen.getByRole('button', { name: 'Match 6 vale 2 puntos' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Match 1 vale 1 punto' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Match 6: match de capitanes' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Se bloquea al empezar el primer match')).toBeTruthy()
  })

  it('bloqueado: todo deshabilitado con el aviso del bloqueo', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ encendido: true, bloqueado: true })} />)
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Match 1 vale 3 puntos' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Match 6: match de capitanes' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('sin la migración: no disponible y deshabilitado', () => {
    render(<PuntajeDeLaCopaVista copa={copa({ disponible: false })} />)
    expect(screen.getByText('El puntaje personalizado todavía no está disponible.')).toBeTruthy()
    expect((screen.getByRole('switch') as HTMLButtonElement).disabled).toBe(true)
  })
})

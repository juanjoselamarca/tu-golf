// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HandicapDeEquipoSheet } from './HandicapDeEquipoSheet'
import type { HandicapDeEquipo } from '../hooks/useHandicapDeEquipo'

const h = (over: Partial<HandicapDeEquipo> = {}): HandicapDeEquipo => ({
  equipo: { id: 'e1', nombre: 'Los Tigres' } as HandicapDeEquipo['equipo'],
  motivo: 'editar', texto: '', setTexto: vi.fn(), error: null, listo: false, guardando: false, maximo: 36,
  puedeEscribir: () => true, abrir: vi.fn(), cerrar: vi.fn(), guardar: vi.fn(async () => {}), pedirSiFalta: () => false,
  ...over,
})

describe('HandicapDeEquipoSheet', () => {
  it('cerrada no pinta nada', () => {
    const { container } = render(<HandicapDeEquipoSheet h={h({ equipo: null })} />)
    expect(container.textContent).toBe('')
  })

  it('editar: título con el equipo, rango, teclado numérico y Guardar apagado sin número', () => {
    render(<HandicapDeEquipoSheet h={h()} />)
    expect(screen.getByRole('dialog', { name: 'Hándicap de Los Tigres' })).toBeTruthy()
    expect(screen.getByText('El que les dio el club, de 0 a 36.')).toBeTruthy()
    const campo = screen.getByRole('textbox', { name: 'Hándicap de Los Tigres' }) as HTMLInputElement
    expect(campo.inputMode).toBe('numeric')
    expect(campo.placeholder).toBe('0–36')
    const guardar = screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement
    expect(guardar.disabled).toBe(true)
    expect(guardar.style.minHeight).toBe('52px')
  })

  it('falta (lo pidió un cierre): «Falta el hándicap de …» y el aviso de error se anuncia', () => {
    render(<HandicapDeEquipoSheet h={h({ motivo: 'falta', texto: '40', error: 'Va de 0 a 36, sin decimales.' })} />)
    expect(screen.getByText('Falta el hándicap de Los Tigres')).toBeTruthy()
    expect(screen.getByText('Escríbelo para cerrar la tarjeta.')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Va de 0 a 36, sin decimales.')
    expect(screen.getByRole('textbox', { name: 'Hándicap de Los Tigres' }).getAttribute('aria-invalid')).toBe('true')
  })

  it('guardando: «Guardando…» y sin poder cancelar a medias', () => {
    render(<HandicapDeEquipoSheet h={h({ texto: '12', listo: true, guardando: true })} />)
    expect((screen.getByRole('button', { name: 'Guardando…' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Cancelar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

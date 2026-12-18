// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { SelectorTeeInvitado, useTeeAlEnviar } from './SelectorTeeInvitado'

const TEES = [
  { id: 'rF', nombre: 'rojo', genero: 'F', yardaje_total: null, rating: 72.7, slope: 128 },
  { id: 'az', nombre: 'azul', genero: 'M', yardaje_total: 6395, rating: 71.9, slope: 130, deOtraCarta: true },
  { id: 'rM', nombre: 'rojo', genero: 'M', yardaje_total: null, rating: 72.7, slope: 125, deOtraCarta: true },
] as CourseTeeRow[]

const validar: Array<() => boolean> = []
function Campo() {
  const tee = { courseTees: TEES, teeId: null, onTee: () => {} }
  const campo = useTeeAlEnviar(tee)
  validar.push(campo.validarAlEnviar)
  return <SelectorTeeInvitado {...tee} campo={campo} />
}

describe('SelectorTeeInvitado', () => {
  it('dos campos en la misma pantalla: cada aviso enfoca su propio chip', () => {
    validar.length = 0
    render(<><Campo /><Campo /></>)
    const [, segundo] = screen.getAllByRole('radiogroup')
    act(() => { validar[validar.length - 1]() })
    const enfocado = document.activeElement as HTMLElement
    expect(segundo.contains(enfocado)).toBe(true)
    const ids = screen.getAllByRole('radio').map((r) => r.id).filter(Boolean)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('de largo a corto, con el rojo de damas y el de varones juntos', () => {
    validar.length = 0
    render(<Campo />)
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Azul', 'Rojo · Damas', 'Rojo · Varones'])
  })
})

import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { TorneoEnVivo } from '@/lib/data/tournaments/en-vivo'

// La respuesta del polling sin copa (no se pudo leer): la ficha lo dice, nunca queda en blanco.
vi.mock('../en-vivo/use-live-scores', () => ({
  useTorneoEnVivo: (_slug: string, inicial: TorneoEnVivo) => ({ data: { ...inicial, copa: null } }),
}))

import { CopaEnJuego } from './CopaEnJuego'

const inicial = {
  tournament: { slug: 'ryder', live: true, caminoRondaLibre: true, publicaNetoCompleto: true },
  copa: null,
} as unknown as TorneoEnVivo

describe('CopaEnJuego (ficha de una copa jugada o en juego)', () => {
  it('sin copa en la respuesta muestra el aviso con «Reintentar», no una sección vacía', () => {
    render(<CopaEnJuego inicial={inicial} audiencia="player" conSesion={false} slug="ryder" />)
    expect(screen.getByText('No pudimos cargar el resultado de la copa.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Reintentar' }).getAttribute('href')).toBe('/torneo/ryder')
  })

  it('sin armado inicial (el servidor no pudo) muestra el mismo aviso', () => {
    render(<CopaEnJuego inicial={null} audiencia="player" conSesion={false} slug="ryder" />)
    expect(screen.getByText('No pudimos cargar el resultado de la copa.')).toBeTruthy()
  })
})

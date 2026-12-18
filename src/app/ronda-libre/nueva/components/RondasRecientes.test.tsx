import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { RondasRecientes } from './RondasRecientes'

function ronda(course_name: string): RondaReciente {
  return {
    course_name, course_id: null, tees: 'Azul', holes: 9, formato_juego: 'stroke_play', modo_juego: 'neto',
    fecha: '2026-11-27', jugadores: [], equiposDeClub: null,
  } as unknown as RondaReciente
}

describe('RondasRecientes', () => {
  it('muestra el nombre oficial FedeGolf del club, nunca el recortado («Los Leones» → «C.G. Los Leones»)', () => {
    render(<RondasRecientes rondas={[ronda('Los Leones'), ronda('Prince of Wales')]} onRepetir={vi.fn()} />)
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(screen.getByText('Prince Of Wales C.C.')).toBeTruthy()
    expect(screen.queryByText('Los Leones')).toBeNull()
  })

  it('una cancha fuera del catálogo se muestra tal cual', () => {
    render(<RondasRecientes rondas={[ronda('Pebble Beach Golf Links')]} onRepetir={vi.fn()} />)
    expect(screen.getByText('Pebble Beach Golf Links')).toBeTruthy()
  })

  it('la línea de detalle respeta el piso de 13 px (DESIGN.md)', () => {
    render(<RondasRecientes rondas={[ronda('Los Leones')]} onRepetir={vi.fn()} />)
    const detalle = screen.getByText(/9H · 0 jugadores/)
    expect(parseFloat(detalle.style.fontSize)).toBeGreaterThanOrEqual(13)
  })
})

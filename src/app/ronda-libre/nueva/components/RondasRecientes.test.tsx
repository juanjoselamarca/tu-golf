import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { canchaDeLaRonda } from '@/golf/courses/club-oficial'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { RONDAS_PARA_REPETIR, RondasRecientes } from './RondasRecientes'

function ronda(course_name: string, ficha: { nombre: string; fedegolf_club_id: number | null } | null = null): RondaReciente {
  return {
    course_name, cancha: canchaDeLaRonda(course_name, ficha), course_id: null, tees: 'Azul', holes: 9, hoyo_inicio: 1,
    formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-11-27', jugadores: [], equiposDeClub: null,
  } as unknown as RondaReciente
}

describe('RondasRecientes', () => {
  it('muestra el nombre oficial FedeGolf del club, nunca el recortado («Los Leones» → «C.G. Los Leones»)', () => {
    render(<RondasRecientes rondas={[ronda('Los Leones'), ronda('Prince of Wales')]} onRepetir={vi.fn()} />)
    expect(screen.getByText('C.G. Los Leones')).toBeTruthy()
    expect(screen.getByText('Prince Of Wales C.C.')).toBeTruthy()
    expect(screen.queryByText('Los Leones')).toBeNull()
  })

  it('el creador lee 30 rondas para recordar gente; aquí se ofrecen solo las últimas 3', () => {
    render(<RondasRecientes rondas={Array.from({ length: 30 }, (_, i) => ronda(`Cancha ${i}`))} onRepetir={vi.fn()} />)
    expect(screen.getAllByRole('button')).toHaveLength(RONDAS_PARA_REPETIR)
    expect(screen.getByText('Cancha 2')).toBeTruthy()
    expect(screen.queryByText('Cancha 3')).toBeNull()
  })

  it('una cancha fuera del catálogo se muestra tal cual', () => {
    render(<RondasRecientes rondas={[ronda('Pebble Beach Golf Links')]} onRepetir={vi.fn()} />)
    expect(screen.getByText('Pebble Beach Golf Links')).toBeTruthy()
  })

  it('el club en el título y el recorrido al inicio del detalle: dos rondas del mismo club se distinguen', () => {
    const ficha = (r: string) => ({ nombre: `C.G. Las Brisas De Santo Domingo - ${r} (DAMAS)`, fedegolf_club_id: 16 })
    render(<RondasRecientes rondas={[ronda('Sur - Norte', ficha('Sur - Norte')), ronda('Norte - Este', ficha('Norte - Este'))]} onRepetir={vi.fn()} />)
    expect(screen.getAllByText('C.G. Las Brisas De Santo Domingo')).toHaveLength(2)
    expect(screen.getByText(/^Sur - Norte · 27 nov/)).toBeTruthy()
    expect(screen.getByText(/^Norte - Este · 27 nov/)).toBeTruthy()
  })

  it('si la línea se parte, no deja «1» solo ni un «·» colgando (espacios duros)', () => {
    const { container } = render(<RondasRecientes rondas={[ronda('Los Leones')]} onRepetir={vi.fn()} />)
    expect(container.textContent).toContain('0\u00a0jugadores')
    expect(container.textContent).not.toContain('0 jugadores')
    expect(container.textContent).toContain('9H ·\u00a00')
    expect(container.textContent).not.toMatch(/· /)
  })

  it('la línea de detalle respeta el piso de 13 px (DESIGN.md)', () => {
    render(<RondasRecientes rondas={[ronda('Los Leones')]} onRepetir={vi.fn()} />)
    const detalle = screen.getByText(/9H · 0 jugadores/)
    expect(parseFloat(detalle.style.fontSize)).toBeGreaterThanOrEqual(13)
  })
})

// Nombres tal como están guardados en prod (rondas_libres.course_name y su ficha, dic-2026).
describe('canchaDeLaRonda', () => {
  it('una ronda guardada solo con el recorrido toma el club de su ficha', () => {
    expect(canchaDeLaRonda('Sur - Norte', { nombre: 'C.G. Las Brisas De Santo Domingo - Sur - Norte (DAMAS)', fedegolf_club_id: 16 }))
      .toEqual({ club: 'C.G. Las Brisas De Santo Domingo', recorrido: 'Sur - Norte' })
    expect(canchaDeLaRonda('Azul - Roja', { nombre: 'C.G. Rocas De Santo Domingo - Azul - Roja (VARONES)', fedegolf_club_id: 17 }))
      .toEqual({ club: 'C.G. Rocas De Santo Domingo', recorrido: 'Azul - Roja' })
  })

  it('el recorrido que repite el club no es recorrido', () => {
    expect(canchaDeLaRonda('Los Leones', { nombre: 'C.G. Los Leones - Los Leones (VARONES)', fedegolf_club_id: 5 }))
      .toEqual({ club: 'C.G. Los Leones', recorrido: null })
    expect(canchaDeLaRonda('Prince of Wales', { nombre: 'Prince Of Wales C.C. - Prince of Wales (VARONES)', fedegolf_club_id: 4 }))
      .toEqual({ club: 'Prince Of Wales C.C.', recorrido: null })
  })

  it('sin ficha, o con una ficha que no es de un club federado, manda el nombre guardado', () => {
    expect(canchaDeLaRonda('Sur - Norte', null)).toEqual({ club: 'Sur - Norte', recorrido: null })
    expect(canchaDeLaRonda('Cancha del Fundo', { nombre: 'Fundo Los Robles - Hoyos 1-9', fedegolf_club_id: null }))
      .toEqual({ club: 'Cancha del Fundo', recorrido: null })
  })
})

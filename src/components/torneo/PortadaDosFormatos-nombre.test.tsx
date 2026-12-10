// @vitest-environment jsdom
// Fotos del 7-dic (inbox 612e95df): a 390 px, con la pastilla «Todavía no abre» al lado, el nombre del torneo quedaba en
// «PADRE E HIJO 20…». Ahora usa hasta dos líneas y solo lo que no cabe en la segunda termina en «…».
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PortadaDosFormatos, ESTILO_NOMBRE_DEL_TORNEO } from './PortadaDosFormatos'
import type { EventoDosFormatos, TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'

function torneo(id: string, name: string, formato: string, hoyoInicio: number): TorneoDelEvento {
  return {
    id, slug: id, name, status: 'draft', formato_juego: formato, modo_juego: 'neto', hole_count: 9, hoyo_inicio: hoyoInicio,
    total_rounds: 1, date_start: '2026-12-12', date_end: null, course_name: 'Los Leones', organizer_id: 'org', courses: null,
  } as TorneoDelEvento
}

const evento: EventoDosFormatos = {
  id: 'e', slug: 'lb-open', nombre: 'LB OPEN 2026', organizer_id: 'org',
  primero: torneo('t1', 'LB Ryder 2026', 'match_play', 1),
  segundo: torneo('t2', 'LB PADRE E HIJO 2026', 'scramble', 10),
}

describe('PortadaDosFormatos — nombre del torneo', () => {
  it('va en hasta dos líneas, no en una sola cortada', () => {
    expect(ESTILO_NOMBRE_DEL_TORNEO).toMatchObject({ WebkitLineClamp: 2, overflow: 'hidden' })
    expect(ESTILO_NOMBRE_DEL_TORNEO).not.toHaveProperty('whiteSpace')
    render(<PortadaDosFormatos evento={evento} ahora={new Date('2026-12-09T12:00:00-03:00')} />)
    const nombre = screen.getByTitle('LB PADRE E HIJO 2026')
    expect(nombre.style.whiteSpace).not.toBe('nowrap')
  })
})

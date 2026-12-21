import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { filasDelResumen, ResumenDelTorneo } from './ResumenDelTorneo'
import type { Category, Tournament } from '../types'

const ryder = { id: 't', name: 'Ryder', slug: 'lb-ryder', course_id: 'c', status: 'draft', format: 'match_play', modo_juego: 'neto', date_start: '2026-12-10' } as Tournament
const cat = (id: string, name: string) => ({ id, name } as Category)

describe('filasDelResumen', () => {
  it('Ryder: formato, neto, los dos lados como equipos y la fecha', () => {
    expect(filasDelResumen(ryder, [cat('s', 'Senior'), cat('j', 'Junior')])).toEqual([
      { etiqueta: 'Formato', valor: 'Match Play' },
      { etiqueta: 'Modalidad', valor: 'Neto' },
      { etiqueta: 'Equipos', valor: 'Junior · Senior', lados: [{ nombre: 'Junior', color: 'var(--copa-a)' }, { nombre: 'Senior', color: 'var(--copa-b)' }] },
      { etiqueta: 'Fecha', valor: '10 dic 2026' },
    ])
  })

  it('stroke play con categorías dice «Categorías»; sin fecha lo dice', () => {
    const f = filasDelResumen({ ...ryder, format: 'stroke_play', date_start: undefined } as Tournament, [cat('a', 'Damas')])
    expect(f.find((x) => x.etiqueta === 'Categorías')?.valor).toBe('Damas')
    expect(f.at(-1)).toEqual({ etiqueta: 'Fecha', valor: 'Sin fecha' })
  })

  it('sin categorías no hay fila de equipos', () => {
    expect(filasDelResumen(ryder, []).map((x) => x.etiqueta)).toEqual(['Formato', 'Modalidad', 'Fecha'])
  })
})

describe('ResumenDelTorneo', () => {
  it('cada fila lleva a editar el torneo', () => {
    render(<ResumenDelTorneo tournament={ryder} categories={[]} />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(3)
    for (const l of links) expect(l.getAttribute('href')).toBe('/organizador/lb-ryder/editar')
  })
})

import { describe, it, expect } from 'vitest'
import { arranqueDeLaPagina, rutaRepetirTorneo } from './arranque'
import type { EventoNuevo } from './evento-nuevo'

const base = { evento: null, borradorEnBlancoId: null }
const primero: EventoNuevo = { paso: 'primero', nombre: 'LB Open' }
const segundo: EventoNuevo = {
  paso: 'segundo', nombre: 'LB Open',
  primero: { id: 't1', slug: 'ryder', name: 'Ryder', course_id: 'c1', date_start: '2026-12-10', hole_count: 9, hoyo_inicio: 1, formato_juego: 'match_play' , format: null },
}

describe('arranqueDeLaPagina', () => {
  it('con un borrador en la URL se abre ese, venga lo que venga', () => {
    expect(arranqueDeLaPagina({ ...base, draft: 'd1', repetir: 't1', borradorEnBlancoId: 'b' })).toBeNull()
  })

  it('a secas: desde cero, reusando el borrador en blanco si hay', () => {
    expect(arranqueDeLaPagina(base)).toEqual({ tipo: 'cero', borradorId: null })
    expect(arranqueDeLaPagina({ ...base, borradorEnBlancoId: 'b' })).toEqual({ tipo: 'cero', borradorId: 'b' })
  })

  it('repetir un torneo', () => {
    expect(arranqueDeLaPagina({ ...base, repetir: 't1' })).toEqual({ tipo: 'repetir', torneoId: 't1' })
  })

  it('en un evento: el primero desde cero y el segundo junto al primero', () => {
    expect(arranqueDeLaPagina({ ...base, evento: primero, repetir: 't1' })).toEqual({ tipo: 'cero', borradorId: null })
    expect(arranqueDeLaPagina({ ...base, evento: segundo })).toEqual({ tipo: 'junto', borradorId: null })
  })

  it('la ruta escapa el id', () => {
    expect(rutaRepetirTorneo('a&b')).toBe('/organizador/nuevo?repetir=a%26b')
  })
})

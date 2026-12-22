import { describe, it, expect } from 'vitest'
import { nombreDelInscrito, playerName } from './motivo-para-no-iniciar'

describe('nombreDelInscrito (fuente única del nombre de un inscrito)', () => {
  it('cuenta antes que el nombre tipeado; un nombre vacío no cuenta', () => {
    expect(nombreDelInscrito({ profiles: { name: 'Ana' }, player_name: 'Invitada' })).toBe('Ana')
    expect(nombreDelInscrito({ profiles: { name: '' }, player_name: 'Invitada' })).toBe('Invitada')
    expect(nombreDelInscrito({ profiles: null, player_name: '' })).toBe('Jugador')
  })

  it('el que llama elige qué decir sin nombre; sin inscrito también responde', () => {
    expect(nombreDelInscrito(undefined, 'este jugador')).toBe('este jugador')
    expect(nombreDelInscrito({ profiles: null, player_name: null }, '')).toBe('')
  })

  it('playerName sirve en .map (ignora el índice)', () => {
    expect([{ profiles: null, player_name: null }].map(playerName)).toEqual(['Jugador'])
  })
})

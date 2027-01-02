import { describe, expect, it } from 'vitest'
import { identidadDelClub } from './identidad-del-club'

describe('identidadDelClub', () => {
  it('sin ficha, por el nombre elegido', () => {
    expect(identidadDelClub('Los Leones').titulo).toBe('C.G. Los Leones')
  })

  it('con ficha, aunque el elegido sea solo el recorrido: nombre oficial y su escudo', () => {
    const conFicha = identidadDelClub('Norte', { nombre: 'Club de Golf La Dehesa - Norte', fedegolf_club_id: null })
    expect(conFicha.titulo).toBe('C.G. La Dehesa (Norte)')
    expect(conFicha.escudo).toEqual(identidadDelClub('C.G. La Dehesa').escudo)
  })

  it('una cancha escrita a mano queda como se escribió', () => {
    expect(identidadDelClub('Mi cancha', null).titulo).toBe('Mi cancha')
  })
})

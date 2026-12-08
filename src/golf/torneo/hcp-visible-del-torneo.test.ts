import { describe, it, expect } from 'vitest'
import { aclaracionDeLaEscala, aclaracionDelHcpDelJugador } from './hcp-visible-del-torneo'

describe('aclaración de la escala del HCP', () => {
  it('la escala sola: «9 hoyos» en la de 9, nada en la de 18', () => {
    expect(aclaracionDeLaEscala(9)).toBe('9 hoyos')
    expect(aclaracionDeLaEscala(18)).toBeNull()
  })

  it('el HCP de un jugador se rotula «9 hoyos» solo en WHS: sin WHS no hay HCP de los 9 hoyos', () => {
    expect(aclaracionDelHcpDelJugador(9, 'whs')).toBe('9 hoyos')
    expect(aclaracionDelHcpDelJugador(9, 'raw')).toBeNull()
    expect(aclaracionDelHcpDelJugador(9, null)).toBeNull()
    expect(aclaracionDelHcpDelJugador(18, 'whs')).toBeNull()
  })
})

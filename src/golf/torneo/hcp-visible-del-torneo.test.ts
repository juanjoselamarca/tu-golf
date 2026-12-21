import { describe, it, expect } from 'vitest'
import { aclaracionDeLaEscala, aclaracionDeLosHoyos, aclaracionDelHcpDelJugador, ESCALA_DE_18, type EscalaDelHcpVisible } from './hcp-visible-del-torneo'

const FRONT: EscalaDelHcpVisible = { hoyos: 9, hoyoInicio: 1 }
const BACK: EscalaDelHcpVisible = { hoyos: 9, hoyoInicio: 10 }

describe('aclaración de la escala del HCP', () => {
  it('la escala sola: «Front 9» del 1 al 9, «Back 9» del 10 al 18, nada en la de 18', () => {
    expect(aclaracionDeLaEscala(FRONT)).toBe('Front 9')
    expect(aclaracionDeLaEscala(BACK)).toBe('Back 9')
    expect(aclaracionDeLaEscala(ESCALA_DE_18)).toBeNull()
  })

  it('aclaracionDeLosHoyos: con salida nombra el nueve; sin salida dice «9 hoyos»; en 18, nada', () => {
    expect(aclaracionDeLosHoyos(9, 1)).toBe('Front 9')
    expect(aclaracionDeLosHoyos(9, 10)).toBe('Back 9')
    expect(aclaracionDeLosHoyos(9, null)).toBe('9 hoyos')
    expect(aclaracionDeLosHoyos(18, null)).toBeNull()
    expect(aclaracionDeLosHoyos(18, 10)).toBeNull()
  })

  it('el HCP de un jugador se rotula con su nueve solo en WHS: sin WHS no hay HCP de los 9 hoyos', () => {
    expect(aclaracionDelHcpDelJugador(FRONT, 'whs')).toBe('Front 9')
    expect(aclaracionDelHcpDelJugador(BACK, 'whs')).toBe('Back 9')
    expect(aclaracionDelHcpDelJugador(FRONT, 'raw')).toBeNull()
    expect(aclaracionDelHcpDelJugador(FRONT, null)).toBeNull()
    expect(aclaracionDelHcpDelJugador(ESCALA_DE_18, 'whs')).toBeNull()
  })
})

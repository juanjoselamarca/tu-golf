import { describe, it, expect } from 'vitest'
import { apellidoConCola } from './nombre-corto'

describe('apellidoConCola: el bloque que no se parte al cambiar de línea', () => {
  it.each([
    ['Cristián Ross Sr.', 'Cristián', 'Ross Sr.'],
    ['Jorge Lamarca B.', 'Jorge', 'Lamarca B.'],
    ['Juan José Lamarca', 'Juan José', 'Lamarca'],
    ['J. Lamarca B.', 'J.', 'Lamarca B.'],
    ['Pancho', '', 'Pancho'],
    ['Pancho Sr.', '', 'Pancho Sr.'],
  ])('%s → «%s» + «%s»', (nombre, antes, apellidoYCola) => {
    expect(apellidoConCola(nombre)).toEqual({ antes, apellidoYCola })
  })
})

describe('nombreConApellidoSinPartir', () => {
  it('une apellido y cola con espacio duro; lo de adelante parte igual', async () => {
    const { nombreConApellidoSinPartir } = await import('./nombre-corto')
    expect(nombreConApellidoSinPartir('Jugador 11')).toBe('Jugador\u00a011')
    expect(nombreConApellidoSinPartir('Alfonso Chadwick Sr.')).toBe('Alfonso Chadwick\u00a0Sr.')
    expect(nombreConApellidoSinPartir('Juan José Lamarca')).toBe('Juan José Lamarca')
  })
  it('en una pareja, cada integrante por separado', async () => {
    const { nombreConApellidoSinPartir } = await import('./nombre-corto')
    expect(nombreConApellidoSinPartir('Jugador 11 · Jugador 12')).toBe('Jugador\u00a011 · Jugador\u00a012')
  })
  it('la anotación del motor («(empate)», «(desempate)») no se pega al apellido: va con espacio normal', async () => {
    const { nombreConApellidoSinPartir } = await import('./nombre-corto')
    const { ANOTACION_EMPATE, ANOTACION_DESEMPATE } = await import('@/golf/core/countback')
    expect(nombreConApellidoSinPartir(`Alberto Chadwick Sr. ${ANOTACION_EMPATE}`)).toBe('Alberto Chadwick\u00a0Sr. (empate)')
    expect(nombreConApellidoSinPartir(`Cristián Ross ${ANOTACION_DESEMPATE}`)).toBe('Cristián Ross (desempate)')
    expect(nombreConApellidoSinPartir(`Jugador 11 ${ANOTACION_EMPATE}`)).toBe('Jugador\u00a011 (empate)')
  })
})

describe('sin nombre no se cae', () => {
  it('null, undefined y vacío dan vacío', async () => {
    const { nombreConApellidoSinPartir } = await import('./nombre-corto')
    expect(nombreConApellidoSinPartir(null)).toBe('')
    expect(nombreConApellidoSinPartir(undefined)).toBe('')
    expect(nombreConApellidoSinPartir('')).toBe('')
    expect(apellidoConCola(null)).toEqual({ antes: '', apellidoYCola: '' })
  })
})


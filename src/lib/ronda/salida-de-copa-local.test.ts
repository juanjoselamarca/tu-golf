import { beforeEach, describe, expect, it } from 'vitest'
import { guardarSalidaDeCopa, leerSalidaDeCopa, olvidarSalidaDeCopa } from './salida-de-copa-local'

const SALIDA = { userId: 'u1', slug: 'lb', tarjetas: [{ codigo: 'M3', grupo: 'Match 3' }, { codigo: 'M4', grupo: 'Match 4' }] }

describe('salida de la copa en el teléfono (abrir las dos tarjetas sin señal)', () => {
  beforeEach(() => localStorage.clear())

  it('se guarda bajo cada tarjeta: el link de cualquiera de las dos abre la salida entera', () => {
    guardarSalidaDeCopa(SALIDA)
    expect(leerSalidaDeCopa('M3', 'u1')?.tarjetas.map(t => t.codigo)).toEqual(['M3', 'M4'])
    expect(leerSalidaDeCopa('M4', null)?.tarjetas.map(t => t.codigo)).toEqual(['M3', 'M4'])
  })

  it('de otro usuario, corrupta o borrada: null', () => {
    guardarSalidaDeCopa(SALIDA)
    expect(leerSalidaDeCopa('M3', 'otro')).toBeNull()
    localStorage.setItem('golfers-salida-copa:M4', '{no json')
    expect(leerSalidaDeCopa('M4', 'u1')).toBeNull()
    olvidarSalidaDeCopa('M3')
    expect(leerSalidaDeCopa('M3', 'u1')).toBeNull()
    expect(leerSalidaDeCopa('ZZ', 'u1')).toBeNull()
  })
})

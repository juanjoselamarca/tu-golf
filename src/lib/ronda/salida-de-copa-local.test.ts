import { beforeEach, describe, expect, it } from 'vitest'
import { guardarSalidaDeCopa, leerSalidaDeCopa, olvidarSalidaDeCopa } from './salida-de-copa-local'

const SALIDA = { userId: 'u1', slug: 'lb', tipo: 'copa' as const, tarjetas: [{ codigo: 'M3', grupo: 'Match 3' }, { codigo: 'M4', grupo: 'Match 4' }] }

describe('salida de la copa en el teléfono (abrir las dos tarjetas sin señal)', () => {
  beforeEach(() => localStorage.clear())

  it('se guarda bajo cada tarjeta: el link de cualquiera de las dos abre la salida entera', () => {
    guardarSalidaDeCopa(SALIDA)
    expect(leerSalidaDeCopa('M3', 'u1')?.tarjetas.map(t => t.codigo)).toEqual(['M3', 'M4'])
    expect(leerSalidaDeCopa('M4', null)?.tarjetas.map(t => t.codigo)).toEqual(['M3', 'M4'])
  })

  it('guarda el tipo de la salida; una copia anterior a las parejas (sin tipo) es de la copa', () => {
    guardarSalidaDeCopa({ ...SALIDA, tipo: 'parejas' })
    expect(leerSalidaDeCopa('M3', 'u1')?.tipo).toBe('parejas')
    localStorage.setItem('golfers-salida-copa:M3', JSON.stringify({ v: 1, userId: 'u1', slug: 'lb', tarjetas: SALIDA.tarjetas }))
    expect(leerSalidaDeCopa('M3', 'u1')?.tipo).toBe('copa')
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

  it('al guardar sin una tarjeta (se la pasaron a otro teléfono), su clave se borra: su link sin señal no abre la salida vieja', () => {
    guardarSalidaDeCopa(SALIDA)
    guardarSalidaDeCopa({ ...SALIDA, tarjetas: [SALIDA.tarjetas[0]] })
    expect(leerSalidaDeCopa('M4', null)).toBeNull()
    expect(leerSalidaDeCopa('M3', 'u1')?.tarjetas.map(t => t.codigo)).toEqual(['M3'])
  })

  it('al guardar no borra la clave de una tarjeta que guarda OTRA salida', () => {
    guardarSalidaDeCopa({ ...SALIDA, tarjetas: [{ codigo: 'M5', grupo: 'Match 5' }] })
    // Copia vieja de M3 que todavía nombraba a M5, pero M5 ya guarda su propia salida (sin M3).
    localStorage.setItem('golfers-salida-copa:M3', JSON.stringify({ ...SALIDA, v: 1, tarjetas: [{ codigo: 'M3' }, { codigo: 'M5' }] }))
    guardarSalidaDeCopa({ ...SALIDA, tarjetas: [{ codigo: 'M3', grupo: 'Match 3' }] })
    expect(leerSalidaDeCopa('M5', 'u1')?.tarjetas.map(t => t.codigo)).toEqual(['M5'])
  })

  it('al olvidar una tarjeta, las hermanas se reescriben sin ella', () => {
    guardarSalidaDeCopa(SALIDA)
    olvidarSalidaDeCopa('M3')
    expect(leerSalidaDeCopa('M3', null)).toBeNull()
    expect(leerSalidaDeCopa('M4', 'u1')?.tarjetas.map(t => t.codigo)).toEqual(['M4'])
  })
})

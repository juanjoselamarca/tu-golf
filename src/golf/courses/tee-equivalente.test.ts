import { describe, it, expect } from 'vitest'
import { remapearTeesDeInscritos, teeEquivalente } from './tee-equivalente'

const nuevos = [
  { id: 'n-azul', nombre: 'Azul', genero: 'M' },
  { id: 'n-rojo-m', nombre: 'Rojo', genero: 'M' },
  { id: 'n-rojo-f', nombre: 'Rojo', genero: 'F' },
  { id: 'n-blanco', nombre: 'Blanco', genero: null },
]

describe('teeEquivalente — mismo nombre y mismo género en la cancha nueva', () => {
  it('nombre sin distinguir mayúsculas ni espacios', () => {
    expect(teeEquivalente({ id: 'v', nombre: ' azul ', genero: 'M' }, nuevos)?.id).toBe('n-azul')
  })
  it('rojo DAMAS va al rojo DAMAS, no al de varones', () => {
    expect(teeEquivalente({ id: 'v', nombre: 'Rojo', genero: 'F' }, nuevos)?.id).toBe('n-rojo-f')
    expect(teeEquivalente({ id: 'v', nombre: 'Rojo', genero: 'Varones' }, nuevos)?.id).toBe('n-rojo-m')
  })
  it('con género y sin ese género en la nueva: sin equivalente (no se cambia el rating a ciegas)', () => {
    expect(teeEquivalente({ id: 'v', nombre: 'Azul', genero: 'F' }, nuevos)).toBeNull()
  })
  it('sin género: solo si el nombre es inequívoco', () => {
    expect(teeEquivalente({ id: 'v', nombre: 'Blanco', genero: null }, nuevos)?.id).toBe('n-blanco')
    expect(teeEquivalente({ id: 'v', nombre: 'Rojo', genero: null }, nuevos)).toBeNull()
  })
  it('nombre que no existe en la nueva: null', () => {
    expect(teeEquivalente({ id: 'v', nombre: 'Negras', genero: 'M' }, nuevos)).toBeNull()
  })
})

describe('remapearTeesDeInscritos', () => {
  const viejos = new Map([
    ['v-azul', { id: 'v-azul', nombre: 'Azul', genero: 'M' }],
    ['v-rojo-f', { id: 'v-rojo-f', nombre: 'Rojo', genero: 'F' }],
    ['v-negras', { id: 'v-negras', nombre: 'Negras', genero: 'M' }],
  ])
  it('remapea, deja sin tee lo que no tiene equivalente y lo cuenta', () => {
    const r = remapearTeesDeInscritos([
      { id: 'p1', tee_id: 'v-azul' },
      { id: 'p2', tee_id: 'v-rojo-f' },
      { id: 'p3', tee_id: 'v-negras' },
      { id: 'p4', tee_id: null },
      { id: 'p5', tee_id: 'n-blanco' },
      { id: 'p6', tee_id: 'borrado' },
    ], viejos, nuevos)
    expect(r.cambios).toEqual([
      { playerId: 'p1', teeId: 'n-azul' },
      { playerId: 'p2', teeId: 'n-rojo-f' },
      { playerId: 'p3', teeId: null },
      { playerId: 'p6', teeId: null },
    ])
    expect(r.sinEquivalente).toBe(2)
  })
  it('nadie con tee elegido: nada que hacer', () => {
    expect(remapearTeesDeInscritos([{ id: 'p', tee_id: null }], viejos, nuevos)).toEqual({ cambios: [], sinEquivalente: 0 })
  })
})

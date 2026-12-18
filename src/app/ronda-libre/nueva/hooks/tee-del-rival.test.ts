import { describe, expect, it } from 'vitest'
import { problemaPorTeesQueFaltan, teeDelRival } from './useFormularioDeRonda'

describe('teeDelRival: el rojo es solo de damas, un varón con cuenta no lo hereda', () => {
  it('varón con cuenta sin tee propio y la ronda en rojo: null (su tarjeta dice «Elige tee»)', () => {
    expect(teeDelRival({ tees: null, genero: 'M' }, 'rojo')).toBeNull()
    expect(teeDelRival({ tees: null, genero: 'M' }, 'Rojo Damas')).toBeNull()
  })
  it('con su tee elegido, juega el suyo; con otro tee de la ronda, lo hereda', () => {
    expect(teeDelRival({ tees: 'azul', genero: 'M' }, 'rojo')).toBe('azul')
    expect(teeDelRival({ tees: null, genero: 'M' }, 'blanco')).toBe('blanco')
  })
  it('dama, o invitado sin género conocido: hereda el rojo como siempre', () => {
    expect(teeDelRival({ tees: null, genero: 'F' }, 'rojo')).toBe('rojo')
    expect(teeDelRival({ tees: null, genero: null }, 'rojo')).toBe('rojo')
    expect(teeDelRival({ tees: null }, 'rojo')).toBe('rojo')
  })
  it('el formulario no deja crear mientras falte el tee, y nombra a quién', () => {
    expect(problemaPorTeesQueFaltan([])).toBeNull()
    expect(problemaPorTeesQueFaltan([{ nombre: ' Nico ' }])?.detalle).toBe('Elige el tee de Nico: el rojo es solo de damas.')
  })
})

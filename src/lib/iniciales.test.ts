import { describe, it, expect } from 'vitest'
import { inicialesDelNombre } from './iniciales'

describe('inicialesDelNombre', () => {
  it('primer nombre y última palabra', () => {
    expect(inicialesDelNombre('Tomás Sim Lamarca')).toBe('TL')
    expect(inicialesDelNombre('Benja Ross')).toBe('BR')
  })
  it('4 o más palabras (dos nombres y dos apellidos): nombre + apellido paterno', () => {
    expect(inicialesDelNombre('Juan Pablo Pérez González')).toBe('JP')
  })
  it('una palabra: sus dos primeras letras; espacios de más no cuentan', () => {
    expect(inicialesDelNombre('  Max ')).toBe('MA')
    expect(inicialesDelNombre('ana   maría   pérez')).toBe('AP')
  })
  it('vacío: «?»', () => {
    expect(inicialesDelNombre('')).toBe('?')
    expect(inicialesDelNombre('   ')).toBe('?')
  })
})

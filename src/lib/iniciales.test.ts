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
  it('las partículas de apellido no cuentan como palabra', () => {
    expect(inicialesDelNombre('Pedro de la Maza')).toBe('PM')
    expect(inicialesDelNombre('Juan Pablo de la Fuente Soto')).toBe('JF')
    expect(inicialesDelNombre('María de los Ángeles Pérez Soto')).toBe('MP')
    expect(inicialesDelNombre('Pedro del Río')).toBe('PR')
    expect(inicialesDelNombre('Ana Y Soto')).toBe('AS')
  })
  it('si sacar las partículas deja menos de dos palabras, usa el nombre completo', () => {
    expect(inicialesDelNombre('De la')).toBe('DL')
    expect(inicialesDelNombre('Pedro de')).toBe('PD')
  })
  it('vacío: «?»', () => {
    expect(inicialesDelNombre('')).toBe('?')
    expect(inicialesDelNombre('   ')).toBe('?')
  })
})

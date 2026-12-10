import { describe, it, expect } from 'vitest'
import { inicialesDelNombre, nombreConInicial, nombresConInicialDelPar } from './iniciales'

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
  it('las partículas de la fuente única (van der, San): el paterno es el apellido, no su partícula', () => {
    // Antes «van» y «San» contaban como palabra y con 4 salía la partícula como paterno (JV, JS).
    expect(inicialesDelNombre('Juan Pablo van Dijk')).toBe('JD')
    expect(inicialesDelNombre('Juan Pablo San Martín')).toBe('JM')
    expect(inicialesDelNombre('Tomás van der Berg')).toBe('TB')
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

describe('nombreConInicial', () => {
  it('inicial del nombre de pila + apellido paterno, a la chilena', () => {
    expect(nombreConInicial('Juan José Lamarca')).toBe('J. Lamarca')
    expect(nombreConInicial('Juan Pablo Pérez González')).toBe('J. Pérez')
    expect(nombreConInicial('Tomás Lamarca')).toBe('T. Lamarca')
    expect(nombreConInicial('Pedro de la Maza')).toBe('P. de la Maza')
  })
  it('el sufijo se conserva: en un Padre e Hijo es lo que los distingue', () => {
    expect(nombreConInicial('Alberto Chadwick Sr.')).toBe('A. Chadwick Sr.')
    expect(nombreConInicial('Alberto Chadwick Jr')).toBe('A. Chadwick Jr')
  })
  it('una palabra o vacío quedan igual', () => {
    expect(nombreConInicial('Tomás')).toBe('Tomás')
    expect(nombreConInicial('')).toBe('')
  })
  it('si los dos del match quedan iguales, van enteros', () => {
    expect(nombresConInicialDelPar('Juan Lamarca', 'José Lamarca')).toEqual({ a: 'Juan Lamarca', b: 'José Lamarca' })
    expect(nombresConInicialDelPar('Tomás Lamarca', 'Juan José Lamarca')).toEqual({ a: 'T. Lamarca', b: 'J. Lamarca' })
  })
})

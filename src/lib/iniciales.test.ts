import { describe, it, expect } from 'vitest'
import { esColaDelApellido, esColaDelNombre, esNumeroSuelto, inicialesDelNombre, nombreConInicial, nombresConInicialDelPar, nombresCortosDelGrupo, nombresSinSegundoApellido, partesDelNombre } from './iniciales'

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

// Movido de nombre-corto.test.ts: la forma corta de la fila de la copa es nombreConInicial.
describe('nombreConInicial: inicial + apellido, sin perder Sr./Jr. ni la inicial del segundo apellido', () => {
  it.each([
    ['Juan José Lamarca', 'J. Lamarca'],
    ['Alberto Chadwick Sr.', 'A. Chadwick Sr.'],
    ['Cristián Ross Sr.', 'C. Ross Sr.'],
    ['Rodrigo Ochagavia Sr.', 'R. Ochagavia Sr.'],
    ['Jorge Lamarca B.', 'J. Lamarca B.'],
    ['Matías Vergara', 'M. Vergara'],
    ['  Toño   Ureta ', 'T. Ureta'],
    ['Álvaro Pérez Jr', 'Á. Pérez Jr'],
    // El apellido PATERNO (el mismo del titular), con su partícula: nunca el materno.
    ['Juan Pablo Pérez González', 'J. Pérez'],
    ['Pedro de la Maza', 'P. de la Maza'],
  ])('%s → %s', (completo, corto) => {
    expect(nombreConInicial(completo)).toBe(corto)
  })
  it('un nombre de una palabra (o solo con sufijo) queda igual', () => {
    expect(nombreConInicial('Pancho')).toBe('Pancho')
    expect(nombreConInicial('Pancho Sr.')).toBe('Pancho Sr.')
  })
})

describe('inicialesDelNombre sin la cola', () => {
  it('«Jorge Lamarca B.» → JL (no JB); Sr./Jr. tampoco cuentan', () => {
    expect(inicialesDelNombre('Jorge Lamarca B.')).toBe('JL')
    expect(inicialesDelNombre('Alberto Chadwick Sr.')).toBe('AC')
    expect(inicialesDelNombre('Pancho Sr.')).toBe('PA')
  })
})

describe('un número al final no es apellido (datos de ejemplo «Jugador N»)', () => {
  it('«Jugador 1» queda entero en la fila y en el titular del match', async () => {
    const { apellidosDelMatch } = await import('@/app/torneo/[slug]/en-vivo/formats/copa-texto')
    const { apellidoConCola } = await import('./nombre-corto')
    expect(nombreConInicial('Jugador 1')).toBe('Jugador 1')
    expect(apellidosDelMatch('Jugador 1', 'Jugador 6')).toEqual({ a: 'Jugador 1', b: 'Jugador 6' })
    expect(apellidoConCola('Jugador 12')).toEqual({ antes: '', apellidoYCola: 'Jugador 12' })
  })
  it('las iniciales del avatar siguen contando el número (no colapsan a los invitados)', () => {
    expect(inicialesDelNombre('Invitado 1')).toBe('I1')
    expect(inicialesDelNombre('Invitado 2')).toBe('I2')
    expect(inicialesDelNombre('Invitado 3')).toBe('I3')
    expect(inicialesDelNombre('Juan Pérez 2')).toBe('J2')
    expect(inicialesDelNombre('Jorge Lamarca B.')).toBe('JL')
    expect(inicialesDelNombre('Alfonso Chadwick Sr.')).toBe('AC')
  })
  it('«Invitado 1» en la fila del match queda entero (antes «I. 1»)', () => {
    expect(nombreConInicial('Invitado 1')).toBe('Invitado 1')
    expect(nombresConInicialDelPar('Invitado 1', 'Juan Pérez')).toEqual({ a: 'Invitado 1', b: 'J. Pérez' })
  })
  it('los nombres reales no cambian', () => {
    expect(nombreConInicial('Juan José Lamarca')).toBe('J. Lamarca')
    expect(nombreConInicial('Alfonso Chadwick Sr.')).toBe('A. Chadwick Sr.')
    expect(nombreConInicial('Jorge Lamarca B.')).toBe('J. Lamarca B.')
    expect(partesDelNombre('Pedro de la Maza').apellido).toBe('de la Maza')
  })
})

describe('esNumeroSuelto (fuente única del número que no es apellido)', () => {
  it('solo dígitos', () => {
    expect(esNumeroSuelto('1')).toBe(true)
    expect(esNumeroSuelto('12')).toBe(true)
    expect(esNumeroSuelto('II')).toBe(false)
    expect(esNumeroSuelto('B.')).toBe(false)
    expect(esNumeroSuelto('1a')).toBe(false)
    expect(esNumeroSuelto('')).toBe(false)
  })
  it('es cola del apellido, no de las iniciales', () => {
    expect(esColaDelApellido('2')).toBe(true)
    expect(esColaDelNombre('2')).toBe(false)
    expect(esColaDelApellido('Sr.')).toBe(true)
    expect(esColaDelNombre('Sr.')).toBe(true)
  })
})


describe('un apellido unido al medio de tres palabras es el paterno, no el materno', () => {
  it.each([
    ['Maximiliano Fernández-Concha Errázuriz', 'Fernández-Concha', 'MF'],
    ['Ana Pérez Soto-Mayor', 'Soto-Mayor', 'AS'],
    ['Juan Pablo Pérez Mac-Iver', 'Pérez', 'JP'],
    ['Tomás Sim Lamarca', 'Lamarca', 'TL'],
    ['Juan Pérez-Cotapos 2', 'Pérez-Cotapos', 'J2'],
  ])('%s → %s', (nombre, apellido, iniciales) => {
    expect(partesDelNombre(nombre).apellido).toBe(apellido)
    expect(inicialesDelNombre(nombre)).toBe(iniciales)
  })
})

describe('nombresCortosDelGrupo', () => {
  it.each([
    [['Maximiliano Undurraga', 'Juan José Lamarca', 'Nico', 'Carla Soto'], ['M. Undurraga', 'J. Lamarca', 'Nico', 'C. Soto']],
    [['Pedro Lamarca', 'Pablo Lamarca', 'Ana Soto', 'Tú'], ['Pedro L.', 'Pablo L.', 'A. Soto', 'Tú']],
    [['Pedro Lamarca', 'Pedro Lamarca', 'Ana Soto', 'Eva Ríos'], ['Pedro Lamarca', 'Pedro Lamarca', 'A. Soto', 'E. Ríos']],
  ])('%j → %j', (nombres, cortos) => {
    expect(nombresCortosDelGrupo(nombres)).toEqual(cortos)
  })
})

describe('nombresSinSegundoApellido', () => {
  it.each([
    [['M. Fernández-Larraín', 'T. Muestra', 'Tú'], ['M. Fernández', 'T. Muestra', 'Tú']],
    [['M. Fernández-Larraín', 'M. Fernández-Soto'], ['M. Fernández-Larraín', 'M. Fernández-Soto']],
    [['Jean-Paul', 'Jean-Paul S.'], ['Jean-Paul', 'Jean-Paul S.']],
  ])('%j → %j', (nombres, sin) => {
    expect(nombresSinSegundoApellido(nombres)).toEqual(sin)
  })
})

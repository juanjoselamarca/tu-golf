import { describe, expect, it } from 'vitest'
import { apellidoComun, lineaDeNombresDeLaPareja, lineaDeNombresConCorteEnElSeparador, nombreDeLaPareja, nombresSinApellidoComun } from './nombres-de-la-pareja'

describe('nombres de la pareja bajo su apellido', () => {
  it('padre e hijo con el mismo apellido: los nombres de pila (también con dos apellidos y acentos)', () => {
    expect(lineaDeNombresDeLaPareja(['Juan José Lamarca', 'Tomás Lamarca'])).toBe('Juan José · Tomás')
    expect(nombresSinApellidoComun(['Juan José Lamarca Ruiz', 'Tomás LAMARCA Pérez'])).toEqual(['Juan José', 'Tomás'])
    expect(nombresSinApellidoComun(['Max Undurraga', 'Pedro Úndurraga'])).toEqual(['Max', 'Pedro'])
  })
  it('sin apellido común, o con un nombre de una palabra: los nombres completos', () => {
    expect(nombresSinApellidoComun(['Juan Pérez', 'Pedro Soto'])).toEqual(['Juan Pérez', 'Pedro Soto'])
    expect(nombresSinApellidoComun(['Juan', 'Pedro Juan'])).toEqual(['Juan', 'Pedro Juan'])
    expect(nombresSinApellidoComun(['Juan José', 'José Pérez'])).toEqual(['Juan José', 'José Pérez'])
  })
  it('un solo integrante: su nombre tal cual', () => {
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca'])).toBe('Juan Lamarca')
    expect(lineaDeNombresDeLaPareja([])).toBe('')
  })
})

describe('nombreDeLaPareja (armar parejas tocando de a dos)', () => {
  it('padre e hijo: el apellido común, con su tilde', () => {
    expect(nombreDeLaPareja(['Juan José Lamarca', 'Tomás Lamarca Pérez'], [])).toBe('Lamarca')
    expect(apellidoComun(['José Núñez', 'Pedro Nuñez'])).toBe('Núñez')
  })
  it('apellidos distintos: «A / B» con el último apellido de cada uno', () => {
    expect(nombreDeLaPareja(['Juan Lamarca', 'Max Undurraga'], ['Pareja 1'])).toBe('Lamarca / Undurraga')
  })
  it('sin apellido o nombre ya usado: «Pareja N», sin prefijos «P1»', () => {
    expect(nombreDeLaPareja(['Toño', 'Max Undurraga'], ['Lamarca', 'Pareja 2'])).toBe('Pareja 3')
    expect(nombreDeLaPareja(['Juan Lamarca', 'Tomás Lamarca'], ['lamarca'])).toBe('Pareja 2')
  })
  it('un segundo nombre compartido no es apellido: «Juan Pablo Lamarca» + «Pedro Pablo Soto» no es «Pablo»', () => {
    expect(apellidoComun(['Juan Pablo Lamarca', 'Pedro Pablo Soto'])).toBeNull()
    expect(nombreDeLaPareja(['Juan Pablo Lamarca', 'Pedro Pablo Soto'], [])).toBe('Pareja 1')
  })
  it('con dos apellidos y sin uno común no adivina el materno: no «Ruiz / Vial», sino «Pareja N»', () => {
    expect(nombreDeLaPareja(['Juan Lamarca Ruiz', 'Max Undurraga Vial'], ['Pareja 1'])).toBe('Pareja 2')
  })
  it('el común tiene que estar al final (último o penúltimo) en ambos', () => {
    expect(apellidoComun(['Juan Lamarca Pérez Soto', 'Tomás Lamarca'])).toBeNull()
    expect(apellidoComun(['Juan José Lamarca Ruiz', 'Tomás Lamarca'])).toBe('Lamarca')
  })
  it('mismo último y penúltimo compartido sin dos nombres delante: puede ser segundo nombre, no se adivina', () => {
    expect(apellidoComun(['Juan Pablo Soto', 'Pedro Pablo Soto'])).toBeNull()
    expect(apellidoComun(['Juan Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBeNull()
    expect(nombreDeLaPareja(['Juan Lamarca Ruiz', 'Tomás Lamarca Ruiz'], [])).toBe('Pareja 1')

    // Para MOSTRAR en una línea sí se omite lo que comparten al final: quedan los nombres de pila.
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBe('Juan · Tomás')
    expect(lineaDeNombresDeLaPareja(['Juan Pablo Soto', 'Pedro Pablo Soto'])).toBe('Juan · Pedro')
    expect(lineaDeNombresDeLaPareja(['Juan Ruiz', 'Juan Ruiz'])).toBe('Juan · Juan')
    expect(lineaDeNombresDeLaPareja(['Juan Pérez', 'Tomás Ruiz'])).toBe('Juan Pérez · Tomás Ruiz')
  })
  it('con dos nombres delante en alguno, el penúltimo sí es el paterno (el de más a la izquierda)', () => {
    expect(apellidoComun(['Juan José Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBe('Lamarca')
    expect(nombreDeLaPareja(['Juan José Lamarca Ruiz', 'Tomás Lamarca Ruiz'], [])).toBe('Lamarca')
  })
  it('si acortar deja iguales a dos que no lo eran (padre e hijo), se quita solo el apellido común', () => {
    expect(lineaDeNombresDeLaPareja(['Juan José Lamarca Ruiz', 'Juan José Lamarca Pérez'])).toBe('Juan José Ruiz · Juan José Pérez')
    expect(lineaDeNombresDeLaPareja(['Juan Pérez', 'Juan Pérez Jr'])).toBe('Juan · Juan Jr')
    expect(lineaDeNombresDeLaPareja(['Juan Ruiz', 'Juan Ruiz'])).toBe('Juan · Juan')
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBe('Juan · Tomás')
  })
  it('para la cabecera: el único corte posible es después de « ·» (dentro de cada nombre, espacios sin corte)', () => {
    const l = lineaDeNombresConCorteEnElSeparador(['Juan José Lamarca Ruiz', 'Juan José Lamarca Pérez'])
    expect(l).toBe('Juan\u00A0José\u00A0Ruiz\u00A0· Juan\u00A0José\u00A0Pérez')
    expect(l.split(' ')).toEqual(['Juan\u00A0José\u00A0Ruiz\u00A0·', 'Juan\u00A0José\u00A0Pérez'])
    expect(lineaDeNombresConCorteEnElSeparador(['Juan Lamarca', 'Tomás Lamarca'])).toBe('Juan\u00A0· Tomás')
  })
})

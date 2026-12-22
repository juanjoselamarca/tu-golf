import { describe, expect, it } from 'vitest'
import { apellidoComun, LARGO_MAXIMO_DE_NOMBRE_SIN_CORTE, lineaDeNombresDeLaPareja, nombreDeLaPareja, nombresConTexto, nombresSinApellidoComun } from './nombres-de-la-pareja'

/** La línea con espacios normales, para leer los casos de nombres (el corte se prueba aparte). */
const linea = (nombres: readonly string[]) => lineaDeNombresDeLaPareja(nombres).replaceAll('\u00A0', ' ')

describe('nombres de la pareja bajo su apellido', () => {
  it('padre e hijo con el mismo apellido: los nombres de pila (también con dos apellidos y acentos)', () => {
    expect(linea(['Juan José Lamarca', 'Tomás Lamarca'])).toBe('Juan José · Tomás')
    expect(nombresSinApellidoComun(['Juan José Lamarca Ruiz', 'Tomás LAMARCA Pérez'])).toEqual(['Juan José', 'Tomás'])
    expect(nombresSinApellidoComun(['Max Undurraga', 'Pedro Úndurraga'])).toEqual(['Max', 'Pedro'])
  })
  it('sin apellido común, o con un nombre de una palabra: los nombres completos', () => {
    expect(nombresSinApellidoComun(['Juan Pérez', 'Pedro Soto'])).toEqual(['Juan Pérez', 'Pedro Soto'])
    expect(nombresSinApellidoComun(['Juan', 'Pedro Juan'])).toEqual(['Juan', 'Pedro Juan'])
    expect(nombresSinApellidoComun(['Juan José', 'José Pérez'])).toEqual(['Juan José', 'José Pérez'])
  })
  it('un solo integrante: su nombre tal cual', () => {
    expect(linea(['Juan Lamarca'])).toBe('Juan Lamarca')
    expect(linea([])).toBe('')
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
  it('un número o una cola («Jr.») no es apellido: «Jugador 1» + «Jugador 2» es «Pareja N», no «1 / 2»', () => {
    expect(nombreDeLaPareja(['Jugador 1', 'Jugador 2'], [])).toBe('Pareja 1')
    expect(nombreDeLaPareja(['Jugador 3', 'Jugador 4'], ['Pareja 1'])).toBe('Pareja 2')
    expect(nombreDeLaPareja(['Juan Jr.', 'Tomás Soto'], [])).toBe('Pareja 1')
    expect(nombreDeLaPareja(['Juan Lamarca', 'Tomás Soto'], [])).toBe('Lamarca / Soto')
  })

  it('una cola compartida no es apellido común: «Juan Pérez Jr.» + «Tomás Soto Jr.» no es «Jr.»', () => {
    expect(apellidoComun(['Juan Pérez Jr.', 'Tomás Soto Jr.'])).toBeNull()
    expect(nombreDeLaPareja(['Juan Pérez Jr.', 'Tomás Soto Jr.'], [])).toBe('Pareja 1')
    expect(nombreDeLaPareja(['Juan Pérez II', 'Tomás Soto II'], [])).toBe('Pareja 1')
    expect(nombreDeLaPareja(['Juan Pérez Jr', 'Tomás Soto Jr'], [])).toBe('Pareja 1')
    // El apellido de verdad sigue valiendo aunque uno lleve cola.
    expect(nombreDeLaPareja(['Juan Soto Jr.', 'Tomás Soto'], [])).toBe('Soto')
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
    expect(linea(['Juan Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBe('Juan · Tomás')
    expect(linea(['Juan Pablo Soto', 'Pedro Pablo Soto'])).toBe('Juan · Pedro')
    expect(linea(['Juan Ruiz', 'Juan Ruiz'])).toBe('Juan · Juan')
    expect(linea(['Juan Pérez', 'Tomás Ruiz'])).toBe('Juan Pérez · Tomás Ruiz')
  })
  it('con dos nombres delante en alguno, el penúltimo sí es el paterno (el de más a la izquierda)', () => {
    expect(apellidoComun(['Juan José Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBe('Lamarca')
    expect(nombreDeLaPareja(['Juan José Lamarca Ruiz', 'Tomás Lamarca Ruiz'], [])).toBe('Lamarca')
  })
  it('si acortar deja iguales a dos que no lo eran (padre e hijo), se quita solo el apellido común', () => {
    expect(linea(['Juan José Lamarca Ruiz', 'Juan José Lamarca Pérez'])).toBe('Juan José Ruiz · Juan José Pérez')
    expect(linea(['Juan Pérez', 'Juan Pérez Jr'])).toBe('Juan · Juan Jr')
    expect(linea(['Juan Ruiz', 'Juan Ruiz'])).toBe('Juan · Juan')
    expect(linea(['Juan Lamarca Ruiz', 'Tomás Lamarca Ruiz'])).toBe('Juan · Tomás')
  })
  it('para la cabecera: el corte va después de « ·» y dentro de un nombre que cabe los espacios no cortan', () => {
    const l = lineaDeNombresDeLaPareja(['Juan José Lamarca Ruiz', 'Juan José Lamarca Pérez'])
    expect(l).toBe('Juan\u00A0José\u00A0Ruiz\u00A0· Juan\u00A0José\u00A0Pérez')
    expect(l.split(' ')).toEqual(['Juan\u00A0José\u00A0Ruiz\u00A0·', 'Juan\u00A0José\u00A0Pérez'])
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca', 'Tomás Lamarca'])).toBe('Juan\u00A0· Tomás')
  })
  it('un nombre más largo que el umbral conserva sus espacios: corta entre palabras, nunca a mitad de una', () => {
    // Sin apellido común: van completos, y «Juan José Lamarca Echeverría» (28) no cabe seguro en una línea angosta.
    const l = lineaDeNombresDeLaPareja(['Juan José Lamarca Echeverría', 'Max Undurraga Vial'])
    expect(l).toBe('Juan José Lamarca Echeverría\u00A0· Max\u00A0Undurraga\u00A0Vial')
    expect('Juan José Lamarca Echeverría'.length).toBeGreaterThan(LARGO_MAXIMO_DE_NOMBRE_SIN_CORTE)
    expect('Max Undurraga Vial'.length).toBeLessThanOrEqual(LARGO_MAXIMO_DE_NOMBRE_SIN_CORTE)
  })
  it('casos borde de la línea: vacía, uno solo, tres y cuatro integrantes, un nombre largo sin espacios', () => {
    expect(lineaDeNombresDeLaPareja([])).toBe('')
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca'])).toBe('Juan\u00A0Lamarca')
    expect(lineaDeNombresDeLaPareja(['Juan Lamarca', 'Tomás Lamarca', 'Pedro Lamarca'])).toBe('Juan\u00A0· Tomás\u00A0· Pedro')
    expect(lineaDeNombresDeLaPareja(['Ana Soto', 'Luis Pérez', 'Eva Ruiz', 'Max Vial']))
      .toBe('Ana\u00A0Soto\u00A0· Luis\u00A0Pérez\u00A0· Eva\u00A0Ruiz\u00A0· Max\u00A0Vial')
    expect(lineaDeNombresDeLaPareja(['Maximilianoalejandrosoto', 'Tomás Ruiz'])).toBe('Maximilianoalejandrosoto\u00A0· Tomás\u00A0Ruiz')
  })
})

describe('partículas de apellido («de la», «del»): nunca son el apellido y se van con él', () => {
  it('padre e hijo «de la Maza»: se quita el apellido con sus partículas', () => {
    expect(linea(['Juan José de la Maza Ruiz', 'Juan José de la Maza Pérez'])).toBe('Juan José Ruiz · Juan José Pérez')
    expect(apellidoComun(['Juan José de la Maza Ruiz', 'Juan José de la Maza Pérez'])).toBe('de la Maza')
  })
  it('«de la Fuente»: la línea son los nombres de pila y el equipo se llama «de la Fuente», no «la»', () => {
    expect(linea(['Juan de la Fuente', 'Tomás de la Fuente'])).toBe('Juan · Tomás')
    expect(apellidoComun(['Juan de la Fuente', 'Tomás de la Fuente'])).toBe('de la Fuente')
    expect(nombreDeLaPareja(['Juan de la Fuente', 'Tomás de la Fuente'], [])).toBe('de la Fuente')
  })
  it('«del Río» con distinto número de nombres: el equipo se llama «del Río», no «del»', () => {
    expect(apellidoComun(['Juan Pablo del Río', 'Tomás del Río'])).toBe('del Río')
    expect(nombreDeLaPareja(['Juan Pablo del Río', 'Tomás del Río'], [])).toBe('del Río')
    expect(linea(['Juan Pablo del Río', 'Tomás del Río'])).toBe('Juan Pablo · Tomás')
  })
  it('una partícula nunca queda sola al final al omitir lo que comparten', () => {
    expect(linea(['Juan Pablo del Río Soto', 'Tomás del Río Soto'])).toBe('Juan Pablo · Tomás')
    expect(apellidoComun(['Juan del', 'Tomás del'])).toBeNull()
  })
})

describe('«van der», «San» y la «y» entre apellidos', () => {
  it('«van der Berg»: el equipo se llama con todas sus partículas, no «van der»', () => {
    expect(apellidoComun(['Juan van der Berg', 'Tomás van der Berg'])).toBe('van der Berg')
    expect(nombreDeLaPareja(['Juan van der Berg', 'Tomás van der Berg'], [])).toBe('van der Berg')
    expect(linea(['Juan van der Berg', 'Tomás van der Berg'])).toBe('Juan · Tomás')
  })
  it('«San Martín»: el equipo es «San Martín», no «San»', () => {
    expect(apellidoComun(['Juan Pablo San Martín', 'Tomás San Martín'])).toBe('San Martín')
    expect(nombreDeLaPareja(['Juan Pablo San Martín', 'Tomás San Martín'], [])).toBe('San Martín')
  })
  it('tras una «y» no se adivina: «Ortega y Gasset» y «Ana Y Soto» caen a «Pareja N»', () => {
    expect(apellidoComun(['José Ortega y Gasset', 'José Ortega y Gasset'])).toBeNull()
    expect(nombreDeLaPareja(['José Ortega y Gasset', 'Luis Ortega y Gasset'], [])).toBe('Pareja 1')
    expect(apellidoComun(['Ana Y Soto', 'Pedro Soto'])).toBeNull()
    expect(nombreDeLaPareja(['Ana Y Soto', 'Pedro Soto'], [])).toBe('Pareja 1')
    expect(linea(['Ana Y Soto', 'Pedro Soto'])).toBe('Ana · Pedro')
  })
  it('si quitar el apellido con sus partículas los deja iguales, van los nombres completos', () => {
    expect(linea(['Juan de la Fuente', 'Juan Fuente'])).toBe('Juan de la Fuente · Juan Fuente')
  })
})

describe('nombre de pila + partícula + apellido: la partícula no se confunde con un segundo nombre', () => {
  it.each([
    ['Juan San Martín', 'Tomás San Martín', 'San Martín'],
    ['Juan del Río', 'Tomás del Río', 'del Río'],
    ['Juan van Dijk', 'Tomás van Dijk', 'van Dijk'],
    ['Juan da Silva', 'Tomás da Silva', 'da Silva'],
  ])('«%s» / «%s» → «%s»', (a, b, apellido) => {
    expect(apellidoComun([a, b])).toBe(apellido)
    expect(nombreDeLaPareja([a, b], [])).toBe(apellido)
    expect(linea([a, b])).toBe('Juan · Tomás')
  })
  it('un segundo nombre compartido sigue sin adivinarse («Juan Pablo Soto» / «Pedro Pablo Soto»)', () => {
    expect(apellidoComun(['Juan Pablo Soto', 'Pedro Pablo Soto'])).toBeNull()
  })
  it.each([
    [['Juan Martín San Martín', 'Tomás San Martín'], 'Juan Martín · Tomás'],
    [['Tomás San Martín', 'Juan Martín San Martín'], 'Tomás · Juan Martín'],
  ])('el apellido es la última aparición, no un segundo nombre igual: %j → «San Martín»', (nombres, lineaEsperada) => {
    expect(apellidoComun(nombres)).toBe('San Martín')
    expect(nombreDeLaPareja(nombres as [string, string], [])).toBe('San Martín')
    expect(linea(nombres)).toBe(lineaEsperada)
  })
  it.each([
    [['Juan González González', 'Tomás González'], 'González', 'Juan · Tomás'],
    [['Tomás González', 'Juan González González'], 'González', 'Tomás · Juan'],
    [['Juan José Muñoz Muñoz', 'Tomás Muñoz'], 'Muñoz', 'Juan José · Tomás'],
  ])('paterno y materno iguales: se corta en el paterno: %j → «%s» / «%s»', (nombres, equipo, lineaEsperada) => {
    expect(nombreDeLaPareja(nombres as [string, string], [])).toBe(equipo)
    expect(linea(nombres)).toBe(lineaEsperada)
  })
  it('«Juan Cruz Santa Cruz» / «Pedro Santa Cruz» → «Santa Cruz» y «Juan Cruz · Pedro»', () => {
    expect(nombreDeLaPareja(['Juan Cruz Santa Cruz', 'Pedro Santa Cruz'], [])).toBe('Santa Cruz')
    expect(linea(['Juan Cruz Santa Cruz', 'Pedro Santa Cruz'])).toBe('Juan Cruz · Pedro')
  })
  it('una partícula o una «y» nunca va como apellido en «A / B»: «Pareja N»', () => {
    expect(nombreDeLaPareja(['Juan De', 'Tomás La'], [])).toBe('Pareja 1')
    expect(nombreDeLaPareja(['Juan Y', 'Tomás Soto'], [])).toBe('Pareja 1')
  })
  it('un nombre ya usado se reconoce sin tildes, mayúsculas ni espacios de más («San Martin» = «San Martín»)', () => {
    expect(nombreDeLaPareja(['Juan San Martín', 'Tomás San Martín'], ['San  MARTIN'])).toBe('Pareja 2')
  })
  it('integrantes sin nombre (vacío o espacios) no dejan «Juan · »', () => {
    expect(nombresConTexto(['Juan Soto', '', '   '])).toEqual(['Juan Soto'])
    expect(linea(['Juan Soto', '  '])).toBe('Juan Soto')
    expect(linea(['', 'Juan Soto', 'Tomás Soto'])).toBe('Juan · Tomás')
  })
  it('«Juan Do» / «Tomás Do» no propone «Do / Do»: «Pareja N»', () => {
    expect(nombreDeLaPareja(['Juan Do', 'Tomás Do'], [])).toBe('Pareja 1')
  })
  it('«A / B» compara sin tildes ni mayúsculas («Martín» = «MARTIN») y con apellidos distintos sigue proponiéndolo', () => {
    expect(nombreDeLaPareja(['Juan Martín', 'Tomás MARTIN'], [])).toBe('Martín')
    expect(nombreDeLaPareja(['Juan Lamarca', 'Tomás Undurraga'], [])).toBe('Lamarca / Undurraga')
  })
})

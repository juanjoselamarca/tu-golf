// La lista como llega de verdad: de WhatsApp (numerada, con guiones, teléfonos) y de una planilla (tabulaciones).
import { describe, it, expect } from 'vitest'
import { cambiarFilas, claveDelNombre, escribirLinea, indiceSugerido, leerListaPegada, parseBatchLine } from './listaPegada'
import { teesDeLaLista } from './teeDeLaLista'

const tee = (id: string, nombre: string, genero: string) => ({ id, nombre, genero, rating: 70, slope: 120, yardaje_total: 6000 })
const TEES = teesDeLaLista([tee('az', 'azul', 'M'), tee('bl', 'blanco', 'M'), tee('rm', 'rojo', 'M'), tee('rf', 'rojo', 'F')])

describe('parseBatchLine — WhatsApp', () => {
  it.each([
    ['1. Juan Pérez 18,5', 'Juan Pérez', 18.5],
    ['12) Juan Pérez', 'Juan Pérez', null],
    ['3 - Juan Pérez - 18.5', 'Juan Pérez', 18.5],
    ['4 Juan Pérez 18', 'Juan Pérez', 18],
    ['1️⃣ Juan Pérez', 'Juan Pérez', null],
    ['- Juan Pérez', 'Juan Pérez', null],
    ['• Juan Pérez, 12', 'Juan Pérez', 12],
    ['✅ *Juan Pérez* 7.2', 'Juan Pérez', 7.2],
    ['‎Juan Pérez +56 9 8765 4321', 'Juan Pérez', null],
    ['Juan Pérez 18,5 +56987654321', 'Juan Pérez', 18.5],
    ['Juan Pérez 12 987654321', 'Juan Pérez', 12],
    ['Juan Pérez +56 9 8765 4321, 12.4', 'Juan Pérez', 12.4],
    ['[10:23, 16/12/2026] Pedro: Juan Pérez 18.5', 'Juan Pérez', 18.5],
    ['Juan Pérez (18,5)', 'Juan Pérez', 18.5],
    ['Juan Pérez hcp 18', 'Juan Pérez', 18],
    ['Juan Pérez índice: +1,2', 'Juan Pérez', -1.2],
    ['Juan Pérez: 9', 'Juan Pérez', 9],
    ['Juan Pérez sin índice', 'Juan Pérez', null],
    ["María O'Higgins-Cruz 22", "María O'Higgins-Cruz", 22],
  ])('%j → %s, %s', (fila, name, hcp) => {
    expect(parseBatchLine(fila)).toEqual({ name, hcp })
  })

  it('un nombre numerado sigue siendo un nombre', () => {
    expect(parseBatchLine('Invitado Banco 3')).toEqual({ name: 'Invitado Banco 3', hcp: null })
  })
})

describe('parseBatchLine — planilla', () => {
  it.each([
    ['1\tJuan Pérez\t18,5', { name: 'Juan Pérez', hcp: 18.5 }],
    ['Juan\tPérez\t18,5\tAzul', { name: 'Juan Pérez', hcp: 18.5, teeId: 'az' }],
    ['Juan Pérez\tC.G. Los Leones\t+0,4\tBlancas', { name: 'Juan Pérez', hcp: -0.4, teeId: 'bl' }],
    ['Juan Pérez\t12.345.678-9\t18,5\t22', { name: 'Juan Pérez', hcp: 18.5 }],
    ['Ana Soto\tRojo damas\t20', { name: 'Ana Soto', hcp: 20, teeId: 'rf' }],
  ])('%j', (fila, esperado) => {
    expect(parseBatchLine(fila, TEES)).toEqual(esperado)
  })

  it('la fila de títulos no es un jugador', () => {
    expect(leerListaPegada('Nombre\tÍndice\tTee\nJuan Pérez\t18,5\tAzul', TEES).lineas).toEqual([{ name: 'Juan Pérez', hcp: 18.5, teeId: 'az' }])
  })
})

describe('parseBatchLine — tee', () => {
  it.each([
    ['Juan Pérez, 18.5, azules', 'az'],
    ['Juan Pérez 18.5 blanco', 'bl'],
    ['Juan Pérez, salida blancas', 'bl'],
    ['Juan Pérez, rojo varones', 'rm'],
    ['Juan Pérez, 18, rojas damas', 'rf'],
  ])('%j → %s', (fila, id) => {
    expect(parseBatchLine(fila, TEES)).toMatchObject({ name: 'Juan Pérez', teeId: id })
  })

  it.each(['Inscritos sábado', '*Lista torneo 20 dic*', 'Confirmados:', 'Equipo Senior:', '🏌️ Jugadores'])('«%s» es el título de la lista, no un jugador', (titulo) => {
    const r = leerListaPegada(`${titulo}\n1. Juan Pérez 18`)
    expect(r.lineas.map((l) => l.name)).toEqual(['Juan Pérez'])
    expect(r.encabezados).toHaveLength(1)
  })

  it.each(['Jugador 1', 'Reserva 2', 'Listera Soto, 12', 'Juan Pérez: 18'])('«%s» sí es un jugador', (fila) => {
    expect(leerListaPegada(fila).lineas).toHaveLength(1)
  })

  it('un apellido que es un color no es un tee', () => {
    expect(parseBatchLine('Pedro Blanco', TEES)).toEqual({ name: 'Pedro Blanco', hcp: null })
    expect(parseBatchLine('Pedro Blanco 12', TEES)).toEqual({ name: 'Pedro Blanco', hcp: 12 })
  })
})

describe('leerListaPegada — lo que se puede leer de dos formas', () => {
  const EQUIPOS = [{ id: 'jr', name: 'Junior' }, { id: 'sr', name: 'Senior' }]

  it('un color que está en las dos cartas no elige una: queda por decidir', () => {
    const r = leerListaPegada('Juan Pérez, 12, rojo', TEES)
    expect(r.lineas).toEqual([{ name: 'Juan Pérez', hcp: 12 }])
    expect(r.teesDudosos.map(({ i, posibles }) => [i, posibles.map((t) => t.id)])).toEqual([[0, ['rm', 'rf']]])
  })

  it.each([['Juan Pérez,18,5', 18.5], ['Juan,18,5', 18.5], ['Juan Pérez, 18,5, azul', 18.5]])('%j → %s', (fila, hcp) => {
    expect(parseBatchLine(fila, TEES)?.hcp).toBe(hcp)
  })

  it.each(['Juan Pérez - pagado', 'Juan Pérez, 12, verde', 'Juan Pérez (confirmado)'])('%j no cambia el nombre', (fila) => {
    const r = leerListaPegada(fila, TEES)
    expect(r.lineas[0].name).toBe('Juan Pérez')
    expect(r.invertidas).toEqual([])
    expect(r.descartes).toHaveLength(1)
  })

  it.each(['Golf sábado 20/12', 'Salida 8:30', 'Domingo 21/12', 'Dom 21/12 8:30 hrs', '21/12 Golf', '21/12/2026', 'Leones 21/12', 'Domingo 8:30', 'Sábado 20/12 Los Leones', 'Los Leones 20/12', 'Sáb 20/12 8:30 Los Leones', 'Copa Senior 8:30', 'Salidas 8.30 hrs', 'Salida 8.30', 'Hora de salida 8:30', 'Hora salida: 8:30', 'Salidas desde las 8:00 hrs', 'Horario 8:30', 'Primera salida 8:30', 'Segunda salida 9:00', 'Última salida 9:30 hrs', 'Salidas a partir de las 8:00', 'Grupo 1 8:00', 'Grupo 1: 8:00', 'Salida 1 - 8:00', 'Grupo 2', 'Hoyo 10', 'Tee 1', 'Grupo A 8:00', '*Grupo 1 (8:00)*', 'C.G. Los Leones 8:30 hrs', 'Fecha límite viernes 18/12', 'Hola a todos, los inscritos para el sábado:', 'Inscritos', 'Torneo del club 20/12:'])('%j es un título', (titulo) => {
    const r = leerListaPegada(`${titulo}\nAna Soto`)
    expect(r.lineas.map((l) => l.name)).toEqual(['Ana Soto'])
    expect(r.encabezados).toHaveLength(1)
  })

  it('la hora de salida de cada uno no es su índice ni parte del nombre', () => {
    const r = leerListaPegada('Juan Pérez 8:30\nAna Soto, 8:40, 12\n8:50 Luis Vera')
    expect(r.lineas).toEqual([{ name: 'Juan Pérez', hcp: null }, { name: 'Ana Soto', hcp: 12 }, { name: 'Luis Vera', hcp: null }])
    expect(r.encabezados).toEqual([])
  })

  it.each([
    ['Juan Pérez 8:30\nDomingo Correa 8:40 hs\nMaría del Mar Soto 8:50h', ['Juan Pérez', 'Domingo Correa', 'María del Mar Soto']],
    ['Juan Pérez 8:30\nAna Soto', ['Juan Pérez', 'Ana Soto']],
    ['Juan Pérez 15/03/1980\nAna Soto', ['Juan Pérez', 'Ana Soto']],
    ['Ana Soto\nJuan Pérez 8:30 Club Los Leones\nEva Ríos, 8:40, Copa Senior', ['Ana Soto', 'Juan Pérez', 'Eva Ríos']],
    ['Salida 8:30 - Juan Pérez\nSalida 8:40 - Ana Soto', ['Juan Pérez', 'Ana Soto']],
    ['Juan Pérez,8:30\nDomingo Correa 8.40 hrs', ['Juan Pérez', 'Domingo Correa']],
    ['Sábado 8:30\nJuan Pérez\nDomingo 9:00\nLuis Vera', ['Juan Pérez', 'Luis Vera']],
    ['Juan Pérez 15/03/80\nAna Soto', ['Juan Pérez', 'Ana Soto']],
    ['Ana Soto\nSalida 8.30 Hugo Pérez', ['Ana Soto', 'Hugo Pérez']],
    ['Ana Soto\nJuan Segunda 9:00\nHoracio Vera 12.4', ['Ana Soto', 'Juan Segunda', 'Horacio Vera']],
    ['Leones 21/12\nJuan Pérez 8:30\nAna Soto 8:40', ['Juan Pérez', 'Ana Soto']],
  ])('con fecha u hora nadie se cae de la lista: %j', (lista, nombres) => {
    expect(leerListaPegada(lista).lineas.map((l) => l.name)).toEqual(nombres)
  })

  it('una hora en la línea no corta el equipo del título', () => {
    const r = leerListaPegada('Senior:\nHora de salida 8:30\nDomingo Correa 8:40\nGrupo 2\nAna Soto', TEES, EQUIPOS)
    expect(r.lineas.map((l) => l.categoriaId)).toEqual(['sr', 'sr'])
    expect(r.secciones).toEqual([])
  })

  it('el equipo sale del título de arriba o de la misma línea', () => {
    const r = leerListaPegada('Inscritos sábado\nEquipo Senior:\n1. Ana Soto, 12\nJUNIOR (2)\nLuis Vera\nEva Ríos, 4, senior', TEES, EQUIPOS)
    expect(r.lineas).toEqual([
      { name: 'Ana Soto', hcp: 12, categoriaId: 'sr' },
      { name: 'Luis Vera', hcp: null, categoriaId: 'jr' },
      { name: 'Eva Ríos', hcp: 4, categoriaId: 'sr' },
    ])
  })

  it('después de «Reservas:» nadie hereda el equipo de arriba, y se sabe quiénes son', () => {
    const r = leerListaPegada('Senior:\nAna Soto\nReservas:\nLuis Vera', TEES, EQUIPOS)
    expect(r.lineas[1]).toEqual({ name: 'Luis Vera', hcp: null })
    expect(r.secciones).toEqual([{ titulo: 'Reservas', fila: 2, deReserva: true, filasDeJugadores: [3] }])
  })

  it('equipo y tee del mismo color: suelto no se usa, con su rótulo sí, y lo escrito se vuelve a leer igual', () => {
    const colores = [{ id: 'A', name: 'Azul' }, { id: 'B', name: 'Blanco' }]
    const suelto = leerListaPegada('Ana Soto, 12, azul', TEES, colores)
    expect(suelto.lineas).toEqual([{ name: 'Ana Soto', hcp: 12 }])
    expect(suelto.descartes).toEqual([{ name: 'Ana Soto', descartado: 'azul' }])
    for (const categoriaId of ['A', 'B']) for (const teeId of ['az', 'bl', 'rf']) {
      const l = { name: 'Ana Soto', hcp: 12, teeId, categoriaId }
      expect(leerListaPegada(escribirLinea(l, TEES, colores), TEES, colores).lineas).toEqual([l])
    }
  })
})

describe('leerListaPegada — lo que hay que revisar', () => {
  it('«Pérez, Juan» se lee Juan Pérez y queda marcado', () => {
    const r = leerListaPegada('Pérez González, Juan Pablo, 12\nAna Soto, 3')
    expect(r.lineas).toEqual([{ name: 'Juan Pablo Pérez González', hcp: 12 }, { name: 'Ana Soto', hcp: 3 }])
    expect(r.invertidas).toEqual([{ i: 0, antesDeLaComa: 'Pérez González' }])
  })

  it('el club tras la coma no es un nombre', () => {
    const r = leerListaPegada('Juan Pérez, Club Los Leones, 12')
    expect(r.lineas).toEqual([{ name: 'Juan Pérez', hcp: 12 }])
    expect(r.descartes).toEqual([{ name: 'Juan Pérez', descartado: 'Club Los Leones' }])
  })

  it('los repetidos no distinguen tildes ni mayúsculas', () => {
    expect(leerListaPegada('José Pérez\nJOSE  PEREZ, 4').repetidos).toEqual(['José Pérez'])
    expect(claveDelNombre(' José  Pérez')).toBe('jose perez')
  })

  it('«185» se sugiere como 18.5', () => {
    expect(indiceSugerido({ name: 'Ana', hcp: 185 })).toBe(18.5)
    expect(indiceSugerido({ name: 'Ana', hcp: 900 })).toBeNull()
    expect(indiceSugerido({ name: 'Ana', hcp: 18 })).toBeNull()
  })

  it('una línea escrita de vuelta se lee igual, con su tee', () => {
    for (const teeId of ['az', 'bl', 'rm', 'rf']) {
      const l = { name: 'Ana Soto', hcp: -1.5, teeId }
      expect(parseBatchLine(escribirLinea(l, TEES), TEES)).toEqual(l)
    }
  })

  it('cambiarFilas corrige o quita sin tocar el resto', () => {
    expect(cambiarFilas('a\nb\nc', new Map([[0, 'A'], [1, null]]))).toBe('A\nc')
  })

  it('100 líneas numeradas: 100 jugadores', () => {
    const lista = Array.from({ length: 100 }, (_, i) => `${i + 1}. Jugador Apellido${String.fromCharCode(97 + (i % 26))}${i} ${(i % 36) + 0.5}`).join('\n')
    expect(leerListaPegada(lista).lineas).toHaveLength(100)
  })
})

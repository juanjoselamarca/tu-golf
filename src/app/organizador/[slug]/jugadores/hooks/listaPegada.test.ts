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
    ['Juan Pérez, rojo', 'rm'],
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

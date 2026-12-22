/** LB-5 (decisión D1): qué torneos publican el neto completo al visor sin sesión. */
import { describe, it, expect } from 'vitest'
import { torneoPublicaNetoCompleto, vistaPublica } from './vista-publica'

describe('torneoPublicaNetoCompleto', () => {
  it('match play: siempre (el resultado ES el neto)', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'match_play' })).toBe(true)
  })
  it('bola compartida: siempre, con hándicap calculado o del comité (Juanjo 02-dic, «igual que el Ryder»)', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'scramble' })).toBe(true)
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'foursome' })).toBe(true)
  })
  it('mejor bola: no (cada jugador juega con su hándicap; su neto lo despeja)', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'best_ball' })).toBe(false)
  })
  it('individual (stroke play, stableford): no', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'stroke_play' })).toBe(false)
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'stableford' })).toBe(false)
  })
})

describe('vistaPublica con publicaNetoCompleto', () => {
  const base = { visorConSesion: false, caminoRondaLibre: true, modoJuego: 'neto' as const, formatoJuego: 'match_play' as const }
  it('el anónimo de un match play neto ve el neto (no la vista bruta)', () => {
    expect(vistaPublica({ ...base, publicaNetoCompleto: true })).toMatchObject({ sinNeto: false, soloBruto: false, modo: 'neto' })
  })
  it('pero sus filas individuales viajan en bruto: el neto público es el del match, no el de cada jugador', () => {
    expect(vistaPublica({ ...base, publicaNetoCompleto: true })).toMatchObject({ filasSoloBruto: true, modoFilas: 'gross', formatoFilas: 'match_play' })
  })
  it('con sesión, las filas del match play neto también van en bruto (el match sigue neto); en bola compartida y legacy, no', () => {
    const conSesion = { ...base, publicaNetoCompleto: true, visorConSesion: true }
    expect(vistaPublica(conSesion)).toMatchObject({ filasSoloBruto: true, modoFilas: 'gross', modo: 'neto', sinNeto: false, ocultaHandicap: false })
    expect(vistaPublica({ ...conSesion, formatoJuego: 'scramble' })).toMatchObject({ filasSoloBruto: false, modoFilas: 'neto' })
    expect(vistaPublica({ ...conSesion, caminoRondaLibre: false })).toMatchObject({ filasSoloBruto: false, modoFilas: 'neto' })
  })
  it('sin el predicado sigue la regla de siempre: solo bruto', () => {
    expect(vistaPublica(base)).toMatchObject({ sinNeto: true, soloBruto: true, modo: 'gross' })
  })
})

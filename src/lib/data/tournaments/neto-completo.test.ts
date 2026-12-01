/** LB-5 (decisión D1): qué torneos publican el neto completo al visor sin sesión. */
import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
import { torneoPublicaNetoCompleto, vistaPublica } from './vista-publica'
import { leerTorneoPublicaNetoCompleto } from './neto-completo'

describe('torneoPublicaNetoCompleto', () => {
  it('match play: siempre (el resultado ES el neto)', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'match_play' })).toBe(true)
  })
  it('equipos: solo si TODOS los hándicaps los fijó el comité', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'scramble', origenesDeEquipos: ['comite', 'comite'] })).toBe(true)
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'scramble', origenesDeEquipos: ['comite', 'calculado'] })).toBe(false)
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'scramble', origenesDeEquipos: [] })).toBe(false)
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'scramble' })).toBe(false)
  })
  it('individual (stroke play, stableford): no', () => {
    expect(torneoPublicaNetoCompleto({ formatoJuego: 'stroke_play', origenesDeEquipos: ['comite'] })).toBe(false)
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
    expect(vistaPublica({ ...base, publicaNetoCompleto: true, visorConSesion: true })).toMatchObject({ filasSoloBruto: false, modoFilas: 'neto' })
  })
  it('sin el predicado sigue la regla de siempre: solo bruto', () => {
    expect(vistaPublica(base)).toMatchObject({ sinNeto: true, soloBruto: true, modo: 'gross' })
  })
})

describe('leerTorneoPublicaNetoCompleto', () => {
  const cliente = (respuesta: { data: unknown; error: unknown }) => {
    const from = vi.fn(() => ({ select: () => ({ in: async () => respuesta }) }))
    return { sb: { from } as never, from }
  }
  it('match play: sí, sin consultar la base', async () => {
    const { sb, from } = cliente({ data: [], error: null })
    expect(await leerTorneoPublicaNetoCompleto(sb, 'match_play', ['r1'])).toBe(true)
    expect(from).not.toHaveBeenCalled()
  })
  it('scramble con todos del comité: sí', async () => {
    const { sb } = cliente({ data: [{ handicap_origen: 'comite' }, { handicap_origen: 'comite' }], error: null })
    expect(await leerTorneoPublicaNetoCompleto(sb, 'scramble', ['r1', 'r2'])).toBe(true)
  })
  it('error de la base: NO (nunca publica un neto sin saber)', async () => {
    const { sb } = cliente({ data: null, error: { code: '57014' } })
    expect(await leerTorneoPublicaNetoCompleto(sb, 'scramble', ['r1'])).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import type { MatchPropuesto } from '@/golf/torneo/armado-de-matches'
import { filasDeLaPropuesta, resumenDeLaPropuesta, type ContextoDeLaPropuesta } from './matchesPropuestos'

const m = (a: number, b: number | null, anota: string | null = `u${a}`): MatchPropuesto => ({
  id: `g${a}`, nombre: `Match ${a}`, hora: '08:30', anotadorUserId: anota,
  jugadores: [
    { id: `p${a}`, nombre: `Jugador ${a}`, lado: 'A', userId: `u${a}` },
    ...(b != null ? [{ id: `p${b}`, nombre: `Jugador ${b}`, lado: 'B' as const, userId: `u${b}` }] : []),
  ],
})
const HCP: Record<string, number> = { p1: 9, p2: 5, p3: 11, p4: 9, p11: 6, p12: 6, p13: -2, p14: 1 }
const ctx = (o: Partial<ContextoDeLaPropuesta> = {}): ContextoDeLaPropuesta => ({
  hcpDeJuego: (id) => (id in HCP ? { hcp: HCP[id], sinIndice: false } : null),
  sinTee: new Set(),
  numeroInscrito: () => null,
  nombreDeCuenta: (u) => `Jugador ${u.slice(1)}`,
  organizerId: 'org',
  ...o,
})

describe('filasDeLaPropuesta (pantalla 7)', () => {
  it('el de mayor HCP recibe la diferencia: «Jugador 1 recibe 4»; anota el del lado A', () => {
    const [f] = filasDeLaPropuesta([m(1, 2)], ctx())
    expect(f.jugadores.map((j) => j.cifra)).toEqual(['9', '5'])
    expect(f.linea).toEqual({ texto: 'Jugador 1 recibe 4', tono: 'recibe' })
    expect(f.anota).toBe('Anota: Jugador 1')
  })

  it('HCP iguales: «Sin golpes»', () => {
    expect(filasDeLaPropuesta([m(11, 12)], ctx())[0].linea).toEqual({ texto: 'Sin golpes', tono: 'neutro' })
  })

  it('HCP plus: se muestra con «+» y el otro recibe la diferencia', () => {
    const [f] = filasDeLaPropuesta([m(13, 14)], ctx())
    expect(f.jugadores[0].cifra).toBe('+2')
    expect(f.linea).toEqual({ texto: 'Jugador 14 recibe 3', tono: 'recibe' })
  })

  it('sin tee: «—» en su HCP y «Falta el tee de Jugador 3»', () => {
    const [f] = filasDeLaPropuesta([m(3, 4)], ctx({ sinTee: new Set(['p3']) }))
    expect(f.jugadores[0].cifra).toBe('—')
    expect(f.linea).toEqual({ texto: 'Falta el tee de Jugador 3', tono: 'falta' })
  })

  it('sin índice: juega con 0 en el motor, pero se avisa en vez de mostrar golpes', () => {
    const [f] = filasDeLaPropuesta([m(1, 2)], ctx({ hcpDeJuego: (id) => ({ hcp: id === 'p1' ? 0 : 5, sinIndice: id === 'p1' }) }))
    expect(f.jugadores[0].cifra).toBe('—')
    expect(f.linea).toEqual({ texto: 'Falta el índice de Jugador 1', tono: 'falta' })
  })

  it('mientras se lee el HCP no se inventa un número ni una ventaja', () => {
    const [f] = filasDeLaPropuesta([m(1, 2)], ctx({ hcpDeJuego: () => null }))
    expect(f.jugadores.map((j) => j.cifra)).toEqual(['', ''])
    expect(f.linea).toBeNull()
  })

  it('gross o fuera de WHS: la columna es el número inscrito y no hay línea de golpes', () => {
    const [f] = filasDeLaPropuesta([m(1, 2)], ctx({ hcpDeJuego: null, numeroInscrito: (id) => (id === 'p1' ? '12,3' : null) }))
    expect(f.jugadores.map((j) => j.cifra)).toEqual(['12,3', '—'])
    expect(f.linea).toBeNull()
  })

  it('sin rival: «Falta su rival»', () => {
    expect(filasDeLaPropuesta([m(1, null)], ctx())[0].linea).toEqual({ texto: 'Falta su rival', tono: 'falta' })
  })

  it('anotador: sin cuenta en la salida «Sin anotador»; el organizador «tú»', () => {
    expect(filasDeLaPropuesta([m(1, 2, null)], ctx())[0].anota).toBe('Sin anotador')
    expect(filasDeLaPropuesta([m(1, 2, 'org')], ctx({ nombreDeCuenta: () => null }))[0].anota).toBe('Anota: tú')
  })
})

describe('resumenDeLaPropuesta', () => {
  it('con cupo, como el mockup', () => {
    expect(resumenDeLaPropuesta({ inscripcionCerrada: true, aprobados: 12, cupo: 12, matches: 6, equipos: ['Team Jr.', 'Team Sr.'] })).toEqual({
      titulo: 'Cerró la inscripción: 12 de 12.',
      detalle: 'Armamos 6 matches, Team Jr. contra Team Sr., con HCP parecido.',
    })
  })
  it('lista del comité y un solo match', () => {
    expect(resumenDeLaPropuesta({ inscripcionCerrada: false, aprobados: 2, cupo: null, matches: 1, equipos: ['A', 'B'] })).toEqual({
      titulo: '2 inscritos.', detalle: 'Armamos 1 match, A contra B, con HCP parecido.',
    })
  })
})

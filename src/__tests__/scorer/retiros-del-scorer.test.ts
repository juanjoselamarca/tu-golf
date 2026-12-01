import { describe, expect, it } from 'vitest'
import { retirosDelScorer, type EntradaDeRetiros } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useRetirosDelScorer'

const nueve = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const torneo = (fuera: Record<string, 'withdrawn' | 'disqualified' | null>) => ({
  slug: 's', nombre: 'LB Open', grupo: 'Salida 1', torneoId: 'T1',
  inscritos: Object.entries(fuera).map(([j, f]) => ({ jugadorRondaId: j, playerId: `p-${j}`, fuera: f })),
})
const base: EntradaDeRetiros = {
  timba: null, torneo: null, formato: 'stroke_play', esMatchPlay: false, ordenHoyos: nueve,
  jugadores: [{ id: 'a', nombre: 'Ana' }, { id: 'b', nombre: 'Beto' }], scores: { a: { 1: 4, 2: 4 }, b: { 1: 5 } }, equipos: [],
}

describe('retirosDelScorer (frente D2: retiro en torneo)', () => {
  it('ronda libre suelta: sin retiros ni «Se retiró»', () => {
    expect(retirosDelScorer(base)).toEqual({ retiros: {}, equiposRetirados: {}, deTorneo: false, paraRetirar: [] })
  })
  it('torneo individual: el WD no juega desde su primer hoyo vacío; al resto se le ofrece desde el suyo', () => {
    const r = retirosDelScorer({ ...base, torneo: torneo({ a: null, b: 'withdrawn' }) })
    expect(r.retiros).toEqual({ b: 2 })
    expect(r.deTorneo).toBe(true)
    expect(r.paraRetirar).toEqual([{ id: 'a', nombre: 'Ana', desdeSiSeVa: 3, hoyosParaElegir: [3], conGolpesDesde: [] }])
  })
  it('torneo de match play (Ryder): no se ofrece (runbook: «Gana el hoyo» hasta cerrar el match)', () => {
    const r = retirosDelScorer({ ...base, esMatchPlay: true, torneo: torneo({ a: null, b: null }) })
    expect(r.paraRetirar).toEqual([])
    expect(r.deTorneo).toBe(false)
  })
  it('pareja de scramble: retirada con sus dos miembros fuera; se ofrece solo con los dos compitiendo', () => {
    const equipos = [
      { id: 'E1', nombre: 'Lamarca', jugadorIds: ['a', 'b'], scores: { 1: 4 } },
      { id: 'E2', nombre: 'Ross', jugadorIds: ['c', 'd'], scores: {} },
      { id: 'E3', nombre: 'Pérez', jugadorIds: ['e', 'f'], scores: {} },
    ]
    const r = retirosDelScorer({ ...base, formato: 'scramble', equipos, torneo: torneo({ a: 'withdrawn', b: 'withdrawn', c: null, d: null, e: 'withdrawn', f: null }) })
    expect(r.equiposRetirados).toEqual({ E1: 2 })
    expect(r.retiros).toEqual({})
    expect(r.paraRetirar.map(q => q.id)).toEqual(['E2'])
  })
  it('copia local sin inscritos (anterior al frente D2): nada que retirar, nada retirado', () => {
    const r = retirosDelScorer({ ...base, torneo: { slug: 's', nombre: 'LB', grupo: null } })
    expect(r).toEqual({ retiros: {}, equiposRetirados: {}, deTorneo: false, paraRetirar: [] })
  })
  it('Timba: manda lo de GET /juego, como siempre', () => {
    const r = retirosDelScorer({ ...base, timba: { retiros: { b: 4 }, jugadoresParaRetiro: [
      { id: 'a', nombre: 'Ana', retiradoDesde: null, desdeSiSeVa: 3, hoyosParaElegir: [1, 2, 3] },
      { id: 'b', nombre: 'Beto', retiradoDesde: 4, desdeSiSeVa: null, hoyosParaElegir: [] },
    ] as never } })
    expect(r.retiros).toEqual({ b: 4 })
    expect(r.paraRetirar.map(q => q.id)).toEqual(['a', 'b'])
  })
})

import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { equiposQueNoSeTocan, retirosDelScorer, useRetirosDelScorer, type EntradaDeRetiros } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useRetirosDelScorer'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ addToast: vi.fn() }))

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
    expect(retirosDelScorer(base)).toEqual({ retiros: {}, equiposRetirados: {}, deTorneo: false, paraRetirar: [], descalificados: [] })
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
    expect(r).toEqual({ retiros: {}, equiposRetirados: {}, deTorneo: false, paraRetirar: [], descalificados: [] })
  })
  it('Timba: manda lo de GET /juego, como siempre', () => {
    const r = retirosDelScorer({ ...base, timba: { retiros: { b: 4 }, jugadoresParaRetiro: [
      { id: 'a', nombre: 'Ana', retiradoDesde: null, desdeSiSeVa: 3, hoyosParaElegir: [1, 2, 3] },
      { id: 'b', nombre: 'Beto', retiradoDesde: 4, desdeSiSeVa: null, hoyosParaElegir: [] },
    ] as never } })
    expect(r.retiros).toEqual({ b: 4 })
    expect(r.paraRetirar.map(q => q.id)).toEqual(['a', 'b'])
  })
  it('DQ: la tarjeta queda fuera pero marcada como descalificada (no se ofrece «Deshacer»); la pareja con un DQ también', () => {
    const r = retirosDelScorer({ ...base, torneo: torneo({ a: null, b: 'disqualified' }) })
    expect(r.retiros).toEqual({ b: 2 })
    expect(r.descalificados).toEqual(['b'])
    const equipos = [{ id: 'E1', nombre: 'Lamarca', jugadorIds: ['a', 'b'], scores: { 1: 4 } }, { id: 'E2', nombre: 'Ross', jugadorIds: ['c', 'd'], scores: {} }]
    const s = retirosDelScorer({ ...base, formato: 'scramble', equipos, torneo: torneo({ a: 'withdrawn', b: 'disqualified', c: 'withdrawn', d: 'withdrawn' }) })
    expect(Object.keys(s.equiposRetirados).sort()).toEqual(['E1', 'E2'])
    expect(s.descalificados).toEqual(['E1'])
  })
})

describe('equiposQueNoSeTocan (Fable D2 v1 P1: el freno por drive recibía undefined)', () => {
  it('anotador único (noConfirmanElHoyo undefined): la pareja retirada llega a las DOS listas, ya resueltas', () => {
    const r = equiposQueNoSeTocan(undefined, undefined, { E1: 12 })
    expect(r.sinParAutomatico).toEqual([{ id: 'E1' }])
    expect(r.noConfirmanElHoyo).toEqual([{ id: 'E1' }])
  })
  it('un celular por equipo: cada lista conserva lo suyo y suma la retirada', () => {
    const r = equiposQueNoSeTocan([{ id: 'E2' }], [{ id: 'E3' }], { E1: 12 })
    expect(r.sinParAutomatico).toEqual([{ id: 'E2' }, { id: 'E1' }])
    expect(r.noConfirmanElHoyo).toEqual([{ id: 'E3' }, { id: 'E1' }])
  })
  it('sin retiros ni listas: nada cambia', () => {
    expect(equiposQueNoSeTocan(undefined, undefined, {})).toEqual({ sinParAutomatico: undefined, noConfirmanElHoyo: undefined })
  })
})

describe('useRetirosDelScorer: el 200 del servidor manda aunque la recarga falle (Fable D2 v1 P2)', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('retirar con la recarga caída: el jugador queda fuera YA (no frena); deshacer lo devuelve', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200 })))
    const recargar = vi.fn(async () => { throw new Error('sin señal') })
    const t = torneo({ a: null, b: null })
    const { result } = renderHook(() => useRetirosDelScorer({
      ...base, torneo: t, sinParAutomatico: undefined, noConfirmanElHoyo: undefined, retirarEnLaTimba: vi.fn(), recargar,
    }))
    expect(result.current.retiros).toEqual({})
    await act(async () => { result.current.confirmar('b', 2); await Promise.resolve() })
    await vi.waitFor(() => expect(result.current.retiros).toEqual({ b: 2 }))
    expect(recargar).toHaveBeenCalled()
    await act(async () => { result.current.deshacer('b'); await Promise.resolve() })
    await vi.waitFor(() => expect(result.current.retiros).toEqual({}))
  })
})

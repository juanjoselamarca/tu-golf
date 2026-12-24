/**
 * Bloqueos para ENCENDER las llaves de match play (PR 7 del plan docs/superpowers/plans/2026-12-19-llaves-match-play.md,
 * «Anotado en la revisión del PR 4a», punto 1). Corren siempre, con las llaves visibles o no: un cruce de llave puede
 * existir en la base desde antes de que se vean (las crea el organizador por la API).
 *
 * El scorer, al cerrar, rellenaba con par los hoyos sin jugar de un match que NO terminó: con golpes de ventaja, los
 * hoyos rellenados los gana el que recibe, la tarjeta cerrada da un ganador y la reconciliación lo avanzaría solo. En
 * un cruce de llave, un match sin terminar no se rellena: queda sin terminar y lo decide el comité. El camino real:
 * la carga del scorer lee si el grupo de la tarjeta es un cruce (`tournament_bracket_matches` por `group_id`) y ese
 * dato llega a `hoyosQueNoSeRellenan`, la fuente única de lo que no se rellena (scorer de grupo e individual; el de
 * grupo se cubre entero en useFinalizeGrupo.test.ts, «cruce de llave sin terminar»).
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { calcularMatchPlay } from '@/golf/formats/match-play'
import { hoyosQueNoSeRellenan } from '@/golf/ronda-libre/hoyos-sin-rellenar'
import { completarHoyosSinMarcarConPar } from '@/golf/ronda-libre/tarjeta-historica'
import { MODO_LLAVE } from '@/lib/draft/modos-de-match-play'
import { fetchTorneoDeLaTarjetaDelScorer } from '@/lib/data/tournaments/tarjetas-que-anoto'

const hoyos = Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, stroke_index: i + 1 }))
const ordenHoyos = hoyos.map((h) => h.numero)
const parMap = Object.fromEntries(hoyos.map((h) => [h.numero, h.par]))
const scoresHasta = (n: number, golpes: number) => Object.fromEntries(ordenHoyos.slice(0, n).map((h) => [String(h), golpes]))

/** La base vista por el scorer: el grupo de la tarjeta (match play) y, si `cruce`, su fila en la llave. */
function base(cruce: boolean) {
  const lecturas: Array<{ tabla: string; eq: [string, unknown] }> = []
  const respuestas: Record<string, unknown> = {
    tournament_groups: [{ id: 'g-1', name: 'Cuartos 1', tournaments: { id: 't-1', slug: 'copa', name: 'Copa', formato_juego: 'match_play' }, tournament_group_players: [] }],
    tournament_bracket_matches: cruce ? [{ id: 'c-1', tournaments: { bracket_mode: MODO_LLAVE } }] : [],
  }
  const from = (tabla: string) => {
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { lecturas.push({ tabla, eq: [c, v] }); return q },
      limit: async () => ({ data: respuestas[tabla] ?? [], error: null }),
    }
    return q
  }
  return { cliente: { from } as never, lecturas }
}

// Abandonado en el 10, 1 UP para A, B recibe 6: nada está decidido.
const scores = { a: scoresHasta(10, 4), b: { ...scoresHasta(9, 4), '10': 5 } }
const matchResult = calcularMatchPlay(scores.a, scores.b, hoyos, { courseHandicapA: 0, courseHandicapB: 6, totalHoles: 18 })

async function cerrarLaTarjetaDe(jugadorId: 'a' | 'b', cruce: boolean) {
  const { cliente, lecturas } = base(cruce)
  const torneo = await fetchTorneoDeLaTarjetaDelScorer(cliente, 'r-1')
  const noRellenar = hoyosQueNoSeRellenan({
    matchResult, jugadores: [{ id: 'a' }, { id: 'b' }], jugadorId, scores, ordenHoyos, esCruceDeLlave: torneo?.esCruceDeLlave === true,
  })
  return { cerrada: completarHoyosSinMarcarConPar(scores[jugadorId], ordenHoyos, parMap, noRellenar), lecturas }
}

describe('bloqueos para encender las llaves', () => {
  it('el scorer no rellena con par un cruce de llave sin terminar', async () => {
    expect(matchResult.isFinished).toBe(false)
    const { cerrada, lecturas } = await cerrarLaTarjetaDe('b', true)
    // Lo sabe leyendo el cruce por el grupo de la tarjeta.
    expect(lecturas).toContainEqual({ tabla: 'tournament_bracket_matches', eq: ['group_id', 'g-1'] })
    expect(cerrada.rellenados).toEqual([])
    expect(Object.keys(cerrada.scores)).toHaveLength(10)
  })

  it('el mismo match fuera de una llave sí se rellena (el cierre de siempre no cambia)', async () => {
    const { cerrada } = await cerrarLaTarjetaDe('b', false)
    expect(cerrada.rellenados).toEqual(ordenHoyos.slice(10))
  })
})

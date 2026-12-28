// La tabla de equipos deja a los que aún no salen en el orden de salida (simulación del LB Open 09-dic: salían P5, P6,
// P7, P8, P3, P4, el orden en que la base devolvía las filas). A los que juegan los sigue ordenando su score.
import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { armarEquiposDelBoard } from './equipos-del-board'
import { equiposEnOrdenDeSalida } from './orden-de-grupos'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { CATALOGO_LEONES } from './__fixtures__/padre-hijo-por-el-10'

type Equipo = { id: string; nombre: string; ronda: string; orden: number; scores: Record<string, number> }

/** Supabase falso: grupos con su `sort_order` y los equipos en un orden de base que NO es el de salida. */
function baseFalsa(equipos: Equipo[], ordenDeLaBase: string[]) {
  const porId = new Map(equipos.map((e) => [e.id, e]))
  const enOrdenDeLaBase = ordenDeLaBase.map((id) => porId.get(id)!)
  const filas: Record<string, unknown[]> = {
    tournament_groups: enOrdenDeLaBase.map((e) => ({ id: `g-${e.id}`, name: e.nombre, ronda_libre_id: e.ronda, sort_order: e.orden })),
    ronda_equipos: enOrdenDeLaBase.map((e) => ({
      id: e.id, nombre: e.nombre, ronda_id: e.ronda, scores: e.scores, handicap_equipo: 0, handicap_equipo_juego: 0,
      ronda_equipo_jugadores: [{ jugador_id: `${e.id}-padre`, orden: 0 }],
    })),
    ronda_libre_jugadores: equipos.map((e) => ({ id: `${e.id}-padre`, nombre: `Padre ${e.nombre}` })),
  }
  const respuesta = (t: string) => Promise.resolve({ data: filas[t], error: null })
  return { from: (t: string) => ({ select: () => ({ eq: () => respuesta(t), in: () => respuesta(t) }) }) } as unknown as SupabaseClient
}

const nueve = (golpes: number) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => [String(h), golpes]))

describe('tabla de equipos: los que no salen, en el orden de salida', () => {
  it('P1 y P2 juegan (ordenados por score); P3…P8 sin salir quedan P3, P4, P5, P6, P7, P8', async () => {
    const equipos: Equipo[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
      id: `e${n}`, nombre: `P${n}`, ronda: `r${n}`, orden: n, scores: n === 1 ? nueve(4) : n === 2 ? nueve(3) : {},
    }))
    const out = await armarEquiposDelBoard(baseFalsa(equipos, ['e5', 'e6', 'e7', 'e8', 'e3', 'e4', 'e1', 'e2']), {
      tournamentId: 't', formatoReal: 'scramble', formato: 'scramble', modo: 'gross',
      courseHoles: hoyosDeLaVuelta(CATALOGO_LEONES, 9), desempate: 'ultimos_hoyos', parTotal: parDeLaRondaDelTorneo(CATALOGO_LEONES, 9, 71, 1), totalHoyos: 9,
      hoyoInicio: 1, status: 'in_progress', leerIndices: async () => new Map(), porTarjeta: new Map(),
    })
    // P2 (27 golpes) arriba de P1 (36): el score manda entre los que juegan.
    expect(out!.live.map((t) => t.name)).toEqual(['P2', 'P1', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'])
  })
})

describe('equiposEnOrdenDeSalida', () => {
  it('por el orden del grupo (sin orden al final), dentro del grupo por creación y luego id; no muta', () => {
    const grupos = [{ id: 'g2', sort_order: 2, ronda_libre_id: 'r2' }, { id: 'g1', sort_order: 1, ronda_libre_id: 'r1' }, { id: 'g0', sort_order: null, ronda_libre_id: 'r0' }]
    const equipos = [
      { id: 'x', ronda_id: 'r0' }, { id: 'b', ronda_id: 'r2', created_at: '2026-12-09T10:00:00Z' },
      { id: 'a', ronda_id: 'r2', created_at: '2026-12-09T09:00:00Z' }, { id: 'c', ronda_id: 'r1' }, { id: 'z', ronda_id: 'sin-grupo' },
    ]
    const copia = [...equipos]
    expect(equiposEnOrdenDeSalida(equipos, grupos).map((e) => e.id)).toEqual(['c', 'a', 'b', 'x', 'z'])
    expect(equipos).toEqual(copia)
  })
})

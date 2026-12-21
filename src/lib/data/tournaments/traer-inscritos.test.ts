import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { estadosDeLaFuente, fetchTorneosParaTraer, torneoParaTraer, type FilaDeTorneo } from './traer-inscritos'

const otroDelEvento = vi.hoisted(() => ({ id: null as string | null }))
vi.mock('./access', () => ({ ownedOrMemberFilter: async () => 'organizer_id.eq.u' }))
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ fetchOtroTorneoDelEvento: async () => otroDelEvento.id }))

const inscrito = (x: Partial<NonNullable<FilaDeTorneo['players']>[number]>) => ({
  user_id: null, player_name: 'Ana Prueba', handicap_at_registration: 12.4, status: 'approved', tee_id: 'azul', created_at: '2026-01-01',
  profiles: null, categories: { name: 'Senior' }, ...x,
})
const torneo = (x: Partial<FilaDeTorneo> = {}): FilaDeTorneo => ({
  id: 't1', name: 'Copa', course_id: 'c1', hcp_calc_mode: 'whs', players: [inscrito({})], ...x,
})
const destino = { id: 't2', course_id: 'c1', hcp_calc_mode: 'whs' }

describe('torneoParaTraer', () => {
  it('misma cancha y mismo cálculo: nombre, índice, tee y categoría', () => {
    expect(torneoParaTraer(torneo(), destino, true)).toEqual({
      id: 't1', nombre: 'Copa', delEvento: true, repetido: false,
      jugadores: [{ nombre: 'Ana Prueba', userId: null, hcp: 12.4, teeId: 'azul', pierdeHcp: false, categoria: 'Senior' }],
    })
  })

  it('otra cancha: el índice sirve, el tee no', () => {
    expect(torneoParaTraer(torneo({ course_id: 'c9' }), destino, false).jugadores[0]).toMatchObject({ hcp: 12.4, teeId: null })
  })

  it('un hándicap convertido no pasa por índice, ni sirve en otra cancha', () => {
    expect(torneoParaTraer(torneo({ hcp_calc_mode: 'raw' }), destino, false).jugadores[0]).toMatchObject({ hcp: null, pierdeHcp: true })
    expect(torneoParaTraer(torneo({ hcp_calc_mode: 'raw', course_id: 'c9' }), { ...destino, hcp_calc_mode: 'raw' }, false).jugadores[0].hcp).toBeNull()
    expect(torneoParaTraer(torneo({ hcp_calc_mode: 'raw' }), { ...destino, hcp_calc_mode: 'raw' }, false).jugadores[0].hcp).toBe(12.4)
  })

  it('el que tiene cuenta entra con ella; los retirados y sin nombre no vienen; en orden de inscripción', () => {
    const t = torneo({ players: [
      inscrito({ player_name: 'Último', created_at: '2026-03-01' }),
      inscrito({ user_id: 'u1', player_name: null, profiles: { name: 'Beto Cuenta' }, created_at: '2026-02-01' }),
      inscrito({ status: 'withdrawn' }),
      inscrito({ player_name: ' ' }),
    ] })
    expect(torneoParaTraer(t, destino, false).jugadores.map((j) => [j.nombre, j.userId, j.hcp])).toEqual([['Beto Cuenta', 'u1', null], ['Último', null, 12.4]])
  })
})

/** Cliente falso: anota cada consulta (select y filtros) y responde las filas que le toquen. */
function clienteFalso(responder: (q: { select: string; filtros: unknown[][] }) => unknown[]) {
  const consultas: Array<{ select: string; filtros: unknown[][] }> = []
  const from = () => {
    const q = { select: '', filtros: [] as unknown[][] }
    consultas.push(q)
    const b: Record<string, unknown> = {
      select: (s: string) => { q.select = s; return b },
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: responder(q), error: null }).then(ok),
    }
    for (const m of ['or', 'eq', 'neq', 'in', 'order', 'limit']) b[m] = (...args: unknown[]) => { q.filtros.push([m, ...args]); return b }
    return b
  }
  return { supabase: { from } as unknown as SupabaseClient, consultas }
}

describe('fetchTorneosParaTraer', () => {
  it('ni borradores ni cancelados; el límite se aplica solo a torneos con aprobados', async () => {
    otroDelEvento.id = null
    const { supabase, consultas } = clienteFalso(() => [torneo()])
    await fetchTorneosParaTraer(supabase, destino, 'u')
    const [recientes] = consultas
    expect(recientes.select).toContain('players!inner(')
    expect(recientes.filtros).toContainEqual(['in', 'status', ['open', 'in_progress', 'closed', 'published']])
    expect(recientes.filtros).toContainEqual(['eq', 'players.status', 'approved'])
  })

  // «Repetir trae siempre» (Juanjo, 18-dic). La base falsa respeta el filtro de estado como la real: así el test mira
  // qué se ofrece, no solo qué filtro se armó.
  const REPITE = '11111111-1111-1111-1111-111111111111'
  // También respeta el filtro de dueño o miembro (`or`): sin él, un torneo `ajeno` se colaría.
  const base = (filas: Array<FilaDeTorneo & { status: string; ajeno?: boolean }>) => clienteFalso((q) => {
    const enEstado = q.filtros.find(([m, c]) => m === 'in' && c === 'status')?.[2] as string[] | undefined
    const id = q.filtros.find(([m, c]) => m === 'eq' && c === 'id')?.[2]
    const soloSuyos = q.filtros.some(([m, f]) => m === 'or' && f === 'organizer_id.eq.u')
    return filas.filter((f) => (!enEstado || enEstado.includes(f.status)) && (!soloSuyos || !f.ajeno)
      && (id == null ? f.id !== REPITE : f.id === id))
  })

  it('repite con el torneo de origen en borrador: se ofrece, marcado como el que se repite', async () => {
    otroDelEvento.id = null
    const { supabase } = base([{ ...torneo({ id: REPITE, name: 'Individual' }), status: 'draft' }])
    const r = await fetchTorneosParaTraer(supabase, destino, 'u', REPITE)
    expect(r.map((t) => [t.nombre, t.repetido])).toEqual([['Individual', true]])
  })

  it('sin repite: un borrador no se ofrece (sigue plegado entre los recientes, sin borradores)', async () => {
    otroDelEvento.id = null
    const { supabase, consultas } = base([{ ...torneo({ id: 'b1' }), status: 'draft' }, { ...torneo({ id: 'o1', name: 'Abierto' }), status: 'open' }])
    const r = await fetchTorneosParaTraer(supabase, destino, 'u')
    expect(r.map((t) => [t.nombre, t.repetido])).toEqual([['Abierto', false]])
    expect(consultas).toHaveLength(1)
  })

  it('repite de un torneo ajeno (ni dueño ni miembro): no se ofrece aunque venga en la URL', async () => {
    otroDelEvento.id = null
    const { supabase, consultas } = base([{ ...torneo({ id: REPITE }), status: 'open', ajeno: true }])
    expect(await fetchTorneosParaTraer(supabase, destino, 'u', REPITE)).toEqual([])
    expect(consultas[1].filtros).toContainEqual(['or', 'organizer_id.eq.u'])
  })

  it('repite con el torneo de origen cancelado: no se ofrece', async () => {
    otroDelEvento.id = null
    const { supabase } = base([{ ...torneo({ id: REPITE }), status: 'cancelled' }])
    expect(await fetchTorneosParaTraer(supabase, destino, 'u', REPITE)).toEqual([])
    expect(estadosDeLaFuente('repetido')).not.toContain('cancelled')
  })

  it('el otro torneo del evento se ofrece en cualquier estado y no cuenta como repetido', async () => {
    otroDelEvento.id = REPITE
    const { supabase } = base([{ ...torneo({ id: REPITE, name: 'Ryder' }), status: 'draft' }])
    const r = await fetchTorneosParaTraer(supabase, destino, 'u')
    expect(r.map((t) => [t.nombre, t.delEvento, t.repetido])).toEqual([['Ryder', true, false]])
    expect(estadosDeLaFuente('evento')).toBeNull()
    otroDelEvento.id = null
  })
})

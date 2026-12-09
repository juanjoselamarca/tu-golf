import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const fetchEventosDeLosTorneos = vi.fn()
const fetchPrimerasSalidas = vi.fn()
vi.mock('@/lib/data/torneos-dos-formatos', () => ({
  fetchEventosDeLosTorneos: (...a: unknown[]) => fetchEventosDeLosTorneos(...a),
  fetchPrimerasSalidas: (...a: unknown[]) => fetchPrimerasSalidas(...a),
}))

import { fetchTorneosDeHoy } from './hoy-juegas'

const AHORA = new Date('2026-12-12T12:00:00Z') // sábado 12-dic, 09:00 en Chile

type Llamada = { tabla: string; eq: unknown[]; in: unknown[] }
function supabaseCon(filas: unknown[] | null, error: { message: string } | null = null, grupos: unknown[] = []) {
  const llamadas: Llamada[] = []
  const sb = {
    from(tabla: string) {
      const l: Llamada = { tabla, eq: [], in: [] }
      llamadas.push(l)
      const q = {
        select: () => q,
        eq: (...a: unknown[]) => { l.eq.push(a); return q },
        in: (...a: unknown[]) => {
          l.in.push(a)
          return Promise.resolve(tabla === 'tournament_group_players' ? { data: grupos, error: null } : { data: filas, error })
        },
      }
      return q
    },
  }
  return { sb: sb as unknown as SupabaseClient, llamadas }
}

const t = (over: Record<string, unknown> = {}) => ({
  id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', date_start: '2026-12-12', date_end: null, ...over,
})

describe('fetchTorneosDeHoy', () => {
  beforeEach(() => {
    fetchEventosDeLosTorneos.mockReset().mockResolvedValue([])
    fetchPrimerasSalidas.mockReset().mockResolvedValue(new Map())
  })

  it('lee las inscripciones del usuario en torneos por jugar o en juego', async () => {
    const { sb, llamadas } = supabaseCon([])
    await fetchTorneosDeHoy(sb, 'u1', AHORA)
    expect(llamadas[0].tabla).toBe('players')
    expect(llamadas[0].eq).toEqual([['user_id', 'u1']])
    const [col, statuses] = llamadas[0].in[0] as [string, string[]]
    expect(col).toBe('tournaments.status')
    expect(statuses).toEqual(expect.arrayContaining(['open', 'in_progress']))
  })

  it('sin torneos hoy no hace más lecturas', async () => {
    const { sb } = supabaseCon([{ status: 'approved', tournaments: t({ date_start: '2026-12-19' }) }])
    expect(await fetchTorneosDeHoy(sb, 'u1', AHORA)).toEqual([])
    expect(fetchEventosDeLosTorneos).not.toHaveBeenCalled()
    expect(fetchPrimerasSalidas).not.toHaveBeenCalled()
  })

  it('solo inscritos aprobados (no pendiente, lista de espera, retirado)', async () => {
    const { sb } = supabaseCon([
      { status: 'pending', tournaments: t({ id: 'a' }) },
      { status: 'waitlist', tournaments: t({ id: 'b' }) },
      { status: 'withdrawn', tournaments: t({ id: 'c' }) },
      { status: 'approved', tournaments: t({ id: 'd' }) },
    ])
    const res = await fetchTorneosDeHoy(sb, 'u1', AHORA)
    expect(res.map(x => x.id)).toEqual(['d'])
  })

  it('une el evento (arriba o abajo) y la primera salida', async () => {
    fetchEventosDeLosTorneos.mockResolvedValue([
      { id: 'e', slug: 'lb-open', nombre: 'LB Open', torneo_primero: 'x', torneo_segundo: 't1' },
    ])
    fetchPrimerasSalidas.mockResolvedValue(new Map([['t1', '2026-12-12T11:00:00Z']]))
    const { sb } = supabaseCon([{ status: 'approved', tournaments: t() }])
    const [res] = await fetchTorneosDeHoy(sb, 'u1', AHORA)
    expect(res.evento).toEqual({ slug: 'lb-open', nombre: 'LB Open' })
    expect(res.primeraSalida).toBe('2026-12-12T11:00:00Z')
    expect(fetchEventosDeLosTorneos).toHaveBeenCalledWith(sb, ['t1'])
  })

  it('la salida del jugador sale de su grupo (por su inscripción), la más temprana si hay dos', async () => {
    const { sb, llamadas } = supabaseCon([{ id: 'p1', status: 'approved', tournaments: t() }], null, [
      { tournament_groups: { tournament_id: 't1', tee_time: '2026-12-12T14:00:00Z' } },
      { tournament_groups: { tournament_id: 't1', tee_time: '2026-12-12T13:40:00Z' } },
      { tournament_groups: { tournament_id: 't1', tee_time: null } },
    ])
    const [res] = await fetchTorneosDeHoy(sb, 'u1', AHORA)
    expect(res.tuSalida).toBe('2026-12-12T13:40:00Z')
    const grupos = llamadas.find(l => l.tabla === 'tournament_group_players')!
    expect(grupos.in).toEqual([['player_id', ['p1']]])
  })

  it('sin grupo asignado, tuSalida queda null (la tarjeta usa la primera del torneo)', async () => {
    const { sb } = supabaseCon([{ id: 'p1', status: 'approved', tournaments: t() }])
    const [res] = await fetchTorneosDeHoy(sb, 'u1', AHORA)
    expect(res.tuSalida).toBeNull()
  })

  it('un error de la base al leer inscripciones lanza (quien llama lo reporta)', async () => {
    const { sb } = supabaseCon(null, { message: 'boom' })
    await expect(fetchTorneosDeHoy(sb, 'u1', AHORA)).rejects.toThrow('boom')
  })
})

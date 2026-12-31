/**
 * Board de un torneo iniciado (camino de ronda libre): si la lectura de
 * `rondas_libres` falla, el board NO puede seguir con el % de juego en 100 y sin
 * datos de cancha — publicaría un neto distinto al del scorer sin avisar.
 * Mismo trato que `teamLeaderboard.ts` (el error se propaga).
 */
import { describe, it, expect } from 'vitest'
import { fetchRondaLibreJugadoresConCourseHcp } from './leaderboard'
import { LecturaFallidaError } from '@/lib/red/lectura-fallida'
import { resolverCourseHandicap } from '@/golf/core/course-handicap'

const errorRondas = { code: '57014', message: 'canceling statement due to statement timeout' }

const cliente = {
  from: (t: string) => {
    const q: Record<string, unknown> = {}
    for (const m of ['select', 'eq', 'order']) q[m] = () => q
    q.in = async () => t === 'ronda_libre_jugadores'
      ? { data: [{ id: 'j1', nombre: 'Ana', user_id: null, scores: {}, handicap: 12, tees: 'azul', ronda_id: 'r1' }], error: null }
      : { data: null, error: errorRondas }
    return q
  },
} as unknown as Parameters<typeof fetchRondaLibreJugadoresConCourseHcp>[0]

describe('fetchRondaLibreJugadoresConCourseHcp — error al leer rondas_libres', () => {
  it('propaga el error en vez de calcular al 100 % sin cancha', async () => {
    await expect(fetchRondaLibreJugadoresConCourseHcp(cliente, ['r1'], 72, async () => new Map())).rejects.toMatchObject(errorRondas)
  })
})

// Fable (espectador torneo, 30-dic): un error al leer las tarjetas no es «no hay tarjetas» (un board vacío cacheado).
describe('fetchRondaLibreJugadoresConCourseHcp — error al leer ronda_libre_jugadores', () => {
  it('propaga el error en vez de devolver un board vacío', async () => {
    const sinTarjetas = {
      from: () => {
        const q: Record<string, unknown> = {}
        for (const m of ['select', 'eq', 'order']) q[m] = () => q
        q.in = async () => ({ data: null, error: errorRondas })
        return q
      },
    } as unknown as Parameters<typeof fetchRondaLibreJugadoresConCourseHcp>[0]
    await expect(fetchRondaLibreJugadoresConCourseHcp(sinTarjetas, ['r1'], 72, async () => new Map())).rejects.toMatchObject(errorRondas)
  })
})

// Fable #1031: la escala del HCP visible de las copas de 9 hoyos en el board.
describe('fetchRondaLibreJugadoresConCourseHcp — escala del HCP visible de la copa de 9', () => {
  const RYDER = { hole_count: 9, formato_juego: 'match_play', format: 'match_play', hoyo_inicio: 1 }
  const clienteDe = (grupos: { data: unknown; error: unknown }) => ({
    from: (t: string) => {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'order']) q[m] = () => q
      q.in = async () => {
        if (t === 'ronda_libre_jugadores') return { data: [{ id: 'j1', nombre: 'Ana', user_id: null, scores: {}, handicap: 12.7, tees: 'azul', ronda_id: 'r1' }], error: null }
        // Sin cancha vinculada: el camino seguro (P2-A).
        if (t === 'rondas_libres') return { data: [{ id: 'r1', course_id: null, holes: 9, hoyo_inicio: 1, recorridos: null, tees: 'azul', hcp_pct: 100 }], error: null }
        return grupos
      }
      return q
    },
  }) as unknown as Parameters<typeof fetchRondaLibreJugadoresConCourseHcp>[0]

  it('P1-B: si no se puede leer el torneo de la tarjeta, lanza LecturaFallidaError (nunca publica el de 18)', async () => {
    const caido = clienteDe({ data: null, error: { code: '57014', message: 'timeout' } })
    await expect(fetchRondaLibreJugadoresConCourseHcp(caido, ['r1'], 36, async () => new Map())).rejects.toBeInstanceOf(LecturaFallidaError)
  })

  // Fable #1031 vuelta 2, P2-2: la ficha de una copa solo usa las tarjetas para el pie de WD/DQ; sin la escala no se cae.
  it('lecturasObligatorias false: sin la escala, cae a 18 (el índice entero sin cancha) en vez de lanzar', async () => {
    const caido = clienteDe({ data: null, error: { code: '57014', message: 'timeout' } })
    const [j] = await fetchRondaLibreJugadoresConCourseHcp(caido, ['r1'], 36, async () => new Map(), { lecturasObligatorias: false })
    expect(j.handicap_display).toBe(13)
  })

  it('P2-A: sin cancha vinculada, la copa de 9 muestra el de 9 (el mismo con que puntúa) y la ronda libre de 9, el índice entero', async () => {
    const [copa] = await fetchRondaLibreJugadoresConCourseHcp(
      clienteDe({ data: [{ ronda_libre_id: 'r1', tournaments: RYDER }], error: null }), ['r1'], 36, async () => new Map())
    expect(copa.handicap_display).toBe(resolverCourseHandicap(12.7, null, 9))
    expect(copa.handicap_display).not.toBe(13)
    const [libre] = await fetchRondaLibreJugadoresConCourseHcp(clienteDe({ data: [], error: null }), ['r1'], 36, async () => new Map())
    expect(libre.handicap_display).toBe(13)
  })
})

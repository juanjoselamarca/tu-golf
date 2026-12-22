/**
 * leerTorneoParaColocar con prod ANTES de la migración de la llave: sin la columna `bracket_mode` (42703 que la
 * nombra) relee sin ella y el torneo sale con `bracket_mode: null` (sin llave, no «sin leer»). Cualquier otro error
 * es 'error' y no se vuelve a leer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => { throw new Error('no se usa') } }))

import { leerTorneoParaColocar } from './gestion-en-juego'
import { TORNEO_PARA_EDITAR_SELECT } from '@/lib/data/tournaments/editarHandicapInscrito'

type Resp = { data: unknown; error: unknown }
/** Responde según las columnas pedidas: `conColumna` si piden bracket_mode, `sinColumna` si no (con stableford_points siempre). */
function cliente(conColumna: Resp, sinColumna: Resp = { data: { id: 'T' }, error: null }) {
  const selects: string[] = []
  const svc = {
    from: (tabla: string) => {
      expect(tabla).toBe('tournaments')
      return {
        select: (cols: string) => {
          selects.push(cols)
          const resp = cols.includes('bracket_mode') ? conColumna : sinColumna
          return { eq: () => ({ maybeSingle: async () => resp }) }
        },
      }
    },
  } as unknown as SupabaseClient
  return { svc, selects }
}

beforeEach(() => mockCapture.mockClear())

describe('leerTorneoParaColocar — bracket_mode opcional', () => {
  it('con la columna: devuelve su valor en una sola lectura', async () => {
    const { svc, selects } = cliente({ data: { id: 'T', bracket_mode: 'single_elimination' }, error: null })
    expect(await leerTorneoParaColocar(svc, 's')).toMatchObject({ id: 'T', bracket_mode: 'single_elimination' })
    expect(selects).toHaveLength(1)
  })

  it('prod sin la columna (42703 de bracket_mode): relee sin ella y bracket_mode queda null', async () => {
    const { svc, selects } = cliente({ data: null, error: { code: '42703', message: 'column tournaments.bracket_mode does not exist' } })
    const t = await leerTorneoParaColocar(svc, 's')
    expect(t).toStrictEqual({ id: 'T', bracket_mode: null, stableford_points: null })
    expect(selects).toEqual([`${TORNEO_PARA_EDITAR_SELECT}, bracket_mode, stableford_points`, `${TORNEO_PARA_EDITAR_SELECT}, stableford_points`])
    expect(mockCapture).not.toHaveBeenCalled()
  })

  it('base sin la columna de puntos propios: relee sin ella y stableford_points queda null', async () => {
    const selects: string[] = []
    const svc = {
      from: () => ({
        select: (cols: string) => {
          selects.push(cols)
          const resp = cols.includes('stableford_points')
            ? { data: null, error: { code: '42703', message: 'column tournaments.stableford_points does not exist' } }
            : { data: { id: 'T', bracket_mode: 'single_elimination' }, error: null }
          return { eq: () => ({ maybeSingle: async () => resp }) }
        },
      }),
    } as unknown as SupabaseClient
    expect(await leerTorneoParaColocar(svc, 's')).toStrictEqual({ id: 'T', bracket_mode: 'single_elimination', stableford_points: null })
    expect(selects).toHaveLength(2)
    expect(mockCapture).not.toHaveBeenCalled()
  })

  it.each([
    ['timeout (57014)', { code: '57014', message: 'canceling statement due to statement timeout' }],
    ['42703 de otra columna', { code: '42703', message: 'column tournaments.hcp_calc_mode does not exist' }],
  ])('otro error, %s: devuelve error y no vuelve a leer', async (_n, error) => {
    const { svc, selects } = cliente({ data: null, error })
    expect(await leerTorneoParaColocar(svc, 's')).toBe('error')
    expect(selects).toHaveLength(1)
    expect(mockCapture).toHaveBeenCalled()
  })
})

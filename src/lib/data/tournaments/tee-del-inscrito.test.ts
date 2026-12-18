// La cancha contra la que se valida el tee de un inscrito es `canchaDeLosTeesDelTorneo` (la del gate de inicio).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockContexto = vi.fn()
vi.mock('./tabla-si-del-match', () => ({ contextoTeesDelTorneo: (...a: unknown[]) => mockContexto(...a) }))

import { validarTeeDelTorneo } from './tee-del-inscrito'
import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'

const TEE = '00000000-0000-4000-8000-0000000000aa'

function svcConTeeDe(courseId: string | null, ratings: { rating: number | null; slope: number | null } = { rating: 71.2, slope: 128 }) {
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.eq = () => q
  q.maybeSingle = async () => ({ data: courseId ? { course_id: courseId, ...ratings } : null, error: null })
  return { from: () => q } as never
}

describe('validarTeeDelTorneo — valida contra la cancha de los tees del torneo', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockContexto.mockResolvedValue({ teesDelTorneo: null, courseTees: [], cartaPorTee: new Map() })
  })

  it('un tee de la cancha del torneo es válido sin leer las cartas hermanas', async () => {
    const torneo = { course_id: 'cancha-A' }
    expect(await validarTeeDelTorneo(svcConTeeDe(canchaDeLosTeesDelTorneo(torneo)), torneo, TEE)).toBe('ok')
    expect(mockContexto).not.toHaveBeenCalled()
  })

  it('un tee de otra cancha que no es su carta hermana: otra_cancha (y la carta se busca desde la cancha del torneo)', async () => {
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-B'), { course_id: 'cancha-A' }, TEE)).toBe('otra_cancha')
    expect(mockContexto).toHaveBeenCalledWith(expect.anything(), 'cancha-A', null)
  })

  it('la carta hermana (damas) de la cancha del torneo vale', async () => {
    mockContexto.mockResolvedValue({ teesDelTorneo: null, courseTees: [], cartaPorTee: new Map([[TEE, 'cancha-A-damas']]) })
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-A-damas'), { course_id: 'cancha-A' }, TEE)).toBe('ok')
  })

  it('un tee del torneo sin rating o sin slope: sin_rating (el mismo predicado de los selectores)', async () => {
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-A', { rating: 71.2, slope: null }), { course_id: 'cancha-A' }, TEE)).toBe('sin_rating')
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-A', { rating: null, slope: 128 }), { course_id: 'cancha-A' }, TEE)).toBe('sin_rating')
  })

  it('un tee ajeno sin rating sigue siendo otra_cancha (lo ajeno manda)', async () => {
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-B', { rating: null, slope: null }), { course_id: 'cancha-A' }, TEE)).toBe('otra_cancha')
  })

  it('id que no es uuid o tee inexistente: no_existe', async () => {
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-A'), { course_id: 'cancha-A' }, 'x')).toBe('no_existe')
    expect(await validarTeeDelTorneo(svcConTeeDe(null), { course_id: 'cancha-A' }, TEE)).toBe('no_existe')
  })
})

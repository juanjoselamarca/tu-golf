// La cancha contra la que se valida el tee de un inscrito es `canchaDeLosTeesDelTorneo` (la del gate de inicio).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockContexto = vi.fn()
vi.mock('./tabla-si-del-match', () => ({ contextoTeesDelTorneo: (...a: unknown[]) => mockContexto(...a) }))

import { validarTeeDelTorneo } from './tee-del-inscrito'
import { canchaDeLosTeesDelTorneo } from '@/golf/tournament-rounds'

const TEE = '00000000-0000-4000-8000-0000000000aa'

function svcConTeeDe(courseId: string | null) {
  const q: Record<string, unknown> = {}
  q.select = () => q
  q.eq = () => q
  q.maybeSingle = async () => ({ data: courseId ? { course_id: courseId } : null, error: null })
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

  it('id que no es uuid o tee inexistente: no_existe', async () => {
    expect(await validarTeeDelTorneo(svcConTeeDe('cancha-A'), { course_id: 'cancha-A' }, 'x')).toBe('no_existe')
    expect(await validarTeeDelTorneo(svcConTeeDe(null), { course_id: 'cancha-A' }, TEE)).toBe('no_existe')
  })
})

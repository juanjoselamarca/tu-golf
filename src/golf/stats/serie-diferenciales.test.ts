import { describe, it, expect } from 'vitest'
import { serieDeDiferenciales, rangoYDelGrafico, PUNTOS_DEL_GRAFICO, type RondaParaSerie } from './serie-diferenciales'

const r = (id: string, played_at: string, diferencial: number | null, extra: Partial<RondaParaSerie> = {}): RondaParaSerie => ({
  id, played_at, diferencial, slope_rating: 130, course_rating: 72, total_gross: 85, holes_played: 18, ...extra,
})

describe('serieDeDiferenciales', () => {
  it('orden cronológico, solo rondas que cuentan para el índice', () => {
    const s = serieDeDiferenciales([
      r('c', '2026-12-03', 14),
      r('a', '2026-12-01', 12),
      r('x1', '2026-12-02', 40, { excluded_from_handicap: true }),
      r('x2', '2026-12-02', 40, { total_gross: 40 }),
      r('x3', '2026-12-02', 40, { slope_rating: null }),
      r('x4', '2026-12-02', null),
      r('b', '2026-12-02', 13),
    ])
    expect(s?.map(p => p.id)).toEqual(['a', 'b', 'c'])
    expect(s?.[0]).toEqual({ id: 'a', played_at: '2026-12-01', diferencial: 12 })
  })

  it('0, 1 o 2 rondas que cuentan → null (se dice con texto)', () => {
    expect(serieDeDiferenciales([])).toBeNull()
    expect(serieDeDiferenciales([r('a', '2026-12-01', 12)])).toBeNull()
    expect(serieDeDiferenciales([r('a', '2026-12-01', 12), r('b', '2026-12-02', 13), r('x', '2026-12-03', 9, { excluded_from_handicap: true })])).toBeNull()
  })

  it('se queda con las últimas PUNTOS_DEL_GRAFICO', () => {
    const muchas = Array.from({ length: 20 }, (_, i) => r(`r${String(i).padStart(2, '0')}`, `2026-11-${String(i + 1).padStart(2, '0')}`, 10 + i))
    const s = serieDeDiferenciales(muchas)
    expect(s).toHaveLength(PUNTOS_DEL_GRAFICO)
    expect(s?.[0].id).toBe('r08')
    expect(s?.at(-1)?.id).toBe('r19')
  })
})

describe('rangoYDelGrafico', () => {
  it('múltiplos de 5 que incluyen el índice de referencia', () => {
    expect(rangoYDelGrafico([12.3, 14.8, 16.1], 9.4)).toEqual({ min: 5, max: 20 })
    expect(rangoYDelGrafico([12.3, 14.8], 22)).toEqual({ min: 10, max: 25 })
  })

  it('sin referencia, solo los datos; un valor exacto en múltiplo no deja rango vacío', () => {
    expect(rangoYDelGrafico([11, 13])).toEqual({ min: 10, max: 15 })
    expect(rangoYDelGrafico([10, 10], 10)).toEqual({ min: 10, max: 15 })
  })

  it('diferenciales plus (negativos) y vacío', () => {
    expect(rangoYDelGrafico([-1.2, 2], 0.5)).toEqual({ min: -5, max: 5 })
    expect(rangoYDelGrafico([-0.0], null)).toEqual({ min: 0, max: 5 })
    expect(rangoYDelGrafico([], null)).toBeNull()
  })
})

import { describe, it, expect } from 'vitest'
import { calcularTendencia, edadDeRondaQueCuenta } from './tendencia-diferencial'
import { serieDeDiferenciales, rangoYDelGrafico, PUNTOS_DEL_GRAFICO, type RondaParaSerie } from './serie-diferenciales'

const r = (id: string, played_at: string, diferencial: number | null, extra: Partial<RondaParaSerie> = {}): RondaParaSerie => ({
  id, played_at, diferencial, slope_rating: 130, course_rating: 72, total_gross: 85, holes_played: 18, ...extra,
})

// Reloj fijo: el gráfico descarta fechas futuras, así que los tests no dependen del día en que corren.
const AHORA = Date.parse('2026-12-09T15:00:00Z')
const serie = (rs: RondaParaSerie[], puntos: number = PUNTOS_DEL_GRAFICO) => serieDeDiferenciales(rs, puntos, AHORA)

describe('serieDeDiferenciales', () => {
  it('orden cronológico, solo rondas que cuentan para el índice', () => {
    const s = serie([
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
    expect(serie([])).toBeNull()
    expect(serie([r('a', '2026-12-01', 12)])).toBeNull()
    expect(serie([r('a', '2026-12-01', 12), r('b', '2026-12-02', 13), r('x', '2026-12-03', 9, { excluded_from_handicap: true })])).toBeNull()
  })

  it('se queda con las últimas PUNTOS_DEL_GRAFICO', () => {
    const muchas = Array.from({ length: 20 }, (_, i) => r(`r${String(i).padStart(2, '0')}`, `2026-11-${String(i + 1).padStart(2, '0')}`, 10 + i))
    const s = serie(muchas)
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

describe('serieDeDiferenciales — bordes', () => {
  const tres = [r('a', '2026-12-01', 12), r('b', '2026-12-02', 13), r('c', '2026-12-03', 14)]

  it('puntos <= 0 → null (slice(-0) devolvía toda la serie)', () => {
    expect(serie(tres, 0)).toBeNull()
    expect(serie(tres, 0.5)).toBeNull()
    expect(serie(tres, 3.9)?.map(p => p.id)).toEqual(['a', 'b', 'c'])
    expect(serie(tres, -3)).toBeNull()
    expect(serie(tres, Number.NaN)).toBeNull()
  })

  it('descarta fechas futuras igual que la tendencia (hoy y mañana UTC cuentan)', () => {
    const conFuturas = [...tres, r('hoy', '2026-12-09', 11), r('futura', '2026-12-20', 30)]
    expect(serie(conFuturas)?.map(p => p.id)).toEqual(['a', 'b', 'c', 'hoy'])
    expect(edadDeRondaQueCuenta(r('futura', '2026-12-20', 30), AHORA)).toBeNull()
    expect(edadDeRondaQueCuenta(r('mañana', '2026-12-10', 30), AHORA)).not.toBeNull()
  })

  it('serie y tendencia leen el mismo predicado: una ronda futura no mueve ninguna de las dos', () => {
    const base = [
      ...['11-25', '11-28', '12-01'].map((d, i) => r(`n${i}`, `2026-${d}`, 10)),
      ...['10-20', '10-25', '10-30'].map((d, i) => r(`v${i}`, `2026-${d}`, 15)),
    ]
    const futura = r('f', '2027-01-15', 60)
    expect(calcularTendencia([...base, futura], AHORA)).toEqual(calcularTendencia(base, AHORA))
    expect(serie([...base, futura])).toEqual(serie(base))
  })
})

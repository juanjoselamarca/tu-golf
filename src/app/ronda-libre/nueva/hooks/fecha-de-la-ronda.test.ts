import { describe, expect, it } from 'vitest'
import { fechaLocal, fechasElegibles, nombreDelDia, textoDeLaFecha } from './fecha-de-la-ronda'

// 30-dic-2026 a las 23:30 hora local: en UTC ya es 31 y `toISOString` daba el día equivocado.
const hoy = new Date(2026, 11, 30, 23, 30)

describe('fecha de la ronda', () => {
  it('usa el día local, no el de UTC', () => {
    expect(fechaLocal(hoy)).toBe('2026-12-30')
  })

  it('ofrece de mañana a una semana atrás, cruzando el año', () => {
    const f = fechasElegibles(hoy)
    expect(f).toHaveLength(9)
    expect(f[0]).toBe('2026-12-31')
    expect(f[1]).toBe('2026-12-30')
    expect(f[8]).toBe('2026-12-23')
    expect(fechasElegibles(new Date(2027, 0, 1))[0]).toBe('2027-01-02')
  })

  it('nombra los días cercanos y los demás con fecha', () => {
    expect(nombreDelDia('2026-12-30', hoy)).toBe('Hoy')
    expect(nombreDelDia('2026-12-29', hoy)).toBe('Ayer')
    expect(nombreDelDia('2026-12-31', hoy)).toBe('Mañana')
    expect(nombreDelDia('2026-12-28', hoy)).toBe('lun 28 dic')
  })

  it('la línea dice si se juega o se jugó', () => {
    expect(textoDeLaFecha('2026-12-30', hoy)).toBe('Se juega hoy')
    expect(textoDeLaFecha('2026-12-31', hoy)).toBe('Se juega mañana')
    expect(textoDeLaFecha('2026-12-29', hoy)).toBe('Se jugó ayer')
    expect(textoDeLaFecha('2026-12-28', hoy)).toBe('Se jugó el lun 28 dic')
  })
})

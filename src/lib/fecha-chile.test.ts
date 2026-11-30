import { describe, it, expect } from 'vitest'
import { horaDeSalidaEnChile } from './fecha-chile'

describe('horaDeSalidaEnChile', () => {
  it('muestra la hora de Chile aunque el instante venga en UTC (verano: UTC−3)', () => {
    expect(horaDeSalidaEnChile('2026-12-10T14:30:00Z')).toBe('11:30')
  })
  it('sin hora o con una inválida → null', () => {
    expect(horaDeSalidaEnChile(null)).toBeNull()
    expect(horaDeSalidaEnChile('no-es-fecha')).toBeNull()
  })
})

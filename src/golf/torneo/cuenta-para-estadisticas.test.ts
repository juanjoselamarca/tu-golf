import { describe, it, expect } from 'vitest'
import { torneoCuentaParaEstadisticas } from './cuenta-para-estadisticas'

describe('torneoCuentaParaEstadisticas', () => {
  it('solo un torneo con afecta_estadisticas = true cuenta para el historial y el índice', () => {
    expect(torneoCuentaParaEstadisticas({ afecta_estadisticas: true })).toBe(true)
    expect(torneoCuentaParaEstadisticas({ afecta_estadisticas: false })).toBe(false)
    expect(torneoCuentaParaEstadisticas({ afecta_estadisticas: null })).toBe(false)
    expect(torneoCuentaParaEstadisticas({})).toBe(false)
    expect(torneoCuentaParaEstadisticas(null)).toBe(false)
  })
})

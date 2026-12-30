import { describe, it, expect } from 'vitest'
import { indiceFueraDeLaRonda } from './hcp-a-mano'

describe('indiceFueraDeLaRonda — el HCP a mano vale solo para su ronda', () => {
  it('sin HCP a mano: el índice de la fila (también en una base sin las columnas)', () => {
    expect(indiceFueraDeLaRonda({ handicap: 12.4 })).toBe(12.4)
    expect(indiceFueraDeLaRonda({ handicap: '12.4', hcp_a_mano: null, indice_propio: null })).toBe(12.4)
    expect(indiceFueraDeLaRonda({ handicap: null })).toBeNull()
  })

  it('con HCP a mano: el índice propio, nunca el que dio el HCP escrito', () => {
    expect(indiceFueraDeLaRonda({ handicap: 9.3, hcp_a_mano: 11, indice_propio: 15.2 })).toBe(15.2)
    expect(indiceFueraDeLaRonda({ handicap: '9.3', hcp_a_mano: '11', indice_propio: '15.2' })).toBe(15.2)
  })

  it('con HCP a mano y sin índice propio: sin índice (no se recuerda el del HCP escrito)', () => {
    expect(indiceFueraDeLaRonda({ handicap: 9.3, hcp_a_mano: 11, indice_propio: null })).toBeNull()
  })

  it('un HCP a mano de 0 (scratch) también cuenta como escrito', () => {
    expect(indiceFueraDeLaRonda({ handicap: 0.4, hcp_a_mano: 0, indice_propio: 3.1 })).toBe(3.1)
  })
})

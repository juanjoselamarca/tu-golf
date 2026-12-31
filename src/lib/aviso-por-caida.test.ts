import { describe, it, expect } from 'vitest'
import { avisoPorCaida } from './aviso-por-caida'

describe('avisoPorCaida', () => {
  it('avisa una vez por clave hasta que una lectura buena la rearma', () => {
    const aviso = avisoPorCaida()
    expect(aviso.primeraVez('a')).toBe(true)
    expect(aviso.primeraVez('a')).toBe(false)
    expect(aviso.primeraVez('b'), 'otra clave avisa aparte').toBe(true)
    aviso.rearmar('a')
    expect(aviso.primeraVez('a')).toBe(true)
  })

  it('cada instancia lleva su propia cuenta', () => {
    const uno = avisoPorCaida()
    const dos = avisoPorCaida()
    expect(uno.primeraVez('a')).toBe(true)
    expect(dos.primeraVez('a')).toBe(true)
  })

  it('con el tope de claves lleno se vacía y vuelve a avisar (no crece sin fin)', () => {
    const aviso = avisoPorCaida()
    for (let i = 0; i < 1000; i++) aviso.primeraVez(`k${i}`)
    expect(aviso.primeraVez('k0')).toBe(false)
    expect(aviso.primeraVez('nueva')).toBe(true)
    expect(aviso.primeraVez('k0'), 'tras vaciarse').toBe(true)
  })
})

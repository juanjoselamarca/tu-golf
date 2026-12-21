import { describe, it, expect } from 'vitest'
import { armadoMostrado, esArmadoMasViejo } from './frescura-en-vivo'

describe('frescura del en vivo (Fable LB-I, punto 4): nunca hacia atrás', () => {
  it('más viejo que lo mostrado: se descarta; igual o más nuevo: se aplica', () => {
    expect(esArmadoMasViejo(2000, 1999)).toBe(true)
    expect(esArmadoMasViejo(2000, 2000)).toBe(false)
    expect(esArmadoMasViejo(2000, 2001)).toBe(false)
  })
  it('sin armadoEn en cualquiera de los dos: se acepta (respuestas de antes del campo)', () => {
    expect(esArmadoMasViejo(2000, undefined)).toBe(false)
    expect(esArmadoMasViejo(null, 1000)).toBe(false)
    expect(esArmadoMasViejo(undefined, undefined)).toBe(false)
  })
  it('lo mostrado es monótono: nunca baja, y una respuesta sin campo no lo borra', () => {
    expect(armadoMostrado(2000, 3000)).toBe(3000)
    expect(armadoMostrado(3000, 2000)).toBe(3000)
    expect(armadoMostrado(3000, undefined)).toBe(3000)
    expect(armadoMostrado(null, 1000)).toBe(1000)
    expect(armadoMostrado(null, undefined)).toBeNull()
  })
})

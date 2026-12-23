// La decisión del comité de un cruce sin ganador (`decisionDelComite`) y lo que el servidor exige de ella
// (`decisionCalzaConElCruce`): nunca se guarda un retiro que no pasó, ni 'comite' cuando alguien sí se retiró.
import { describe, expect, it } from 'vitest'
import { DECISIONES_DEL_COMITE, DECISIONES_DEL_CRUCE, decisionCalzaConElCruce, decisionDelComite, decisionPorRetiro, adjudicacionAutomaticaEnContra } from './llave'

describe('decisionDelComite', () => {
  it('AS al último hoyo → desempate, con o sin retirado', () => {
    expect(decisionDelComite({ empateAlUltimoHoyo: true, conRetirado: false, sinJuego: false })).toBe('desempate')
    expect(decisionDelComite({ empateAlUltimoHoyo: true, conRetirado: true, sinJuego: false })).toBe('desempate')
  })
  it('sin nadie fuera → comite, con o sin hoyos jugados', () => {
    expect(decisionDelComite({ empateAlUltimoHoyo: false, conRetirado: false, sinJuego: false })).toBe('comite')
    expect(decisionDelComite({ empateAlUltimoHoyo: false, conRetirado: false, sinJuego: true })).toBe('comite')
  })
  it('con un retirado real → walkover sin hoyos jugados, retiro con juego', () => {
    expect(decisionDelComite({ empateAlUltimoHoyo: false, conRetirado: true, sinJuego: true })).toBe('walkover')
    expect(decisionDelComite({ empateAlUltimoHoyo: false, conRetirado: true, sinJuego: false })).toBe('retiro')
  })
})

describe('decisionCalzaConElCruce', () => {
  it('walkover y retiro exigen a alguien fuera; comite, a nadie; el desempate lo valida la tarjeta', () => {
    expect(decisionCalzaConElCruce('walkover', true)).toBe(true)
    expect(decisionCalzaConElCruce('retiro', true)).toBe(true)
    expect(decisionCalzaConElCruce('walkover', false)).toBe(false)
    expect(decisionCalzaConElCruce('retiro', false)).toBe(false)
    expect(decisionCalzaConElCruce('comite', false)).toBe(true)
    expect(decisionCalzaConElCruce('comite', true)).toBe(false)
    expect(decisionCalzaConElCruce('desempate', true)).toBe(true)
    expect(decisionCalzaConElCruce('desempate', false)).toBe(true)
  })
  it('lo que decide el panel siempre calza', () => {
    for (const empateAlUltimoHoyo of [true, false]) for (const conRetirado of [true, false]) for (const sinJuego of [true, false]) {
      expect(decisionCalzaConElCruce(decisionDelComite({ empateAlUltimoHoyo, conRetirado, sinJuego }), conRetirado)).toBe(true)
    }
  })
})

describe('comite en las listas', () => {
  it('es decisión del cruce y del comité; no es de retiro ni adjudicación automática', () => {
    expect(DECISIONES_DEL_CRUCE).toContain('comite')
    expect(DECISIONES_DEL_COMITE).toContain('comite')
    expect(decisionPorRetiro('comite')).toBe(false)
    expect(adjudicacionAutomaticaEnContra({ decision: 'comite', decidido_por: null, ganador_player_id: 'b' }, 'a')).toBe(false)
  })
})

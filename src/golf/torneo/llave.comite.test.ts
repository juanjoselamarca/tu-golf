// La decisión del comité de un cruce sin ganador (`decisionDelComite`) y lo que el servidor exige de ella
// (`decisionCalzaConElCruce`): nunca se guarda un retiro que no pasó, ni 'comite' cuando alguien sí se retiró o la
// tarjeta no cerró sin terminar.
import { describe, expect, it } from 'vitest'
import { DECISIONES_DEL_COMITE, DECISIONES_DEL_CRUCE, decisionAtadaALaTarjeta, decisionCalzaConElCruce, decisionDelComite, decisionSobreLaTarjeta, decisionPorRetiro, decisionTrabaReabrirLaTarjeta, adjudicacionAutomaticaEnContra } from './llave'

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
  const sinTerminar = { estado: 'sin_terminar' } as const
  const empate = { estado: 'empate' } as const
  const ganado = { estado: 'ganado', ganador: 'a' } as const

  it('walkover y retiro exigen a alguien fuera, sin mirar la tarjeta', () => {
    for (const d of ['walkover', 'retiro'] as const) {
      expect(decisionCalzaConElCruce(d, { conRetirado: true })).toBe(true)
      expect(decisionCalzaConElCruce(d, { conRetirado: true, tarjeta: ganado })).toBe(true)
      expect(decisionCalzaConElCruce(d, { conRetirado: false })).toBe(false)
      expect(decisionCalzaConElCruce(d, { conRetirado: false, tarjeta: sinTerminar })).toBe(false)
    }
  })
  it('comite: nadie fuera y la tarjeta cerró sin terminar', () => {
    expect(decisionCalzaConElCruce('comite', { conRetirado: false, tarjeta: sinTerminar })).toBe(true)
    expect(decisionCalzaConElCruce('comite', { conRetirado: true, tarjeta: sinTerminar })).toBe(false)
  })
  it('comite no calza si la tarjeta ya da un resultado, si no da nada o si no se leyó', () => {
    for (const tarjeta of [ganado, empate, null, undefined]) {
      expect(decisionCalzaConElCruce('comite', { conRetirado: false, tarjeta })).toBe(false)
    }
  })
  it('desempate: la tarjeta da AS al último hoyo, con o sin retirado', () => {
    expect(decisionCalzaConElCruce('desempate', { conRetirado: false, tarjeta: empate })).toBe(true)
    expect(decisionCalzaConElCruce('desempate', { conRetirado: true, tarjeta: empate })).toBe(true)
    for (const tarjeta of [ganado, sinTerminar, null, undefined]) {
      expect(decisionCalzaConElCruce('desempate', { conRetirado: false, tarjeta })).toBe(false)
    }
  })
  it('lo que decide el panel calza con la tarjeta que lo llevó a decidir', () => {
    // El panel ofrece «Decidir» con la tarjeta cerrada sin ganador (AS o sin terminar) o con alguien fuera.
    for (const empateAlUltimoHoyo of [true, false]) for (const conRetirado of [true, false]) for (const sinJuego of [true, false]) {
      const tarjeta = empateAlUltimoHoyo ? empate : sinTerminar
      expect(decisionCalzaConElCruce(decisionDelComite({ empateAlUltimoHoyo, conRetirado, sinJuego }), { conRetirado, tarjeta })).toBe(true)
    }
  })
})

describe('decisionSobreLaTarjeta', () => {
  it('jugado, desempate y comite dependen de la tarjeta; solo jugado y desempate se deshacen al reabrirla', () => {
    for (const d of ['jugado', 'desempate', 'comite']) expect(decisionSobreLaTarjeta(d)).toBe(true)
    for (const d of ['bye', 'walkover', 'retiro', null, undefined]) expect(decisionSobreLaTarjeta(d)).toBe(false)
    expect(decisionAtadaALaTarjeta('comite')).toBe(false)
  })
})

describe('decisionTrabaReabrirLaTarjeta', () => {
  it('solo comite traba «Reabrir tarjeta»: las atadas se deshacen y walkover/retiro no miran la tarjeta', () => {
    expect(decisionTrabaReabrirLaTarjeta('comite')).toBe(true)
    for (const d of ['jugado', 'desempate', 'bye', 'walkover', 'retiro', null, undefined]) expect(decisionTrabaReabrirLaTarjeta(d)).toBe(false)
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

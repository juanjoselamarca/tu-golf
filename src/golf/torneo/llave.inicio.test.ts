/**
 * La llave antes de iniciar: orden manual (D2), filas de ida y vuelta y el chequeo de inicio con los grupos de ronda 1.
 */
import { describe, it, expect } from 'vitest'
import {
  armarLlave, filasDeLaLlave, jugadoresConBye, llaveDesdeFilas, motivoDeLaLlaveParaIniciar, motivoDelOrdenManual,
  MOTIVO_LLAVE_INCONSISTENTE, MOTIVO_LLAVE_SIN_ARMAR, type CruceConGrupo, type GrupoDeLaLlave,
} from './llave'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `j${i + 1}`)
const aprobadosDe = (n: number) => ids(n).map((id, i) => ({ id, nombre: `Jugador ${i + 1}` }))

/** La llave de `n` armada como la deja el armado: cada match de ronda 1 con su grupo `g<posicion>`. */
function armada(n: number): { cruces: CruceConGrupo[]; grupos: GrupoDeLaLlave[] } {
  const filas = filasDeLaLlave(armarLlave(ids(n)))
  const grupos: GrupoDeLaLlave[] = []
  const cruces = filas.map((f) => {
    const juega = f.ronda === 1 && f.a != null && f.b != null
    if (juega) grupos.push({ id: `g${f.posicion}`, nombre: `Match ${grupos.length + 1}`, jugadores: [f.a!, f.b!] })
    return { ...f, groupId: juega ? `g${f.posicion}` : null }
  })
  return { cruces, grupos }
}

describe('filasDeLaLlave', () => {
  it('es el inverso de llaveDesdeFilas', () => {
    for (const n of [2, 3, 5, 8, 17, 64]) {
      const llave = armarLlave(ids(n))
      expect(llaveDesdeFilas(filasDeLaLlave(llave))).toEqual(llave)
    }
  })
})

describe('motivoDelOrdenManual', () => {
  const aprobados = ids(5)
  it('un orden con cada aprobado una vez sirve', () => {
    expect(motivoDelOrdenManual(aprobados, ['j3', 'j1', 'j5', 'j2', 'j4'])).toBeNull()
  })
  it('un id repetido se rechaza', () => {
    expect(motivoDelOrdenManual(aprobados, ['j1', 'j2', 'j3', 'j4', 'j4'])).toMatch(/repite/)
  })
  it('un id ajeno se rechaza (aunque estén todos los demás)', () => {
    expect(motivoDelOrdenManual(aprobados, ['j1', 'j2', 'j3', 'j4', 'j5', 'otro'])).toMatch(/no es un jugador aprobado/)
    expect(motivoDelOrdenManual(aprobados, ['j1', 'j2', 'j3', 'j4', 'otro'])).toMatch(/no es un jugador aprobado/)
  })
  it('un aprobado que falta se rechaza', () => {
    expect(motivoDelOrdenManual(aprobados, ['j1', 'j2', 'j3', 'j4'])).toBe('Al orden de la llave le falta 1 jugador aprobado.')
    expect(motivoDelOrdenManual(aprobados, ['j1', 'j2'])).toMatch(/faltan 3 jugadores/)
  })
})

describe('jugadoresConBye', () => {
  it('5 jugadores en un cuadro de 8: las siembras 1, 2 y 3 tienen bye', () => {
    expect([...jugadoresConBye(filasDeLaLlave(armarLlave(ids(5))))].sort()).toEqual(['j1', 'j2', 'j3'])
  })
  it('una llave completa no tiene byes', () => {
    expect(jugadoresConBye(filasDeLaLlave(armarLlave(ids(8)))).size).toBe(0)
  })
})

describe('motivoDeLaLlaveParaIniciar', () => {
  it('la llave recién armada con sus grupos deja iniciar (también con byes)', () => {
    for (const n of [2, 3, 5, 8, 13]) {
      const { cruces, grupos } = armada(n)
      expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(n), grupos)).toBeNull()
    }
  })

  it('sin cruces: falta armarla', () => {
    expect(motivoDeLaLlaveParaIniciar([], aprobadosDe(4), [])).toBe(MOTIVO_LLAVE_SIN_ARMAR)
  })

  it('con menos de 2 o más de 64 aprobados, el motivo de la llave', () => {
    expect(motivoDeLaLlaveParaIniciar([], aprobadosDe(1), [])).toMatch(/al menos 2/)
    expect(motivoDeLaLlaveParaIniciar([], aprobadosDe(65), [])).toMatch(/hasta 64/)
  })

  it('una llave a la que le falta un cruce queda bloqueada', () => {
    const { cruces, grupos } = armada(8)
    expect(motivoDeLaLlaveParaIniciar(cruces.slice(1), aprobadosDe(8), grupos)).toBe(MOTIVO_LLAVE_INCONSISTENTE)
  })

  it('un resultado antes de iniciar (que no es bye) queda bloqueado', () => {
    const { cruces, grupos } = armada(4)
    const conResultado = cruces.map((c) => (c.ronda === 1 && c.posicion === 0 ? { ...c, ganador: c.a, decision: 'walkover' } : c))
    expect(motivoDeLaLlaveParaIniciar(conResultado, aprobadosDe(4), grupos)).toBe(MOTIVO_LLAVE_INCONSISTENTE)
  })

  it('un bye en el lugar equivocado (cuadro que no sale de la siembra) queda bloqueado', () => {
    const { cruces, grupos } = armada(4)
    // Se cambian las siembras del primer cruce: la fila sigue siendo válida, pero ya no es el cuadro de esa siembra.
    const cambiada = cruces.map((c) => (c.ronda === 1 && c.posicion === 0 ? { ...c, siembraA: c.siembraB, siembraB: c.siembraA } : c))
    expect(motivoDeLaLlaveParaIniciar(cambiada, aprobadosDe(4), grupos)).toBe(MOTIVO_LLAVE_INCONSISTENTE)
  })

  it('un aprobado que no está en la llave la bloquea con su nombre', () => {
    const { cruces, grupos } = armada(4)
    expect(motivoDeLaLlaveParaIniciar(cruces, [...aprobadosDe(4), { id: 'j9', nombre: 'Jugador 9' }], grupos))
      .toBe('Jugador 9 no está en la llave. Vuelve a armarla.')
  })

  it('alguien de la llave que ya no está aprobado la bloquea', () => {
    const { cruces, grupos } = armada(4)
    expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(3), grupos.map((g) => ({ ...g, jugadores: g.jugadores.filter((j) => j !== 'j4') }))))
      .toMatch(/ya no están aprobados/)
  })

  it('un match sin grupo, con un tercero o con uno menos queda bloqueado', () => {
    const { cruces, grupos } = armada(4)
    const sinGrupo = cruces.map((c) => (c.groupId === 'g0' ? { ...c, groupId: null } : c))
    expect(motivoDeLaLlaveParaIniciar(sinGrupo, aprobadosDe(4), grupos)).toMatch(/no tiene su grupo con los dos/)
    const conTercero = grupos.map((g) => (g.id === 'g0' ? { ...g, jugadores: [...g.jugadores, 'j2'] } : g))
    expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(4), conTercero)).toMatch(/no tiene su grupo con los dos/)
    const conUno = grupos.map((g) => (g.id === 'g0' ? { ...g, jugadores: g.jugadores.slice(0, 1) } : g))
    expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(4), conUno)).toMatch(/no tiene su grupo con los dos/)
  })

  it('los dos matches con los jugadores cruzados entre sí quedan bloqueados', () => {
    const { cruces, grupos } = armada(4)
    // g0 = 1 vs 4 y g1 = 2 vs 3 en la llave; en los grupos, 1 vs 2 y 4 vs 3.
    const cruzados = [{ ...grupos[0], jugadores: ['j1', 'j2'] }, { ...grupos[1], jugadores: ['j4', 'j3'] }]
    expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(4), cruzados)).toMatch(/no tiene su grupo con los dos/)
  })

  it('un grupo con jugadores que no es de la llave la bloquea; uno vacío no', () => {
    const { cruces, grupos } = armada(5)
    expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(5), [...grupos, { id: 'x', nombre: 'Grupo 9', jugadores: ['j1'] }]))
      .toBe('"Grupo 9" no es un match de la llave. Vuelve a armar la llave.')
    expect(motivoDeLaLlaveParaIniciar(cruces, aprobadosDe(5), [...grupos, { id: 'x', nombre: 'Grupo 9', jugadores: [] }])).toBeNull()
  })
})

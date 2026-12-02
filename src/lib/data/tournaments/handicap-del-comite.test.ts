// Hándicap de pareja que escribe el comité (LB Open, Padre-Hijo 10-dic-2026). El comité escribe el número de 18 hoyos
// (el que se ve en toda la app); en la ronda de 9 juega el que corresponde a la dificultad de esos 9 hoyos, nunca la
// mitad (Juanjo, 02-dic). Cancha real: Los Leones, tee azul 75.1/142, ida 37.8/137, vuelta 37.3/147, par 71 (36/35).
import { describe, it, expect } from 'vitest'
import { handicapsDeEquipoDelComite, handicapsDeEquipoDelGrupo, type ContextoHcpDeEquipos } from './teamRounds'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import {
  CATALOGO_LEONES,
  CTX_LEONES,
  JUEGO_PAREJA_9_24_POR_LA_IDA,
  JUEGO_PAREJA_9_24_POR_LA_VUELTA,
} from './__fixtures__/padre-hijo-por-el-10'

const jugador = (indice: number | null) => ({ handicap_at_registration: indice, tee_id: 'azul' })
const porLaVuelta: ContextoHcpDeEquipos = {
  ctx: CTX_LEONES, holeCount: 9, parDe18Hoyos: 71, parTotal: parDeLaRondaDelTorneo(CATALOGO_LEONES, 9, 71, 10), hoyoInicio: 10,
}
const porLaIda: ContextoHcpDeEquipos = { ...porLaVuelta, parTotal: parDeLaRondaDelTorneo(CATALOGO_LEONES, 9, 71), hoyoInicio: 1 }
const pareja = [jugador(9), jugador(24)]
const delComite = (comite: number, contexto: ContextoHcpDeEquipos, members = pareja) =>
  handicapsDeEquipoDelComite({ comite, formato: 'scramble', members, handicap: null, contexto })

describe('handicapsDeEquipoDelComite — el número de 18 llevado a los 9 hoyos que se juegan', () => {
  it('si el comité confirma el calculado (11), juega exactamente lo calculado: 6 por la vuelta y 5 por la ida', () => {
    expect(handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: null, contexto: porLaVuelta }).completo).toBe(11)
    expect(delComite(11, porLaVuelta)).toEqual({ completo: 11, juego: JUEGO_PAREJA_9_24_POR_LA_VUELTA })
    // Por la ida, la mitad de 11 (5,5) redondeada daría 6: la dificultad de la ida da 5.
    expect(delComite(11, porLaIda)).toEqual({ completo: 11, juego: JUEGO_PAREJA_9_24_POR_LA_IDA })
  })

  it('no es la mitad: 36 por la vuelta (147 de slope, más difícil que el 142 de la cancha) juega 19, no 18', () => {
    // Equipo continuo por la vuelta: 5,54 + (36 − 10,53) × (147/2) / 142 = 18,72 → 19.
    expect(delComite(36, porLaVuelta)).toEqual({ completo: 36, juego: 19 })
    // Por la ida (137, más fácil): 4,99 + 25,47 × (137/2) / 142 = 17,28 → 17.
    expect(delComite(36, porLaIda)).toEqual({ completo: 36, juego: 17 })
  })

  it('el número del comité manda: con el mismo tee, los índices de la pareja no cambian el de juego', () => {
    for (const comite of [0, 7, 11, 20, 36]) {
      const base = delComite(comite, porLaVuelta)
      expect(delComite(comite, porLaVuelta, [jugador(5), jugador(30)])).toEqual(base)
      expect(delComite(comite, porLaVuelta, [jugador(null), jugador(null)])).toEqual(base)
    }
  })

  it('crece con el número del comité y nunca baja de 0 en una pareja scratch', () => {
    const juegos = Array.from({ length: 37 }, (_, c) => delComite(c, porLaVuelta).juego as number)
    for (let c = 1; c < juegos.length; c++) expect(juegos[c]).toBeGreaterThanOrEqual(juegos[c - 1])
    expect(juegos[0]).toBe(0)
  })

  it('18 hoyos: juega el número del comité tal cual', () => {
    const de18: ContextoHcpDeEquipos = { ...porLaIda, holeCount: 18, parTotal: 71 }
    expect(delComite(14, de18)).toEqual({ completo: 14, juego: 14 })
  })

  it('modo raw: sin de juego (el motor lo lleva a los hoyos como al calculado de ese modo)', () => {
    const raw: ContextoHcpDeEquipos = { ...porLaVuelta, ctx: { ...CTX_LEONES, mode: 'raw' } }
    expect(delComite(14, raw)).toEqual({ completo: 14, juego: null })
  })

  it('configuración que no calcula el equipo (personalizado de otro largo): sin hándicap, el inicio no arma', () => {
    expect(
      handicapsDeEquipoDelComite({
        comite: 7, formato: 'scramble', members: pareja, handicap: { modo: 'personalizado', porcentajes: [30, 20, 10] }, contexto: porLaVuelta,
      }),
    ).toEqual({ completo: null, juego: null })
  })

  it('foursome: la misma conversión con el 50 % de la suma', () => {
    const calc = handicapsDeEquipoDelGrupo({ formato: 'foursome', members: pareja, handicap: null, contexto: porLaVuelta })
    expect(handicapsDeEquipoDelComite({ comite: calc.completo as number, formato: 'foursome', members: pareja, handicap: null, contexto: porLaVuelta }))
      .toEqual(calc)
  })
})

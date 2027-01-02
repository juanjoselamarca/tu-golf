import { describe, it, expect } from 'vitest'
import type { LegacyHcpContext } from '@/golf/leaderboard/types'
import { handicapsDeEquipoDelGrupo, isProducerTeamFormat } from './teamRounds'

describe('isProducerTeamFormat', () => {
  it('scramble, foursome y best_ball → true', () => {
    expect(isProducerTeamFormat('scramble')).toBe(true)
    expect(isProducerTeamFormat('foursome')).toBe(true)
    expect(isProducerTeamFormat('best_ball')).toBe(true)
  })

  it('formatos individuales y vacíos → false', () => {
    expect(isProducerTeamFormat('stroke_play')).toBe(false)
    expect(isProducerTeamFormat(undefined)).toBe(false)
    expect(isProducerTeamFormat(null)).toBe(false)
  })
})

// Ejemplo D1 del plan: índices 10 / 20, tee Blancas slope 125 · CR 71, cancha par 71.
// 18 hoyos: CH 11,062 / 22,124 → 35 % + 15 % = 7,19 → 7.
// 9 hoyos (par 36, CR de 9 = 35,5): CH9 5,031 / 10,562 → 3,345 → 3 (partir el 7 daba 4).
const blancas = { id: 't1', nombre: 'Blancas', rating: 71, slope: 125, yardaje_total: 6200 }
const ctxWhs: LegacyHcpContext = {
  mode: 'whs',
  tees: 'Blancas',
  course: { par_total: 71, slope_rating: 125, course_rating: 71 },
  courseTees: [blancas],
  hcpPct: 100, escala: { hoyos: 18 },
}
const jugador = (indice: number | null) => ({ handicap_at_registration: indice, tee_id: null })
const pareja = [jugador(10), jugador(20)]

describe('handicapsDeEquipoDelGrupo', () => {
  it('trío dentro de un scramble de parejas (Juanjo 18-dic): 30/20/10 por los 3 jugadores reales, no el 35/15 de la pareja', () => {
    // CH 11,062 / 22,124 / 33,186 → 30 % + 20 % + 10 % = 3,319 + 4,425 + 3,319 = 11,062 → 11 (Apéndice C, equipo de 3).
    const trio = [jugador(30), jugador(10), jugador(20)]
    const contexto = { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 as const }
    expect(handicapsDeEquipoDelGrupo({ formato: 'scramble', members: trio, handicap: { modo: 'oficial' }, contexto })).toEqual({ completo: 11, juego: 11 })
    // Con % personalizados de pareja no hay asignación de 3: sin número (el trío juega con su HCP a mano).
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'scramble', members: trio, handicap: { modo: 'personalizado', porcentajes: [40, 10] }, contexto }),
    ).toEqual({ completo: null, juego: null })
  })

  it('scramble 18 hoyos WHS: completo y de juego son el mismo (7)', () => {
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: null, contexto: { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 } }),
    ).toEqual({ completo: 7, juego: 7 })
  })

  it('scramble 9 hoyos WHS (copa de 9 del LB Open, excepción Juanjo 8-dic): se muestra el de juego, 3 con los ratings de 9', () => {
    // Antes se mostraba el completo de 18 (7) y se jugaba 3: el scorer mostraba un número y repartía otro.
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: { modo: 'oficial' }, contexto: { ctx: ctxWhs, parTotal: 36, holeCount: 9, parDe18Hoyos: 71, hoyoInicio: 1 } }),
    ).toEqual({ completo: 3, juego: 3 })
  })

  it('copa de 9 sin WHS (raw/legacy): sin número, nunca el de 18 bajo el rótulo de 9 (revisión #1024 P1-A)', () => {
    for (const mode of ['raw', 'legacy'] as const) {
      expect(
        handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: null, contexto: { ctx: { ...ctxWhs, mode }, parTotal: 36, holeCount: 9, parDe18Hoyos: 71, hoyoInicio: 1 } }),
      ).toEqual({ completo: null, juego: null })
    }
  })

  it('9 hoyos: el par de 18 ya no mueve lo que se muestra (es el de los 9 que se juegan)', () => {
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: null, contexto: { ctx: ctxWhs, parTotal: 36, holeCount: 9, parDe18Hoyos: 73, hoyoInicio: 1 } }),
    ).toEqual({ completo: 3, juego: 3 })
  })

  it('foursome WHS: 50 % de 11,062 + 22,124 = 16,59 → 17', () => {
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'foursome', members: pareja, handicap: undefined, contexto: { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 } }),
    ).toEqual({ completo: 17, juego: 17 })
  })

  it('personalizado [40, 10]: 4,425 + 2,212 = 6,64 → 7', () => {
    expect(
      handicapsDeEquipoDelGrupo({
        formato: 'scramble', members: pareja, handicap: { modo: 'personalizado', porcentajes: [40, 10] },
        contexto: { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 },
      }),
    ).toEqual({ completo: 7, juego: 7 })
  })

  it('modo raw (18 hoyos): usa lo inscrito (ya es course handicap) y deja el de juego en null', () => {
    const ctxRaw: LegacyHcpContext = { ...ctxWhs, mode: 'raw' }
    // 35 % de 8 + 15 % de 18 = 2,8 + 2,7 = 5,5 → 6. (A 9 hoyos es copa de 9: sin WHS no tiene número, test de abajo.)
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'scramble', members: [jugador(18), jugador(8)], handicap: null, contexto: { ctx: ctxRaw, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 } }),
    ).toEqual({ completo: 6, juego: null })
  })

  it('jugador sin índice inscrito cuenta como índice 0, igual que su handicap individual', () => {
    // CH 0 / 11,062 → 0 + 1,66 → 2
    expect(
      handicapsDeEquipoDelGrupo({ formato: 'scramble', members: [jugador(null), jugador(10)], handicap: null, contexto: { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 } }),
    ).toEqual({ completo: 2, juego: 2 })
  })

  it('best ball y formatos individuales → sin handicap de equipo', () => {
    for (const formato of ['best_ball', 'stroke_play', null]) {
      expect(
        handicapsDeEquipoDelGrupo({ formato, members: pareja, handicap: null, contexto: { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 } }),
      ).toEqual({ completo: null, juego: null })
    }
  })

  it('personalizado que no calza con los jugadores → null en ambos', () => {
    expect(
      handicapsDeEquipoDelGrupo({
        formato: 'scramble', members: [...pareja, jugador(5)], handicap: { modo: 'personalizado', porcentajes: [35, 15] },
        contexto: { ctx: ctxWhs, parTotal: 71, holeCount: 18, parDe18Hoyos: 71, hoyoInicio: 1 },
      }),
    ).toEqual({ completo: null, juego: null })
  })
})


// Hándicap de pareja que escribe el comité (LB Open, Padre-Hijo 10-dic-2026). Cancha real: Los Leones, tee azul
// 75.1/142, ida 37.8/137, vuelta 37.3/147, par 71 (36/35).
// Excepción de Juanjo (8-dic), textual: «El handicap mostrado en las copas tiene que ser el correspondiente a los 9 hoyos
// que se van a jugar … no tiene que ser dividido en 2 ni aprox». En una copa de 9 hoyos el comité escribe el número de
// esos 9 y se juega tal cual; el calculado que se muestra al lado también es el de los 9. Fuera de ese alcance (18 hoyos)
// el comité escribe a 18 y se juega tal cual, como siempre.
import { describe, it, expect } from 'vitest'
import { handicapsDeEquipoDelComite, handicapsDeEquipoDelGrupo, type ContextoHcpDeEquipos } from './teamRounds'
import { parDeLaRondaDelTorneo } from '@/golf/core/course-handicap'
import { handicapDeEquipoParaHoyos } from '@/golf/formats/team-handicap'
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

describe('copa de 9 hoyos: el número que se muestra es el que se juega en el nueve', () => {
  // Caso real del scorer (simulación 8-dic): P1 (comité) y P2 (calculada) mostraban «HCP 5» y recibían 3 y 2 golpes.
  const golpesDelNueve = (h: { completo: number | null; juego: number | null }) => handicapDeEquipoParaHoyos(h.completo, h.juego, 9)

  it('pareja calculada: muestra 6 por la vuelta y 5 por la ida, y recibe esos mismos golpes', () => {
    const vuelta = handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: null, contexto: porLaVuelta })
    expect(vuelta).toEqual({ completo: JUEGO_PAREJA_9_24_POR_LA_VUELTA, juego: JUEGO_PAREJA_9_24_POR_LA_VUELTA })
    expect(golpesDelNueve(vuelta)).toBe(vuelta.completo)
    const ida = handicapsDeEquipoDelGrupo({ formato: 'scramble', members: pareja, handicap: null, contexto: porLaIda })
    expect(ida).toEqual({ completo: JUEGO_PAREJA_9_24_POR_LA_IDA, juego: JUEGO_PAREJA_9_24_POR_LA_IDA })
    expect(golpesDelNueve(ida)).toBe(ida.completo)
  })

  it('pareja del comité: el número escrito (0..18) se muestra y se juega tal cual, por la ida y por la vuelta', () => {
    for (let comite = 0; comite <= 18; comite++) {
      for (const contexto of [porLaVuelta, porLaIda]) {
        const h = delComite(comite, contexto)
        expect(h).toEqual({ completo: comite, juego: comite })
        expect(golpesDelNueve(h)).toBe(comite)
      }
    }
  })

  it('nunca la mitad: un 5 del comité juega 5 (antes se llevaba de 18 al nueve y daba 3)', () => {
    expect(golpesDelNueve(delComite(5, porLaVuelta))).toBe(5)
  })

  it('los índices de la pareja no cambian el número del comité', () => {
    for (const comite of [0, 7, 11, 18]) {
      expect(delComite(comite, porLaVuelta, [jugador(5), jugador(30)])).toEqual({ completo: comite, juego: comite })
      expect(delComite(comite, porLaVuelta, [jugador(null), jugador(null)])).toEqual({ completo: comite, juego: comite })
    }
  })

  it('modo raw o configuración que no calcula el equipo: el comité igual manda, se juega su número', () => {
    const raw: ContextoHcpDeEquipos = { ...porLaVuelta, ctx: { ...CTX_LEONES, mode: 'raw' } }
    expect(delComite(4, raw)).toEqual({ completo: 4, juego: 4 })
    expect(
      handicapsDeEquipoDelComite({
        comite: 7, formato: 'scramble', members: pareja, handicap: { modo: 'personalizado', porcentajes: [30, 20, 10] }, contexto: porLaVuelta,
      }),
    ).toEqual({ completo: 7, juego: 7 })
  })

  it('foursome de 9: el calculado y el comité que lo confirma son el mismo número', () => {
    const calc = handicapsDeEquipoDelGrupo({ formato: 'foursome', members: pareja, handicap: null, contexto: porLaVuelta })
    expect(calc.completo).toBe(calc.juego)
    expect(handicapsDeEquipoDelComite({ comite: calc.completo as number, formato: 'foursome', members: pareja, handicap: null, contexto: porLaVuelta }))
      .toEqual(calc)
  })
})

describe('fuera de la copa de 9 (18 hoyos): sin cambios', () => {
  it('juega el número del comité tal cual', () => {
    const de18: ContextoHcpDeEquipos = { ...porLaIda, holeCount: 18, parTotal: 71 }
    expect(delComite(14, de18)).toEqual({ completo: 14, juego: 14 })
  })
})

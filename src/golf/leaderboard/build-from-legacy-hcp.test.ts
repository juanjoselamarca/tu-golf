// Regresión P0 (30-jul-2026): la TABLA PÚBLICA del torneo repartía los golpes de
// handicap con el ÍNDICE crudo, mientras la tarjeta del organizador ya repartía el
// COURSE HANDICAP WHS (PR #289). En una vuelta de 9 hoyos eso es el DOBLE de golpes:
// las dos pantallas del mismo torneo mostraban netos distintos.
//
// Acá se fija el contrato del board (`buildLeaderboardFromLegacy`):
//   1. los GOLPES salen del mismo motor que el scorer (`resolveScoringCourseHcp`),
//   2. el HCP a la vista (`hcpDisplay`) es el de cancha a 18, al 100 % y siempre entero,
//   3. el gate `hcp_calc_mode` manda: los torneos que no son 'whs' quedan congelados.
//
// Los números de cancha son reales: C.G. Las Brisas de Santo Domingo Norte-Sur
// (VARONES) — par 72, slope 113, CR 71.9 — y sus 18 hoyos de catálogo.

import { describe, it, expect } from 'vitest'
import { buildLeaderboardFromLegacy } from './build-from-legacy'
import type { CourseHole, LegacyHcpContext, TournamentLeaderboardContext } from './types'
import type { DBPlayer } from '@/app/torneo/[slug]/types'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { resolveScoringCourseHcp } from '@/golf/core/compute-player-course-hcp'
import { parDeLosHoyosJugados } from '@/golf/core/course-handicap'
import { strokesRecibidosEnHoyo } from '@/golf/core/scoring'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { courseHandicapDeScoring, puntajeDeHoyo } from '@/golf/core/hole-scoring'
import { hcpVisibleDelInscrito } from '@/golf/core/hcp-visible-del-inscrito'
import { hoyosDeLaVuelta } from '@/golf/courses/vueltas'
import { ESCALA_DE_18, escalaDelHcpVisible } from '@/golf/torneo/hcp-visible-del-torneo'
import { hcpPctDelTorneo } from '@/golf/core/playing-handicap'

// ── Cancha real (Las Brisas Norte-Sur VARONES) ─────────────────────────────
const PARS = [4, 4, 4, 3, 5, 4, 3, 5, 4, 4, 4, 4, 3, 5, 4, 3, 5, 4]
const SIS  = [15, 13, 3, 11, 9, 1, 17, 7, 5, 16, 2, 6, 12, 10, 14, 18, 4, 8]
const LB_HOLES: CourseHole[] = PARS.map((par, i) => ({
  numero: i + 1,
  par,
  stroke_index: SIS[i],
}))
const PAR_FRONT_9 = 36 // 4+4+4+3+5+4+3+5+4
const PAR_18 = 72

const LB_COURSE = { par_total: PAR_18, slope_rating: 113, course_rating: 71.9 }

// Tees reales del catálogo de esa cancha (con front ratings publicados).
const TEE_AZUL: CourseTeeRow = {
  id: 'tee-azul', nombre: 'azul', rating: 71.9, slope: 132, yardaje_total: 6395,
  genero: 'M', front_course_rating: 36, front_slope_rating: 132,
  back_course_rating: 35.9, back_slope_rating: 131,
}
const TEE_DORADO: CourseTeeRow = {
  id: 'tee-dorado', nombre: 'dorado', rating: 67.3, slope: 118, yardaje_total: 5575,
  genero: 'M', front_course_rating: 33.4, front_slope_rating: 115,
  back_course_rating: 33.9, back_slope_rating: 121,
}

/** Tee de 18h SIN front ratings publicados — 288 de los 477 tees del catálogo.
 *  En una vuelta de 9h su CR se parte al medio, y quien decide si hay que
 *  partirlo es el par PROPIO de la cancha, no el de la ronda. */
const TEE_SIN_FRONT: CourseTeeRow = {
  id: 'tee-azul', nombre: 'azul', rating: 71.9, slope: 132, yardaje_total: 6395,
  genero: 'M', front_course_rating: null, front_slope_rating: null,
  back_course_rating: null, back_slope_rating: null,
}

function hcpCtx(over: Partial<LegacyHcpContext> = {}): LegacyHcpContext {
  return {
    mode: 'whs',
    tees: 'per_player',
    course: LB_COURSE,
    courseTees: [TEE_AZUL, TEE_DORADO],
    hcpPct: 100,
    escala: ESCALA_DE_18,
    ...over,
  }
}

function ctxDe(totalHoyos: number, hcp: LegacyHcpContext | null): TournamentLeaderboardContext {
  return {
    desempate: 'ultimos_hoyos', parTotal: PAR_18,
    totalHoyos,
    modoJuego: 'neto',
    formatoJuego: 'stroke_play',
    courseHoles: LB_HOLES,
    hcp,
  }
}

/** Jugador con tarjeta completa: `grossPorHoyo` golpes en cada uno de los `holes` hoyos. */
function jugador(
  id: string,
  indice: number,
  holes: number,
  opts: { teeId?: string | null; grossPorHoyo?: (par: number) => number } = {},
): DBPlayer {
  const gross = opts.grossPorHoyo ?? ((par: number) => par)
  return {
    id,
    handicap_at_registration: indice,
    player_name: `Jugador ${id}`,
    profiles: null,
    category_id: null,
    tee_id: opts.teeId ?? null,
    categories: null,
    rounds: [
      {
        id: `r-${id}`,
        status: 'closed',
        total_gross: 0,
        total_net: 0,
        total_points: 0,
        round_number: 1,
        hole_scores: Array.from({ length: holes }, (_, i) => ({
          hole_number: i + 1,
          gross_score: gross(PARS[i]),
        })),
      },
    ],
  }
}

/** El neto que calcula la TARJETA del organizador, replicando scoring/page.tsx
 *  paso por paso. Es la referencia contra la que el board tiene que coincidir. */
function netoDelScorer(p: DBPlayer, totalHoyos: number, hcp: LegacyHcpContext | null): number {
  const parDeLaRonda = parDeLosHoyosJugados(LB_HOLES, totalHoyos)
  const courseHcp = resolveScoringCourseHcp(
    hcp?.mode ?? null,
    { handicap_at_registration: p.handicap_at_registration, tee_id: p.tee_id ?? null },
    { tees: hcp?.tees ?? null, courses: hcp?.course ?? null },
    hcp?.courseTees ?? [],
    parDeLaRonda,
    totalHoyos,
    hcp?.hcpPct ?? 100,
  )
  const siAlloc = normalizedStrokeIndexByHole(LB_HOLES, totalHoyos)
  return (p.rounds[0].hole_scores ?? []).reduce((sum, hs) => {
    const si = siAlloc[hs.hole_number] ?? hs.hole_number
    return sum + (hs.gross_score ?? 0) - strokesRecibidosEnHoyo(courseHcp, si, totalHoyos)
  }, 0)
}

// ───────────────────────────────────────────────────────────────────────────
describe('buildLeaderboardFromLegacy — golpes de handicap en 9 hoyos', () => {
  it('índice 12 en una vuelta de 9h reparte 6 golpes, no 12 (WHS: índice/2)', () => {
    const p = jugador('a', 12, 9)
    const { players } = buildLeaderboardFromLegacy([p], ctxDe(9, hcpCtx()), 1)

    // Tarjeta de pares clavados: gross 36. Neto = 36 − golpes repartidos.
    expect(players[0].grossTotal).toBe(PAR_FRONT_9)
    expect(players[0].netTotal).toBe(PAR_FRONT_9 - 6)
    // Antes de este fix el board restaba el índice entero: 36 − 12 = 24.
    expect(players[0].netTotal).not.toBe(PAR_FRONT_9 - 12)
  })

  it('la misma vuelta en 18 hoyos NO se toca: el course handicap 18h ≈ índice', () => {
    const p = jugador('a', 12, 18)
    const { players } = buildLeaderboardFromLegacy([p], ctxDe(18, hcpCtx()), 1)
    // slope 113 y CR 71.9 vs par 72 → round(12 × 1 + (71.9 − 72)) = 12.
    expect(players[0].netTotal).toBe(PAR_18 - 12)
  })

  it('el tee del jugador cambia los golpes, igual que en cancha', () => {
    const azul   = jugador('azul', 12, 9, { teeId: 'tee-azul' })
    const dorado = jugador('dorado', 12, 9, { teeId: 'tee-dorado' })
    const { players } = buildLeaderboardFromLegacy([azul, dorado], ctxDe(9, hcpCtx()), 1)

    const byId = new Map(players.map((pl) => [pl.id, pl]))
    // azul:   round(6 × 132/113 + (36 − 36))   = 7
    // dorado: round(6 × 115/113 + (33.4 − 36)) = 4
    expect(byId.get('azul')!.netTotal).toBe(PAR_FRONT_9 - 7)
    expect(byId.get('dorado')!.netTotal).toBe(PAR_FRONT_9 - 4)
  })
})

describe('buildLeaderboardFromLegacy — el HCP a la vista es el de cancha, entero', () => {
  const visible = (p: DBPlayer, holes: number, hcp: LegacyHcpContext | null) =>
    buildLeaderboardFromLegacy([p], ctxDe(holes, hcp), 1).players[0].hcpDisplay

  it('9h con WHS: reparte 6 golpes y la columna HCP muestra 12, el de 18', () => {
    const { players } = buildLeaderboardFromLegacy([jugador('a', 12, 9)], ctxDe(9, hcpCtx()), 1)
    expect(players[0].hcpDisplay).toBe(12)
    expect(players[0].hcp).toBe(6) // el de scoring, el que reparte golpes
  })

  it('en 18 hoyos es el mismo número que reparte golpes, con el tee del jugador', () => {
    for (const teeId of [null, 'tee-azul', 'tee-dorado']) {
      const { players } = buildLeaderboardFromLegacy([jugador('a', 12.4, 18, { teeId })], ctxDe(18, hcpCtx()), 1)
      expect(players[0].hcpDisplay).toBe(players[0].hcp)
    }
    expect(visible(jugador('a', 12, 18, { teeId: 'tee-azul' }), 18, hcpCtx())).toBe(14)
    expect(visible(jugador('a', 12, 18, { teeId: 'tee-dorado' }), 18, hcpCtx())).toBe(8)
  })

  it('el mismo jugador ve el mismo HCP en 9 y en 18 hoyos', () => {
    for (const teeId of [null, 'tee-azul', 'tee-dorado']) {
      expect(visible(jugador('a', 12.4, 9, { teeId }), 9, hcpCtx())).toBe(visible(jugador('a', 12.4, 18, { teeId }), 18, hcpCtx()))
    }
  })

  it('nunca lleva decimal, en ningún modo ni sin datos de cancha', () => {
    const ctxs = [hcpCtx(), hcpCtx({ mode: 'raw' }), hcpCtx({ mode: null }), hcpCtx({ course: null, courseTees: [] }), null]
    for (const hcp of ctxs) for (const holes of [9, 18]) for (const indice of [12.4, 18.5, 0.3, -0.4, -2.5]) {
      const v = visible(jugador('a', indice, holes), holes, hcp)
      expect(Number.isInteger(v), `${indice} a ${holes}`).toBe(true)
      expect(Object.is(v, -0)).toBe(false)
    }
    expect(visible(jugador('a', 12.4, 18), 18, null)).toBe(12)
  })

  it('un inscrito sin tarjeta muestra el mismo HCP que cuando sale a jugar', () => {
    const sinRonda = { ...jugador('b', 12, 0, { teeId: 'tee-azul' }), rounds: [] }
    expect(visible(sinRonda, 9, hcpCtx())).toBe(14)
    expect(visible(jugador('b', 12, 9, { teeId: 'tee-azul' }), 9, hcpCtx())).toBe(14)
  })

  /** Lo que muestra la lista de inscritos (`FilaDeInscrito`), con el catálogo crudo de la cancha. */
  const enLaLista = (indice: number, teeId: string, hcp: LegacyHcpContext, catalogo: CourseHole[]) =>
    hcpVisibleDelInscrito(
      indice, { tee_id: teeId, categories: null, genero: null },
      { tees: hcp.tees, courses: hcp.course, escala: hcp.escala }, hcp.courseTees, catalogo,
    )

  it('cancha sin hoyos cargados: usa el par de la ficha, no los par 4 de relleno (igual que la lista)', () => {
    const hcp = hcpCtx({ course: { ...LB_COURSE, par_total: 70 } })
    const ctx = { ...ctxDe(18, hcp), courseHoles: hoyosDeLaVuelta([], 18) }
    const { players } = buildLeaderboardFromLegacy([jugador('a', 12, 18, { teeId: 'tee-azul' })], ctx, 1)
    expect(players[0].hcpDisplay).toBe(16)
    expect(players[0].hcpDisplay).toBe(enLaLista(12, 'tee-azul', hcp, []))
  })

  it('catálogo con hoyos repetidos (27 numerados 1-9 tres veces) o incompleto: el mismo HCP que la lista', () => {
    // Par 35 cada nueve: repetirlo daría 70; con el relleno son 35 + 36 = 71.
    const nueve: CourseHole[] = Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, par: i === 0 ? 3 : 4, stroke_index: i + 1 }))
    const hcp = hcpCtx()
    // Sin el 17 y el 18 (pares 5 y 4) el relleno baja el par de la cancha en uno: 71.
    for (const catalogo of [[...nueve, ...nueve, ...nueve], LB_HOLES.slice(0, 16)]) {
      const ctx = { ...ctxDe(18, hcp), courseHoles: hoyosDeLaVuelta(catalogo, 18) }
      const { players } = buildLeaderboardFromLegacy([jugador('a', 12, 18, { teeId: 'tee-azul' })], ctx, 1)
      expect(players[0].hcpDisplay).toBe(15)
      expect(players[0].hcpDisplay).toBe(enLaLista(12, 'tee-azul', hcp, catalogo))
    }
  })

  it('copa de 9 hoyos: el HCP es el del nueve que se juega, Front o Back, igual que la lista', () => {
    const vistos = [1, 10].map((hoyo_inicio) => {
      // Back 9 más largo que el Front, para que confundirlos cambie el número.
      const tee: CourseTeeRow = { ...TEE_AZUL, back_course_rating: 38.9 }
      const hcp = hcpCtx({ courseTees: [tee], escala: escalaDelHcpVisible({ hole_count: 9, formato_juego: 'scramble', hoyo_inicio }) })
      const sinRonda = { ...jugador('a', 12, 0, { teeId: 'tee-azul' }), rounds: [] }
      const ctx = { ...ctxDe(9, hcp), courseHoles: hoyosDeLaVuelta(LB_HOLES, 9) }
      const { players } = buildLeaderboardFromLegacy([sinRonda], ctx, 1)
      expect(players[0].hcpDisplay).toBe(enLaLista(12, 'tee-azul', hcp, LB_HOLES))
      return players[0].hcpDisplay
    })
    expect(vistos[0]).toBe(7)
    expect(vistos[1]).toBe(10)
  })

  it('el porcentaje del torneo baja los golpes, no el HCP a la vista', () => {
    const { players } = buildLeaderboardFromLegacy([jugador('a', 12, 18, { teeId: 'tee-azul' })], ctxDe(18, hcpCtx({ hcpPct: 85 })), 1)
    expect(players[0].hcp).toBe(12)
    expect(players[0].hcpDisplay).toBe(14)
  })
})

describe('buildLeaderboardFromLegacy — gate hcp_calc_mode (torneos congelados)', () => {
  it("mode 'raw' deja el índice crudo: un torneo en curso no cambia de neto", () => {
    const p = jugador('a', 12, 9)
    const { players } = buildLeaderboardFromLegacy([p], ctxDe(9, hcpCtx({ mode: 'raw' })), 1)
    expect(players[0].netTotal).toBe(PAR_FRONT_9 - 12)
  })

  it('sin contexto de handicap (query caída) cae al índice crudo, no a 0 golpes', () => {
    const p = jugador('a', 12, 9)
    const { players } = buildLeaderboardFromLegacy([p], ctxDe(9, null), 1)
    expect(players[0].netTotal).toBe(PAR_FRONT_9 - 12)
  })
})

describe('buildLeaderboardFromLegacy — paridad con la tarjeta del organizador', () => {
  // El invariante que este PR existe para garantizar: para CUALQUIER jugador,
  // el neto del board == el neto que calcula el scorer con el mismo motor.
  const escenarios: Array<{ nombre: string; holes: number; hcp: LegacyHcpContext | null }> = [
    { nombre: '9h WHS sin tee asignado',  holes: 9,  hcp: hcpCtx() },
    { nombre: '9h WHS con tees por jugador', holes: 9, hcp: hcpCtx() },
    { nombre: '18h WHS',                  holes: 18, hcp: hcpCtx() },
    { nombre: '9h gate raw',              holes: 9,  hcp: hcpCtx({ mode: 'raw' }) },
    { nombre: '9h sin catálogo de tees',  holes: 9,  hcp: hcpCtx({ courseTees: [] }) },
    { nombre: '9h sin ratings de cancha', holes: 9,  hcp: hcpCtx({ course: null, courseTees: [] }) },
    // Cancha SIN slope/CR propios pero CON par_total, y tees sin front ratings:
    // acá el course handicap sale por la rama del TEE, y el `par_total` de la
    // cancha es la única señal de escala que decide si el CR del tee se parte al
    // medio. Si la capa de datos colapsara `course` a null por faltar un rating,
    // esa señal se perdería y el board se separaría del scorer ~36 golpes. Este
    // escenario existe porque los dos de arriba apagan las DOS ramas a la vez y
    // por eso no muerden. 51 canchas de prod caen en esta forma.
    {
      nombre: '9h cancha sin slope/CR pero con par_total (señal de escala vía tee)',
      holes: 9,
      hcp: hcpCtx({
        course: { par_total: PAR_18, slope_rating: 0, course_rating: 0 },
        courseTees: [TEE_SIN_FRONT],
      }),
    },
  ]

  for (const { nombre, holes, hcp } of escenarios) {
    it(`${nombre}: el neto del board coincide con el de la tarjeta`, () => {
      const tees = [null, 'tee-azul', 'tee-dorado']
      const indices = [-2, 0, 5.4, 12, 18, 27, 36]
      const jugadores = indices.flatMap((idx, i) =>
        tees.map((teeId, j) =>
          jugador(`p${i}-${j}`, idx, holes, {
            teeId,
            grossPorHoyo: (par) => par + ((i + j) % 3),
          }),
        ),
      )
      const { players } = buildLeaderboardFromLegacy(jugadores, ctxDe(holes, hcp), 1)
      expect(players).toHaveLength(jugadores.length)

      const netoEsperado = new Map(jugadores.map((p) => [p.id, netoDelScorer(p, holes, hcp)]))
      for (const pl of players) {
        expect(pl.netTotal, `jugador ${pl.id}`).toBe(netoEsperado.get(pl.id!))
      }
    })
  }
})

// ───────────────────────────────────────────────────────────────────────────
// Handicap de juego del torneo (`tournaments.hcp_pct`, WHS Regla 6.2a).
// El scorer (organizador y jugador) y el board tienen que repartir el MISMO
// número: si uno aplicara el % y el otro no, la tarjeta guardaría un neto y el
// board mostraría otro.
describe('buildLeaderboardFromLegacy — handicap de juego al 85 %', () => {
  const TORNEO_85 = { hcp_pct: 85, modo_juego: 'neto', formato_juego: 'stroke_play', format: 'stroke_play' }
  const pct = hcpPctDelTorneo(TORNEO_85)

  /** El neto que persiste un scorer: `courseHandicapDeScoring` + `puntajeDeHoyo`, como en cancha. */
  function netoComoScorer(p: DBPlayer, totalHoyos: number, hcp: LegacyHcpContext) {
    const courseHcp = courseHandicapDeScoring({
      mode: hcp.mode,
      player: { handicap_at_registration: p.handicap_at_registration, tee_id: p.tee_id ?? null },
      tournament: { tees: hcp.tees, courses: hcp.course },
      courseTees: hcp.courseTees,
      courseHoles: LB_HOLES.slice(0, totalHoyos),
      holeCount: totalHoyos,
      hcpPct: pct,
    })
    const siAlloc = normalizedStrokeIndexByHole(LB_HOLES, totalHoyos)
    const neto = (p.rounds[0].hole_scores ?? []).reduce((sum, hs) => {
      const par = PARS[hs.hole_number - 1]
      return sum + puntajeDeHoyo({
        gross: hs.gross_score ?? 0, par, courseHandicap: courseHcp,
        strokeIndex: siAlloc[hs.hole_number] ?? hs.hole_number, holeCount: totalHoyos,
        formato: 'stroke_play', modo: 'neto',
      }).neto
    }, 0)
    return { courseHcp, neto }
  }

  it('dos tees, 18 y 9 hoyos: scorer y board reparten el mismo handicap de juego y el mismo neto', () => {
    // 18h azul:   CH 13,918 → 85 % = 11,83 → 12   ·  dorado: CH 7,831 → 6,66 → 7
    // 9h  azul:   CH  7,009 → 85 % =  5,96 →  6   ·  dorado: CH 3,506 → 2,98 → 3
    const esperado: Record<number, Record<string, number>> = {
      18: { azul: 12, dorado: 7 },
      9: { azul: 6, dorado: 3 },
    }
    expect(pct).toBe(85)
    for (const holes of [18, 9]) {
      const ctx = hcpCtx({ hcpPct: pct })
      const azul = jugador('azul', 12, holes, { teeId: 'tee-azul' })
      const dorado = jugador('dorado', 12, holes, { teeId: 'tee-dorado' })
      const { players } = buildLeaderboardFromLegacy([azul, dorado], ctxDe(holes, ctx), 1)
      const byId = new Map(players.map((pl) => [pl.id, pl]))
      for (const p of [azul, dorado]) {
        const scorer = netoComoScorer(p, holes, ctx)
        const board = byId.get(p.id)!
        expect(scorer.courseHcp).toBe(esperado[holes][p.id])
        expect(board.hcp).toBe(scorer.courseHcp)
        expect(board.netTotal).toBe(scorer.neto)
        expect(board.netTotal).toBe((holes === 9 ? PAR_FRONT_9 : PAR_18) - esperado[holes][p.id])
        // El HCP a la vista es el de cancha a 18 y al 100 %: no cambia con el % ni con los hoyos.
        expect(board.hcpDisplay).toBe(p.id === 'azul' ? 14 : 8)
      }
    }
  })

  it('al 100 % el board queda idéntico al de antes del porcentaje', () => {
    const p = jugador('a', 12, 18, { teeId: 'tee-azul' })
    const { players } = buildLeaderboardFromLegacy([p], ctxDe(18, hcpCtx({ hcpPct: 100 })), 1)
    expect(players[0].hcp).toBe(14)
    expect(players[0].netTotal).toBe(PAR_18 - 14)
  })

  it('scramble o foursome al 85 % juegan al 100 % (el equipo tiene su propia asignación)', () => {
    expect(hcpPctDelTorneo({ ...TORNEO_85, formato_juego: 'scramble' })).toBe(100)
    expect(hcpPctDelTorneo({ ...TORNEO_85, formato_juego: 'foursome' })).toBe(100)
  })

  it('best ball al 85 % juega al 85 % (cada jugador su bola)', () => {
    expect(hcpPctDelTorneo({ ...TORNEO_85, formato_juego: 'best_ball' })).toBe(85)
  })
})

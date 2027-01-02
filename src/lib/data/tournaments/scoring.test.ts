// Tests de la capa de datos del scorer del organizador.
//
// Lo crítico: `fetchResumenBoardInputs` tiene que pedir EXACTAMENTE lo que pide
// el board público (`LEGACY_PLAYER_SELECT` + mismo filtro de status) — si las
// listas divergen, el Resumen y el board reparten handicaps distintos. Y los
// errores se PROPAGAN: "sin jugadores" y "no pude preguntar" no son lo mismo.

import { describe, it, expect, vi } from 'vitest'
import {
  fetchResumenBoardInputs,
  fetchScoringRoster,
  fetchScoringTournament,
  HandicapCambiadoError,
  HandicapNoGuardadoError,
  updatePlayerHandicap,
} from './scoring'
import { LEGACY_PLAYER_SELECT } from './leaderboard'
import {
  MENSAJE_INDICE_FUERA_DE_RANGO,
  RANGO_INDICE,
  mensajeHandicapFueraDeRango,
  rangoDeHandicapDeInscripcion,
} from '@/golf/handicap-index-range'

type Result = { data: unknown; error?: unknown }

/** Cliente Supabase mínimo ruteado por tabla. */
function supabaseMock(byTable: Record<string, Result>) {
  const calls: Record<string, { select?: string; in?: [string, unknown[]] }> = {}
  const from = vi.fn((table: string) => {
    const result = { data: byTable[table]?.data ?? null, error: byTable[table]?.error ?? null }
    calls[table] = {}
    const chain = {
      select: vi.fn((cols: string) => {
        calls[table].select = cols
        return chain
      }),
      update: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      order: vi.fn(() => Promise.resolve(result)),
      in: vi.fn((col: string, vals: unknown[]) => {
        calls[table].in = [col, vals]
        return Promise.resolve(result)
      }),
      single: vi.fn(() => Promise.resolve(result)),
      maybeSingle: vi.fn(() => Promise.resolve(result)),
      then: (resolve: (r: Result) => unknown) => Promise.resolve(result).then(resolve),
    }
    return chain
  })
  return { client: { from } as never, calls }
}

describe('fetchScoringTournament', () => {
  it('pide las columnas del board (modo_juego / formato_juego) además de las del scorer', async () => {
    const { client, calls } = supabaseMock({ tournaments: { data: { id: 't1' } } })
    await fetchScoringTournament(client, 'mi-torneo')
    // `*`: trae modo_juego, formato_juego, hcp_calc_mode, hcp_pct, hole_count, total_rounds y `stableford_points`
    // cuando la columna exista (20261219120000); nombrarla rompería la lectura si todavía no está en la base.
    expect(calls.tournaments.select?.startsWith('*, courses(')).toBe(true)
    expect(calls.tournaments.select).not.toContain('stableford_points')
  })

  it('0 filas (PGRST116) → null; otro error → propaga', async () => {
    const notFound = supabaseMock({ tournaments: { data: null, error: { code: 'PGRST116' } } })
    expect(await fetchScoringTournament(notFound.client, 'x')).toBeNull()

    const boom = supabaseMock({ tournaments: { data: null, error: { code: '500', message: 'boom' } } })
    await expect(fetchScoringTournament(boom.client, 'x')).rejects.toBeTruthy()
  })
})

describe('fetchScoringRoster', () => {
  it('error de query → propaga (antes se degradaba a "Sin jugadores inscritos")', async () => {
    const { client } = supabaseMock({ players: { data: null, error: { message: 'boom' } } })
    await expect(fetchScoringRoster(client, 't1')).rejects.toBeTruthy()
  })
})

/** Torneo de una ronda: `fetchRoundContexts` no consulta nada y devuelve vacío. */
const TORNEO_UNA_RONDA = {
  id: 't1', course_id: null, hole_count: 18, hoyo_inicio: 1, date_start: null, total_rounds: 1, tees: null, hcp_calc_mode: null,
  hcp_pct: null, modo_juego: null, formato_juego: null, format: null,
}

describe('fetchResumenBoardInputs', () => {
  it('usa LEGACY_PLAYER_SELECT y el MISMO filtro de status que el board público', async () => {
    const { client, calls } = supabaseMock({
      players: { data: [] },
      tournaments: { data: { tees: null, hcp_calc_mode: null, courses: null } },
    })
    const { dbPlayers, hcp, rounds } = await fetchResumenBoardInputs(client, TORNEO_UNA_RONDA)
    expect(dbPlayers).toEqual([])
    expect(hcp.mode).toBeNull()
    // Una ronda: sin contextos por ronda (y sin tocar `tournament_rounds`).
    expect(rounds.size).toBe(0)
    expect(calls.tournament_rounds).toBeUndefined()
    // La MISMA lista de columnas que alimenta a buildLeaderboardFromLegacy en
    // /torneo y /en-vivo (incluye hole_scores para derivar el neto).
    expect(calls.players.select).toBe(LEGACY_PLAYER_SELECT)
    expect(calls.players.in).toEqual(['status', ['pending', 'approved', 'waitlist']])
  })

  it('el contexto de handicap trae el handicap de juego del torneo, ya filtrado por hcpPctEfectivo', async () => {
    const casos: Array<[Record<string, unknown>, number]> = [
      [{ hcp_pct: 85, modo_juego: 'neto', formato_juego: 'stroke_play', format: 'stroke_play' }, 85],
      [{ hcp_pct: 85, modo_juego: 'neto', formato_juego: 'scramble', format: 'scramble' }, 100],
      [{ hcp_pct: 85, modo_juego: 'gross', formato_juego: 'stroke_play', format: 'stroke_play' }, 100],
      [{ modo_juego: 'neto', formato_juego: 'stroke_play', format: 'stroke_play' }, 100],
    ]
    for (const [fila, esperado] of casos) {
      const { client, calls } = supabaseMock({
        players: { data: [] },
        tournaments: { data: { tees: null, hcp_calc_mode: 'whs', courses: null, ...fila } },
      })
      const { hcp } = await fetchResumenBoardInputs(client, TORNEO_UNA_RONDA)
      expect(hcp.hcpPct).toBe(esperado)
      // `*`: trae `hcp_pct`, `modo_juego`, `formato_juego`, `format` (y `stableford_points` cuando exista).
      expect(calls.tournaments.select?.startsWith('*, ')).toBe(true)
    }
  })

  it('error en players → propaga (el Resumen muestra error con reintento, no un board vacío)', async () => {
    const { client } = supabaseMock({
      players: { data: null, error: { message: 'boom' } },
      tournaments: { data: { tees: null, hcp_calc_mode: null, courses: null } },
    })
    await expect(fetchResumenBoardInputs(client, TORNEO_UNA_RONDA)).rejects.toBeTruthy()
  })
})

describe('updatePlayerHandicap', () => {
  /** fetch que registra lo que se mandó a la ruta y responde con `status`. */
  function fetchQueRegistra(status = 200, body: unknown = null) {
    const llamadas: Array<{ url: string; init: RequestInit }> = []
    const impl = vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url, init })
      const enviado = JSON.parse(String(init.body)) as { value: number }
      return new Response(JSON.stringify(body ?? { ok: true, value: enviado.value }), { status })
    }) as unknown as typeof fetch
    const enviados = () => llamadas.map((l) => JSON.parse(String(l.init.body)) as unknown)
    return { impl, llamadas, enviados }
  }

  it('va por la ruta del servidor (PUT) con valor y esperado', async () => {
    const { impl, llamadas, enviados } = fetchQueRegistra()
    await updatePlayerHandicap('mi torneo', 'p1', 12.4, 10, RANGO_INDICE, impl)
    expect(llamadas[0].url).toBe('/api/torneos/mi%20torneo/players/p1/handicap')
    expect(llamadas[0].init.method).toBe('PUT')
    expect(enviados()).toEqual([{ value: 12.4, esperado: 10 }])
  })

  it('devuelve el valor que guardó la ruta', async () => {
    const { impl } = fetchQueRegistra(200, { ok: true, value: 12.5 })
    expect(await updatePlayerHandicap('s', 'p1', 12.4, null, RANGO_INDICE, impl)).toEqual({ value: 12.5, tarjetaPendiente: false })
  })

  it('dice si la tabla de SI del match quedó pendiente', async () => {
    const { impl } = fetchQueRegistra(200, { ok: true, value: 12.5, tablaDeSi: 'pendiente' })
    expect(await updatePlayerHandicap('s', 'p1', 12.5, null, RANGO_INDICE, impl)).toEqual({ value: 12.5, tarjetaPendiente: true })
  })

  it('más de un decimal: rechaza sin llamar a la ruta', async () => {
    const { impl, llamadas } = fetchQueRegistra()
    await expect(updatePlayerHandicap('s', 'p1', 12.45, null, RANGO_INDICE, impl)).rejects.toThrow(/un decimal/)
    expect(llamadas).toEqual([])
  })

  it('4xx con mensaje (429, 400) → HandicapNoGuardadoError con el mensaje de la ruta', async () => {
    const { impl } = fetchQueRegistra(429, { error: 'Demasiados cambios seguidos.' })
    const err = await updatePlayerHandicap('s', 'p1', 12.4, null, RANGO_INDICE, impl).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(HandicapNoGuardadoError)
    expect((err as Error).message).toBe('Demasiados cambios seguidos.')
  })

  it('409 → HandicapCambiadoError (el panel recarga)', async () => {
    const { impl } = fetchQueRegistra(409, { error: 'Otro cambio llegó primero.' })
    await expect(updatePlayerHandicap('s', 'p1', 12.4, null, RANGO_INDICE, impl)).rejects.toBeInstanceOf(HandicapCambiadoError)
  })

  it('error del servidor → propaga (el hook muestra el toast)', async () => {
    const { impl } = fetchQueRegistra(500, { error: 'No se pudo guardar el hándicap.' })
    await expect(updatePlayerHandicap('s', 'p1', 12.4, null, RANGO_INDICE, impl)).rejects.toThrow('No se pudo guardar el hándicap.')
  })

  /**
   * El handicap de inscripción REPARTE GOLPES en el board y en el neto que
   * persiste el scorer. La validación del formulario no alcanza: ni la capa de
   * datos ni la ruta escriben un número fuera del rango WHS venga de donde venga.
   * Es la puerta por la que entraron a prod los 7 jugadores con handicap entre
   * −59 y −38 del torneo "a" (12-may-2026).
   */
  describe('rango WHS (fuente única @/golf/handicap-index-range)', () => {
    it.each([55, 54.1, -10.1, -59, 999, NaN, Infinity])(
      'rechaza %p SIN llamar a la ruta',
      async (valor) => {
        const { impl, llamadas } = fetchQueRegistra()
        await expect(updatePlayerHandicap('s', 'p1', valor as number, null, RANGO_INDICE, impl)).rejects.toThrow(
          MENSAJE_INDICE_FUERA_DE_RANGO,
        )
        expect(llamadas).toEqual([])
      },
    )

    it.each([-10, -2, 0, 12.4, 54])('acepta %p y lo manda tal cual (incluye el PLUS −2)', async (valor) => {
      const { impl, enviados } = fetchQueRegistra()
      await updatePlayerHandicap('s', 'p1', valor, null, RANGO_INDICE, impl)
      expect(enviados()).toEqual([{ value: valor, esperado: null }])
    })

    // Revisión del PR #720 (P2): en los torneos raw la columna guarda el COURSE
    // HANDICAP pre-convertido, que con slope 130 llega a 64 para un índice 54.
    describe('torneo raw: el rango es el de la fórmula de la cancha', () => {
      const raw = rangoDeHandicapDeInscripcion('raw', { slope: 130, courseRating: 73.5, par: 72 })

      it('acepta un course handicap mayor que 54 que el rango de índice rechazaría', async () => {
        const { impl, enviados } = fetchQueRegistra()
        await updatePlayerHandicap('s', 'p1', 60, null, raw, impl)
        expect(enviados()).toEqual([{ value: 60, esperado: null }])
      })

      it('rechaza lo que ni un índice 54 produce en esa cancha, con el mensaje del rango real', async () => {
        const { impl, llamadas } = fetchQueRegistra()
        await expect(updatePlayerHandicap('s', 'p1', 65, null, raw, impl)).rejects.toThrow(
          mensajeHandicapFueraDeRango(raw),
        )
        expect(llamadas).toEqual([])
      })
    })
  })
})

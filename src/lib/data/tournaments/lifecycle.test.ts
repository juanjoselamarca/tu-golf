import { describe, it, expect, vi, beforeEach } from 'vitest'
import { closeTournament, cancelTournament, deleteTournament, openTournament, reabrirTarjetaDelGrupo, reopenTournament, revertToDraft } from './lifecycle'
import { recalculateIndices, recalculateIndicesWorkflow } from './recalculate-indices'
import { after } from 'next/server'
import { start } from 'workflow/api'
import { guardarRondasDelCierre, historialDelCierre } from './historial-del-cierre'
import { captureError } from '@/lib/error-tracking'
import { pushRoundUpdate } from '@/lib/push/round-update'
import { pushTournamentFinal } from '@/lib/push/tournament-update'
import { avanzarLlaveTrasCerrarTarjetas } from './llave-reconciliar'

vi.mock('workflow/api', () => ({ start: vi.fn() }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('./historial-del-cierre', () => ({ historialDelCierre: vi.fn(), guardarRondasDelCierre: vi.fn(async () => undefined) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => undefined) }))
vi.mock('@/lib/push/round-update', () => ({ pushRoundUpdate: vi.fn(async () => undefined) }))
vi.mock('@/lib/push/tournament-update', () => ({ pushTournamentFinal: vi.fn(async () => undefined) }))
vi.mock('./llave-reconciliar', async (original) => ({
  esBaseSinLlave: (await original<typeof import('./llave-reconciliar')>()).esBaseSinLlave,
  avanzarLlaveTrasCerrarTarjetas: vi.fn(async () => undefined),
}))
const mockSiguienteEnJuego = vi.fn(async (..._a: unknown[]) => false)
const mockDeshacerAlReabrir = vi.fn()
vi.mock('./llave-decidir', async () => {
  const { decisionTrabaReabrirLaTarjeta } = await import('@/golf/torneo/llave')
  return {
  CRUCE_DEL_GRUPO_EMBED: 'tournament_bracket_matches(id, ganador_player_id, decision)',
  // La regla real (`@/golf/torneo/llave`), no un doble: es lo que se prueba aquí.
  decisionDelComiteTrabaReabrir: (c: { ganador_player_id: string | null; decision: string | null } | null) =>
    !!c?.ganador_player_id && decisionTrabaReabrirLaTarjeta(c.decision),
  deshacerLaDecisionAlReabrir: (...a: unknown[]) => mockDeshacerAlReabrir(...a),
  siguienteEnJuegoAntesDeReabrir: (...a: unknown[]) => mockSiguienteEnJuego(...a),
  }
})
vi.mock('./recalculate-indices', () => ({ recalculateIndicesWorkflow: vi.fn(), recalculateIndices: vi.fn(async () => undefined) }))

const mockFrom = vi.fn()
const mockSupabase = { from: mockFrom } as unknown as Parameters<typeof closeTournament>[0]
/** Runs what `closeTournament` left for after the response. */
async function runAfterResponse() {
  for (const [task] of vi.mocked(after).mock.calls) await (task as () => Promise<void>)()
}

beforeEach(() => {
  mockFrom.mockReset()
  vi.mocked(start).mockReset().mockResolvedValue({ runId: 'wrun_1' } as Awaited<ReturnType<typeof start>>)
  vi.mocked(guardarRondasDelCierre).mockClear()
  vi.mocked(captureError).mockClear()
  vi.mocked(after).mockClear()
  vi.mocked(pushRoundUpdate).mockClear()
  vi.mocked(avanzarLlaveTrasCerrarTarjetas).mockClear()
  vi.mocked(pushTournamentFinal).mockReset().mockResolvedValue({ status: 'skipped', reason: 'no_watchers' })
})

// Builder chainable + thenable: cada método devuelve el builder; `await` resuelve
// al `result` de esa tabla. Permite auditar chains multi-tabla (rounds / groups /
// rondas_libres / tournaments) que congela el cierre.
function makeBuilder(result: { data?: unknown; error: unknown }) {
  const b: Record<string, ReturnType<typeof vi.fn>> & { then?: unknown } = {}
  for (const m of ['update', 'eq', 'neq', 'select', 'not', 'in', 'is', 'maybeSingle']) b[m] = vi.fn(() => b)
  ;(b as { then: unknown }).then = (resolve: (v: unknown) => unknown) => resolve(result)
  return b
}

describe('closeTournament', () => {
  it('CONGELA al cerrar: rounds→closed, rondas_libres materializadas→finalizada, tournaments→closed', async () => {
    const rounds = makeBuilder({ error: null })
    const groups = makeBuilder({ data: [{ ronda_libre_id: 'r1' }, { ronda_libre_id: 'r2' }, { ronda_libre_id: null }], error: null })
    const rondas = makeBuilder({ error: null })
    const tournaments = makeBuilder({ error: null })
    mockFrom.mockImplementation((table: string) => ({
      rounds, tournament_groups: groups, rondas_libres: rondas, tournaments,
    } as Record<string, unknown>)[table])

    await closeTournament(mockSupabase, 't1')

    // Path individual: rondas del torneo cerradas.
    expect(rounds.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'closed' }))
    // Path de equipos: rondas_libres materializadas (r1, r2 — no el null) finalizadas.
    expect(rondas.update).toHaveBeenCalledWith({ estado: 'finalizada' })
    expect(rondas.in).toHaveBeenCalledWith('id', ['r1', 'r2'])
    // El torneo queda 'closed'.
    expect(tournaments.update).toHaveBeenCalledWith({ status: 'closed' })
  })

  // Carrera con «Reabrir» de una tarjeta (revisión 4-dic): reabierta entre finalizar las tarjetas y marcar el torneo.
  it('tras marcar el torneo cerrado, barre las tarjetas que quedaron en curso (después, no antes)', async () => {
    const rounds = makeBuilder({ error: null })
    const groups = makeBuilder({ data: [{ ronda_libre_id: 'r1' }], error: null })
    const primera = makeBuilder({ data: [], error: null })
    const barrido = makeBuilder({ error: null })
    const tournaments = makeBuilder({ error: null })
    const cola = [primera, barrido]
    mockFrom.mockImplementation((table: string) => table === 'rondas_libres'
      ? cola.shift()
      : ({ rounds, tournament_groups: groups, tournaments } as Record<string, unknown>)[table])

    await closeTournament(mockSupabase, 't1')

    expect(barrido.update).toHaveBeenCalledWith({ estado: 'finalizada' })
    expect(barrido.in).toHaveBeenCalledWith('id', ['r1'])
    expect(barrido.eq).toHaveBeenCalledWith('estado', 'en_curso')
    expect(tournaments.update.mock.invocationCallOrder[0]).toBeLessThan(barrido.update.mock.invocationCallOrder[0])
    expect(primera.update.mock.invocationCallOrder[0]).toBeLessThan(tournaments.update.mock.invocationCallOrder[0])
  })

  it('si el barrido falla, se reporta y el cierre sigue hasta el historial (el torneo ya quedó cerrado)', async () => {
    const cola = [makeBuilder({ data: [], error: null }), makeBuilder({ error: { message: 'barrido' } })]
    mockFrom.mockImplementation((table: string) => table === 'rondas_libres'
      ? cola.shift()
      : ({ rounds: makeBuilder({ error: null }), tournament_groups: makeBuilder({ data: [{ ronda_libre_id: 'r1' }], error: null }), tournaments: makeBuilder({ error: null }) } as Record<string, unknown>)[table])
    await closeTournament(mockSupabase, 't1')
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'torneo.cierre.barrido-tarjetas' }))
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('no toca rondas_libres si el torneo no tiene grupos materializados', async () => {
    const rounds = makeBuilder({ error: null })
    const groups = makeBuilder({ data: [], error: null })
    const rondas = makeBuilder({ error: null })
    const tournaments = makeBuilder({ error: null })
    mockFrom.mockImplementation((table: string) => ({
      rounds, tournament_groups: groups, rondas_libres: rondas, tournaments,
    } as Record<string, unknown>)[table])

    await closeTournament(mockSupabase, 't1')
    expect(rondas.update).not.toHaveBeenCalled()
    expect(tournaments.update).toHaveBeenCalledWith({ status: 'closed' })
  })

  it('propaga error si falla el freeze de rondas de equipo', async () => {
    const rounds = makeBuilder({ error: null })
    const groups = makeBuilder({ data: [{ ronda_libre_id: 'r1' }], error: null })
    const rondas = makeBuilder({ error: { message: 'rls denied' } })
    const tournaments = makeBuilder({ error: null })
    mockFrom.mockImplementation((table: string) => ({
      rounds, tournament_groups: groups, rondas_libres: rondas, tournaments,
    } as Record<string, unknown>)[table])
    await expect(closeTournament(mockSupabase, 't1')).rejects.toThrow('rls denied')
    // Si el freeze de equipos falla, el torneo NO queda 'closed' (reintentable).
    expect(tournaments.update).not.toHaveBeenCalled()
    expect(start).not.toHaveBeenCalled()
  })

  describe('aviso "Resultado final" a los seguidores de las rondas de equipo', () => {
    const conEquipos = () => {
      const tablas = {
        rounds: makeBuilder({ data: [], error: null }),
        tournament_groups: makeBuilder({ data: [{ ronda_libre_id: 'r1' }, { ronda_libre_id: 'r2' }], error: null }),
        rondas_libres: makeBuilder({ data: [{ codigo: 'AAA' }, { codigo: 'BBB' }], error: null }),
        tournaments: makeBuilder({ error: null }),
      }
      mockFrom.mockImplementation((table: string) => (tablas as Record<string, unknown>)[table])
      return tablas
    }

    it('por defecto avisa (cierre del organizador)', async () => {
      conEquipos()
      await closeTournament(mockSupabase, 't1')
      expect(vi.mocked(pushRoundUpdate).mock.calls.map(c => c[1])).toEqual(['AAA', 'BBB'])
      // One final for the tournament's followers, not one board per closed card.
      expect(vi.mocked(pushRoundUpdate).mock.calls.every(c => c[4]?.skipTournamentFanOut === true)).toBe(true)
    })

    it('con avisarSeguidores: false no avisa, pero congela y cierra igual (cierre automático)', async () => {
      const { rondas_libres, tournaments } = conEquipos()
      await closeTournament(mockSupabase, 't1', { avisarSeguidores: false })
      expect(pushRoundUpdate).not.toHaveBeenCalled()
      expect(rondas_libres.update).toHaveBeenCalledWith({ estado: 'finalizada' })
      expect(tournaments.update).toHaveBeenCalledWith({ status: 'closed' })
      expect(start).toHaveBeenCalled()
    })

    it('the final to whoever follows the tournament goes out anyway, after the response: never before the close nor its history', async () => {
      const { tournaments } = conEquipos()
      await closeTournament(mockSupabase, 't1', { avisarSeguidores: false })
      expect(pushTournamentFinal).not.toHaveBeenCalled()
      expect(start).toHaveBeenCalledTimes(1)
      expect(tournaments.update).toHaveBeenCalledWith({ status: 'closed' })
      await runAfterResponse()
      expect(pushTournamentFinal).toHaveBeenCalledWith(mockSupabase, 't1')
    })

    it('llave: las tarjetas que cerró el cierre van a avanzar la llave después de responder, sin frenar el cierre', async () => {
      const { tournaments, rondas_libres } = conEquipos()
      rondas_libres.select = vi.fn(() => Promise.resolve({
        data: [{ id: 'r1', codigo: 'AAA', formato_juego: 'match_play' }, { id: 'r2', codigo: 'BBB', formato_juego: 'stroke_play' }], error: null,
      })) as never
      await closeTournament(mockSupabase, 't1')
      expect(tournaments.update).toHaveBeenCalledWith({ status: 'closed' })
      expect(avanzarLlaveTrasCerrarTarjetas).not.toHaveBeenCalled()
      await runAfterResponse()
      expect(avanzarLlaveTrasCerrarTarjetas).toHaveBeenCalledWith(mockSupabase, [
        { rondaId: 'r1', formato: 'match_play', estado: 'finalizada' },
        { rondaId: 'r2', formato: 'stroke_play', estado: 'finalizada' },
      ])
    })

    it('a failed tournament final is reported after the response', async () => {
      conEquipos()
      vi.mocked(pushTournamentFinal).mockRejectedValue(new Error('push down'))
      await closeTournament(mockSupabase, 't1')
      await runAfterResponse()
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'push.tournament-final' }))
    })
  })

  describe('historial', () => {
    function armar(cerradas: unknown[]) {
      const tournaments = makeBuilder({ error: null })
      mockFrom.mockImplementation((table: string) => ({
        rounds: makeBuilder({ data: cerradas, error: null }),
        tournament_groups: makeBuilder({ data: [], error: null }),
        tournaments,
      } as Record<string, unknown>)[table])
      return { tournaments }
    }

    it('arranca el workflow con las rondas que cerró, después de marcar el torneo cerrado', async () => {
      const { tournaments } = armar([{ id: 'a' }, { id: 'b' }])
      await closeTournament(mockSupabase, 't1')
      expect(start).toHaveBeenCalledWith(historialDelCierre, ['t1', ['a', 'b']])
      expect(tournaments.update.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(start).mock.invocationCallOrder[0])
      expect(guardarRondasDelCierre).not.toHaveBeenCalled()
    })

    it('si el workflow no arranca, lo reporta y guarda las rondas después de responder', async () => {
      armar([{ id: 'a' }])
      vi.mocked(start).mockRejectedValue(new Error('cola caída'))
      await expect(closeTournament(mockSupabase, 't1')).resolves.toBeUndefined()
      expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'torneo.historial-cierre', meta: { tournamentId: 't1' } }))
      expect(guardarRondasDelCierre).not.toHaveBeenCalled()
      await runAfterResponse()
      expect(guardarRondasDelCierre).toHaveBeenCalledWith('t1', ['a'])
    })
  })
})

describe('openTournament', () => {
  it('marca tournaments.status = open (abre inscripciones)', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await openTournament(mockSupabase, 't1')
    expect(mockFrom).toHaveBeenCalledWith('tournaments')
    expect(update).toHaveBeenCalledWith({ status: 'open' })
    expect(eq).toHaveBeenCalledWith('id', 't1')
  })

  it('propaga error', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: { message: 'denied' } })
    mockFrom.mockReturnValue({ update, eq })
    await expect(openTournament(mockSupabase, 't1')).rejects.toThrow('denied')
  })
})

describe('revertToDraft', () => {
  it('marca tournaments.status = draft (cierra inscripciones sin perder jugadores)', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await revertToDraft(mockSupabase, 't1')
    expect(update).toHaveBeenCalledWith({ status: 'draft' })
    expect(eq).toHaveBeenCalledWith('id', 't1')
  })
})

describe('cancelTournament', () => {
  it('marca tournaments.status = cancelled', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: null })
    mockFrom.mockReturnValue({ update, eq })
    await cancelTournament(mockSupabase, 't1')
    expect(update).toHaveBeenCalledWith({ status: 'cancelled' })
  })

  it('propaga error', async () => {
    const update = vi.fn().mockReturnThis()
    const eq = vi.fn().mockResolvedValue({ data: null, error: { message: 'denied' } })
    mockFrom.mockReturnValue({ update, eq })
    await expect(cancelTournament(mockSupabase, 't1')).rejects.toThrow('denied')
  })
})

describe('reopenTournament', () => {
  it('vuelve a in_progress y limpia las marcas del cierre automático, en el mismo UPDATE', async () => {
    const tablas = {
      tournaments: makeBuilder({ error: null }),
      rounds: makeBuilder({ error: null }),
      tournament_groups: makeBuilder({ data: [{ ronda_libre_id: 'r1' }], error: null }),
      rondas_libres: makeBuilder({ error: null }),
    }
    mockFrom.mockImplementation((table: string) => (tablas as Record<string, unknown>)[table])
    await reopenTournament(mockSupabase, 't1')
    expect(tablas.tournaments.update).toHaveBeenCalledWith({
      status: 'in_progress', aviso_cierre_enviado_at: null, cerrado_automaticamente_at: null,
    })
    expect(tablas.tournaments.eq).toHaveBeenCalledWith('id', 't1')
    expect(tablas.rounds.update).toHaveBeenCalledWith({ status: 'in_progress' })
    expect(tablas.rondas_libres.update).toHaveBeenCalledWith({ estado: 'en_curso' })
  })

  it('propaga error si no puede reabrir el torneo y no toca las rondas', async () => {
    const tablas = { tournaments: makeBuilder({ error: { message: 'RLS' } }), rounds: makeBuilder({ error: null }) }
    mockFrom.mockImplementation((table: string) => (tablas as Record<string, unknown>)[table])
    await expect(reopenTournament(mockSupabase, 't1')).rejects.toThrow('RLS')
    expect(tablas.rounds.update).not.toHaveBeenCalled()
  })
})

describe('reabrirTarjetaDelGrupo', () => {
  // Cada `from(tabla)` toma el siguiente builder de su cola: rondas_libres se usa dos veces (update y relectura).
  function tablasEnCola(colas: Record<string, ReturnType<typeof makeBuilder>[]>) {
    mockFrom.mockImplementation((table: string) => {
      const b = colas[table]?.shift()
      if (!b) throw new Error(`from(${table}) inesperado`)
      return b
    })
  }

  it('reabre SOLO la ronda libre del grupo, si estaba finalizada, buscando el grupo con su torneo', async () => {
    const grupo = makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })
    const update = makeBuilder({ data: [{ id: 'r1' }], error: null })
    tablasEnCola({ tournament_groups: [grupo], rondas_libres: [update], tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })] })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('reabierta')
    expect(grupo.eq).toHaveBeenCalledWith('id', 'g1')
    expect(grupo.eq).toHaveBeenCalledWith('tournament_id', 't1')
    expect(update.update).toHaveBeenCalledWith({ estado: 'en_curso' })
    expect(update.in).toHaveBeenCalledWith('id', ['r1'])
    expect(update.eq).toHaveBeenCalledWith('estado', 'finalizada')
  })

  it.each(['closed', 'official'])('carrera con el cierre: si el torneo quedó %s mientras se reabría, la tarjeta vuelve a finalizada', async (status) => {
    const vuelta = makeBuilder({ error: null })
    tablasEnCola({
      tournament_groups: [makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })],
      rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null }), vuelta],
      tournaments: [makeBuilder({ data: { status }, error: null })],
    })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('torneo_cerrado')
    expect(vuelta.update).toHaveBeenCalledWith({ estado: 'finalizada' })
    expect(vuelta.eq).toHaveBeenCalledWith('id', 'r1')
    expect(vuelta.eq).toHaveBeenCalledWith('estado', 'en_curso')
  })

  it('carrera con el cierre: si la vuelta a finalizada falla, lanza (no responde éxito)', async () => {
    tablasEnCola({
      tournament_groups: [makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })],
      rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null }), makeBuilder({ error: { message: 'no volvió' } })],
      tournaments: [makeBuilder({ data: { status: 'closed' }, error: null })],
    })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('no volvió')
  })

  it('idempotente: con la tarjeta ya en curso no escribe nada y dice ya_en_curso', async () => {
    tablasEnCola({
      tournament_groups: [makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })],
      rondas_libres: [makeBuilder({ data: [], error: null }), makeBuilder({ data: { estado: 'en_curso' }, error: null })],
    })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('ya_en_curso')
  })

  it('sin_tarjeta: el grupo no es de ese torneo (o no existe) y no toca ninguna ronda', async () => {
    tablasEnCola({ tournament_groups: [makeBuilder({ data: null, error: null })] })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g-ajeno')).resolves.toBe('sin_tarjeta')
    expect(mockFrom).not.toHaveBeenCalledWith('rondas_libres')
  })

  it('sin_tarjeta: el grupo todavía no tiene tarjeta', async () => {
    tablasEnCola({ tournament_groups: [makeBuilder({ data: { ronda_libre_id: null }, error: null })] })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('sin_tarjeta')
  })

  it('sin_tarjeta: la ronda ya no está', async () => {
    tablasEnCola({
      tournament_groups: [makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })],
      rondas_libres: [makeBuilder({ data: [], error: null }), makeBuilder({ data: null, error: null })],
    })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('sin_tarjeta')
  })

  describe('llave de match play: la tarjeta de un cruce que ya avanzó', () => {
    const cruce = { id: 'm0', ganador_player_id: 'p1', decision: 'jugado' }
    const conCruce = (c: unknown = cruce) => makeBuilder({ data: { ronda_libre_id: 'r1', tournament_bracket_matches: c }, error: null })
    beforeEach(() => {
      mockDeshacerAlReabrir.mockReset().mockResolvedValue('deshecha')
      mockSiguienteEnJuego.mockReset().mockResolvedValue(false)
    })

    it('el grupo y su cruce se leen en UNA consulta; pre-chequeo, se reabre, se relee el cruce y se deshace la decisión', async () => {
      const grupo = makeBuilder({ data: { ronda_libre_id: 'r1', tournament_bracket_matches: [cruce] }, error: null })
      tablasEnCola({
        tournament_groups: [grupo, conCruce()],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null })],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('reabierta')
      expect(grupo.select).toHaveBeenCalledWith('ronda_libre_id, tournament_bracket_matches(id, ganador_player_id, decision)')
      expect(mockSiguienteEnJuego).toHaveBeenCalledWith(mockSupabase, cruce)
      expect(mockDeshacerAlReabrir).toHaveBeenCalledWith(mockSupabase, cruce)
    })

    it('pre-chequeo: el siguiente ya se decidió o tiene tarjeta jugada → siguiente_jugado SIN tocar la tarjeta', async () => {
      mockSiguienteEnJuego.mockResolvedValue(true)
      tablasEnCola({ tournament_groups: [conCruce()] })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('siguiente_jugado')
      expect(mockFrom).not.toHaveBeenCalledWith('rondas_libres')
      expect(mockDeshacerAlReabrir).not.toHaveBeenCalled()
    })

    it('el comité decidió el cruce → decidido_por_el_comite SIN tocar la tarjeta ni mirar el siguiente', async () => {
      tablasEnCola({ tournament_groups: [conCruce({ id: 'm0', ganador_player_id: 'p1', decision: 'comite' })] })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('decidido_por_el_comite')
      expect(mockFrom).not.toHaveBeenCalledWith('rondas_libres')
      expect(mockSiguienteEnJuego).not.toHaveBeenCalled()
      expect(mockDeshacerAlReabrir).not.toHaveBeenCalled()
    })

    it('un cruce con decisión \'comite\' ya deshecha (sin ganador) se reabre como cualquiera', async () => {
      tablasEnCola({
        tournament_groups: [conCruce({ id: 'm0', ganador_player_id: null, decision: null }), conCruce({ id: 'm0', ganador_player_id: null, decision: null })],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null })],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('reabierta')
    })

    it('el comité decidió entre el pre-chequeo y la reapertura → la tarjeta vuelve a finalizada, nada se deshace', async () => {
      const vuelta = makeBuilder({ error: null })
      tablasEnCola({
        tournament_groups: [conCruce({ id: 'm0', ganador_player_id: null, decision: null }), conCruce([{ id: 'm0', ganador_player_id: 'p2', decision: 'comite' }])],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null }), vuelta],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('decidido_por_el_comite')
      expect(vuelta.update).toHaveBeenCalledWith({ estado: 'finalizada' })
      expect(vuelta.eq).toHaveBeenCalledWith('estado', 'en_curso')
      expect(mockDeshacerAlReabrir).not.toHaveBeenCalled()
    })

    it('el pre-chequeo falla → lanza sin tocar la tarjeta', async () => {
      mockSiguienteEnJuego.mockRejectedValue(new Error('caída'))
      tablasEnCola({ tournament_groups: [conCruce()] })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('caída')
      expect(mockFrom).not.toHaveBeenCalledWith('rondas_libres')
    })

    it('el cruce cambió entre la lectura y la reapertura → deshace con el cruce RELEÍDO', async () => {
      const despues = { id: 'm0', ganador_player_id: 'p2', decision: 'desempate' }
      tablasEnCola({
        tournament_groups: [conCruce(), conCruce([despues])],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null })],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('reabierta')
      expect(mockDeshacerAlReabrir).toHaveBeenCalledWith(mockSupabase, despues)
    })

    it('la relectura del cruce falla → la tarjeta vuelve a finalizada y lanza', async () => {
      const vuelta = makeBuilder({ error: null })
      tablasEnCola({
        tournament_groups: [conCruce(), makeBuilder({ data: null, error: { message: 'relectura' } })],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null }), vuelta],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('relectura')
      expect(vuelta.update).toHaveBeenCalledWith({ estado: 'finalizada' })
      expect(mockDeshacerAlReabrir).not.toHaveBeenCalled()
    })

    it('el match siguiente ya se jugó → la tarjeta vuelve a finalizada y responde siguiente_jugado', async () => {
      mockDeshacerAlReabrir.mockResolvedValue('siguiente-jugado')
      const vuelta = makeBuilder({ error: null })
      tablasEnCola({
        tournament_groups: [conCruce(), conCruce()],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null }), vuelta],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('siguiente_jugado')
      expect(vuelta.update).toHaveBeenCalledWith({ estado: 'finalizada' })
      expect(vuelta.eq).toHaveBeenCalledWith('estado', 'en_curso')
    })

    it('deshacer falla → la tarjeta vuelve a finalizada y lanza (nunca abierta con el ganador viejo avanzado)', async () => {
      mockDeshacerAlReabrir.mockRejectedValue(new Error('caída'))
      const vuelta = makeBuilder({ error: null })
      tablasEnCola({
        tournament_groups: [conCruce(), conCruce()],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null }), vuelta],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('caída')
      expect(vuelta.update).toHaveBeenCalledWith({ estado: 'finalizada' })
    })

    it('base sin la relación con los cruces (PGRST200) → relee sin ella y reabre como siempre', async () => {
      const sinRelacion = makeBuilder({ data: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'tournament_groups' and 'tournament_bracket_matches'" } })
      const plano = makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })
      tablasEnCola({
        tournament_groups: [sinRelacion, plano],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null })],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('reabierta')
      expect(plano.select).toHaveBeenCalledWith('ronda_libre_id')
      expect(mockDeshacerAlReabrir).toHaveBeenCalledWith(mockSupabase, null)
    })

    it('un PGRST200 que NO es la relación de la llave → lanza (no se disfraza de base sin llave)', async () => {
      tablasEnCola({ tournament_groups: [makeBuilder({ data: null, error: { code: 'PGRST200', message: "Could not find a relationship between 'tournament_groups' and 'otra'" } })] })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('otra')
    })

    it('torneo sin llave (grupo sin cruce): ni pre-chequeo con efecto ni relectura del grupo', async () => {
      tablasEnCola({
        tournament_groups: [conCruce(null)],
        rondas_libres: [makeBuilder({ data: [{ id: 'r1' }], error: null })],
        tournaments: [makeBuilder({ data: { status: 'in_progress' }, error: null })],
      })
      await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).resolves.toBe('reabierta')
      expect(mockFrom.mock.calls.filter(([t]) => t === 'tournament_groups')).toHaveLength(1)
    })
  })

  it('propaga el error de la base (lectura del grupo o update)', async () => {
    tablasEnCola({ tournament_groups: [makeBuilder({ data: null, error: { message: 'caída' } })] })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('caída')
    tablasEnCola({
      tournament_groups: [makeBuilder({ data: { ronda_libre_id: 'r1' }, error: null })],
      rondas_libres: [makeBuilder({ data: null, error: { message: 'rls' } })],
    })
    await expect(reabrirTarjetaDelGrupo(mockSupabase, 't1', 'g1')).rejects.toThrow('rls')
  })
})

describe('reopenTournament: solo reabre tarjetas finalizadas', () => {
  it('filtra por estado finalizada (misma fuente que reabrir una tarjeta)', async () => {
    const tablas = {
      tournaments: makeBuilder({ error: null }),
      rounds: makeBuilder({ error: null }),
      tournament_groups: makeBuilder({ data: [{ ronda_libre_id: 'r1' }, { ronda_libre_id: 'r2' }], error: null }),
      rondas_libres: makeBuilder({ data: [], error: null }),
    }
    mockFrom.mockImplementation((table: string) => (tablas as Record<string, unknown>)[table])
    await reopenTournament(mockSupabase, 't1')
    expect(tablas.rondas_libres.in).toHaveBeenCalledWith('id', ['r1', 'r2'])
    expect(tablas.rondas_libres.eq).toHaveBeenCalledWith('estado', 'finalizada')
  })
})

describe('deleteTournament', () => {
  const rpc = vi.fn()
  const svc = { rpc } as unknown as Parameters<typeof deleteTournament>[0]
  beforeEach(() => {
    rpc.mockReset()
    vi.mocked(start).mockReset().mockResolvedValue(undefined as never)
    vi.mocked(after).mockClear()
    vi.mocked(recalculateIndices).mockClear()
  })

  it('deletes through the RPC and recalculates the Índice of who lost history cards in the workflow', async () => {
    rpc.mockResolvedValue({ data: ['u1', 'u2'], error: null })
    await expect(deleteTournament(svc, 't1')).resolves.toBe('deleted')
    expect(rpc).toHaveBeenCalledWith('delete_tournament', { p_tournament_id: 't1' })
    expect(start).toHaveBeenCalledWith(recalculateIndicesWorkflow, ['t1', ['u1', 'u2']])
    expect(after).not.toHaveBeenCalled()
  })

  it('if the workflow does not start, recalculates after the response and reports it', async () => {
    rpc.mockResolvedValue({ data: ['u1'], error: null })
    vi.mocked(start).mockRejectedValue(new Error('no workflow'))
    await expect(deleteTournament(svc, 't1')).resolves.toBe('deleted')
    expect(captureError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ context: 'torneo.indice-tras-borrado' }))
    const scheduled = vi.mocked(after).mock.calls[0][0] as () => Promise<unknown>
    await scheduled()
    expect(recalculateIndices).toHaveBeenCalledWith('t1', ['u1'])
  })

  it('without history cards, nothing to recalculate', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await expect(deleteTournament(svc, 't1')).resolves.toBe('deleted')
    expect(start).not.toHaveBeenCalled()
  })

  it("'closed' when the tournament got closed meanwhile", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'A closed tournament cannot be deleted', details: 'tournament_closed' } })
    await expect(deleteTournament(svc, 't1')).resolves.toBe('closed')
  })

  it('any other error throws: nothing was deleted (one transaction)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom', details: null } })
    await expect(deleteTournament(svc, 't1')).rejects.toThrow('boom')
    expect(start).not.toHaveBeenCalled()
  })
})

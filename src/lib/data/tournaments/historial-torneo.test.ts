import { describe, it, expect, vi } from 'vitest'
import { guardarRondaDeTorneoEnHistorial, tarjetaDeTorneo } from './historial-torneo'
import { captureError } from '@/lib/error-tracking'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => undefined) }))

/** `ventana`: lo que devuelve la lectura ordenada de `historical_rounds` (la ventana del índice del día); sin ella, nada. */
type Respuesta = { data?: unknown; error?: unknown; count?: number; errorInsert?: unknown; ventana?: unknown[] }

/** Cliente falso: cada `from(tabla)` resuelve `porTabla[tabla]` al hacer await; captura los insert, update, delete, eq y cada consulta con sus filtros. */
function fake(porTabla: Record<string, Respuesta>) {
  const insertados: Record<string, unknown>[] = []
  const actualizados: Record<string, unknown>[] = []
  const borrados: string[] = []
  const lecturas: Array<{ tabla: string; select?: string }> = []
  const filtros: Array<[tabla: string, columna: string, valor: unknown]> = []
  const consultas: Array<{ tabla: string; select?: string; ordenada?: boolean; filtros: Array<[columna: string, valor: unknown]> }> = []
  const sb = {
    insertados,
    actualizados,
    borrados,
    lecturas,
    filtros,
    consultas,
    rpc: vi.fn(async (): Promise<{ data: null; error: { message: string; code: string } | null }> => ({ data: null, error: null })),
    from(tabla: string) {
      const consulta: (typeof consultas)[number] = { tabla, filtros: [] }
      consultas.push(consulta)
      const proxy: Record<string, unknown> = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
            Promise.resolve({
              data: null, error: null,
              ...(consulta.ordenada && tabla === 'historical_rounds' ? { data: porTabla[tabla]?.ventana ?? [] } : porTabla[tabla] ?? {}),
            }).then(ok, ko)
          if (prop === 'insert') return (payload: Record<string, unknown>) => {
            insertados.push(payload)
            return Promise.resolve({ data: null, error: porTabla[tabla]?.errorInsert ?? null })
          }
          if (prop === 'update') return (payload: Record<string, unknown>) => { actualizados.push(payload); return proxy }
          if (prop === 'delete') return () => { borrados.push(tabla); return proxy }
          if (prop === 'select') return (cols?: string) => { lecturas.push({ tabla, select: cols }); consulta.select ??= cols; return proxy }
          if (prop === 'order') return () => { consulta.ordenada = true; return proxy }
          if (prop === 'eq') return (columna: string, valor: unknown) => { filtros.push([tabla, columna, valor]); consulta.filtros.push([columna, valor]); return proxy }
          return () => proxy
        },
      })
      return proxy
    },
  }
  return sb
}

const PAR: Record<number, number> = { 1: 4, 2: 4, 3: 3, 4: 5, 5: 4, 6: 3, 7: 4, 8: 4, 9: 5, 10: 4, 11: 3, 12: 4, 13: 4, 14: 3, 15: 4, 16: 4, 17: 5, 18: 5 }
const H18 = Array.from({ length: 18 }, (_, i) => i + 1)
const CATALOGO = H18.map(n => ({ numero: n, par: PAR[n], stroke_index: n, recorrido: null }))
const dif = (gross: number, holes = 18) => holes <= 9
  ? parseFloat((((gross - 71.3 / 2) * 113 / 128) * 2).toFixed(2))
  : parseFloat(((gross - 71.3) * 113 / 128).toFixed(2))

// 18 bogeys con un 11 en el hoyo 4 (par 5, SI 4): bruto 95. Índice 12 → CH 13 → tope 8 → ajustado 92.
const golpes = H18.map(h => PAR[h] + 1); golpes[3] = 11
const holeScores = (hoyos: number[]) => hoyos.map(h => ({ hole_number: h, gross_score: golpes[h - 1], par: PAR[h] }))
// La cancha llega embebida en el torneo, como la trae `fetchLegacyHcpContext` (sin tees de catálogo:
// los ratings salen de la cancha). `fedegolf_club_id: null` → sin variante de género que buscar.
const CANCHA = {
  id: 'c1', nombre: 'Los Leones', fedegolf_club_id: null, par_total: 72, slope_rating: 128, course_rating: 71.3,
  course_tees: [] as unknown[],
}
const torneo = (extra: Record<string, unknown> = {}) => ({
  id: 't1', afecta_estadisticas: true, course_id: 'c1', hole_count: 18, date_start: '2026-10-01', total_rounds: 1,
  tees: 'azul', formato_juego: 'stroke_play', modo_juego: 'gross', hcp_calc_mode: 'whs', courses: CANCHA, ...extra,
})
// `closed_at`: el jugador la finalizó. Null: la cerró el cierre del torneo.
const ronda = (extra: Record<string, unknown> = {}): Respuesta => ({
  data: { player_id: 'p1', round_number: 1, total_gross: 95, tournament_id: 't1', closed_at: '2026-10-01T15:00:00Z', ...extra },
})
const tablas = (extra: Record<string, Respuesta> = {}): Record<string, Respuesta> => ({
  rounds: ronda(),
  tournaments: { data: torneo() },
  players: { data: { user_id: 'u1' } },
  courses: { data: { nombre: 'Los Leones' } },
  hole_scores: { data: holeScores(H18) },
  course_holes: { data: CATALOGO },
  profiles: { data: { indice: 12 } },
  historical_rounds: { count: 3 },
  ...extra,
})

describe('guardarRondaDeTorneoEnHistorial — WHS 3.1 (#545)', () => {
  it('el diferencial sale del gross ajustado; persiste par_per_hole, metadata.hoyos y adjusted_gross', async () => {
    const sb = fake(tablas())
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const fila = sb.insertados[0]
    expect(fila.total_gross).toBe(95)
    expect(fila.adjusted_gross).toBe(92)
    expect(fila.diferencial).toBe(dif(92))
    expect(fila.holes_played).toBe(18)
    expect(fila.par_per_hole).toEqual(Object.fromEntries(H18.map(h => [String(h), PAR[h]])))
    const meta = fila.metadata as { hoyos: number[]; ajuste_whs: { course_hcp: number; indice: number } }
    expect(meta.hoyos).toEqual(H18)
    expect(meta.ajuste_whs).toMatchObject({ course_hcp: 13, indice: 12 })
  })

  it('la fila lleva la ronda del torneo como clave: otra ronda del mismo día y total no choca con ella', async () => {
    const sb = fake(tablas())
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect((sb.insertados[0].metadata as { tournament_round_id: string }).tournament_round_id).toBe('r1')
  })

  it('el torneo se cerró días después (cierre manual o automático): played_at es la fecha de la ronda, no la del cierre', async () => {
    const sb = fake(tablas({ rounds: ronda({ closed_at: null }) }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].played_at).toBe('2026-10-01')
  })

  it('ronda 2 sin fecha cargada, cerrada por el cierre: played_at es el último día del torneo, no el inicio', async () => {
    const sb = fake(tablas({
      rounds: ronda({ closed_at: null, round_number: 2 }),
      tournaments: { data: torneo({ total_rounds: 2, date_end: '2026-10-02' }) },
      tournament_rounds: { data: [] },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].played_at).toBe('2026-10-02')
  })

  it('el jugador la finalizó a las 23:00 de Chile: played_at es ese día, no el de UTC', async () => {
    const sb = fake(tablas({ rounds: ronda({ closed_at: '2026-10-02T02:00:00Z' }) }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].played_at).toBe('2026-10-01')
  })

  it('volver a finalizar la ronda tras reabrir el torneo corrige su fila: no agrega otra ni cambia fecha ni privacidad', async () => {
    const sb = fake(tablas({ historical_rounds: { count: 3, data: { id: 'h1', user_id: 'u1' } } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados).toHaveLength(0)
    expect(sb.actualizados).toHaveLength(1)
    expect(sb.actualizados[0]).toMatchObject({
      total_gross: 95, adjusted_gross: 92, formato_juego: 'stroke_play', modo_juego: 'gross', metadata: { tournament_round_id: 'r1' },
    })
    expect(sb.actualizados[0]).not.toHaveProperty('played_at')
    expect(sb.actualizados[0]).not.toHaveProperty('privacy')
    expect(sb.actualizados[0]).not.toHaveProperty('notes')
    expect(sb.actualizados[0]).not.toHaveProperty('excluded_from_handicap')
    // La fila previa se busca sólo por la ronda (la clave del índice único) y el update toca sólo esa fila.
    expect(sb.consultas.find(c => c.select === 'id, user_id, played_at, created_at')?.filtros).toEqual([['metadata->>tournament_round_id', 'r1']])
    expect(sb.filtros).toContainEqual(['historical_rounds', 'id', 'h1'])
  })

  it('volver a finalizar la ronda topa con el índice del día en que se jugó, no con el de hoy', async () => {
    const indice_historial = { data: [{ indice: 12, fecha: '2026-09-01T12:00:00Z' }, { indice: 20, fecha: '2026-10-20T12:00:00Z' }] }
    const conPrevia = fake(tablas({
      indice_historial,
      profiles: { data: { indice: 20 } },
      historical_rounds: { data: { id: 'h1', user_id: 'u1', played_at: '2026-09-15', created_at: '2026-09-15T22:00:00Z' } },
    }))
    await guardarRondaDeTorneoEnHistorial(conPrevia as never, 'r1')
    // Índice 12 → CH 13 → tope del hoyo 4 = 8 → 92 (con el 20 de hoy: CH 22 → tope 9 → 93)
    expect(conPrevia.actualizados[0]).toMatchObject({ adjusted_gross: 92, metadata: { ajuste_whs: { indice: 12 } } })

    // La primera vez, el del día en que el jugador la finalizó (25-oct: ya con el 20).
    const primeraVez = fake(tablas({ indice_historial, profiles: { data: { indice: 20 } }, rounds: ronda({ closed_at: '2026-10-25T15:00:00Z' }) }))
    await guardarRondaDeTorneoEnHistorial(primeraVez as never, 'r1')
    expect(primeraVez.insertados[0]).toMatchObject({ adjusted_gross: 93, metadata: { ajuste_whs: { indice: 20 } } })
  })

  it('el jugador quedó vinculado a otra cuenta: la fila pasa a la nueva sin lo que eligió la anterior y se recalcula el índice de las dos', async () => {
    const sb = fake(tablas({ historical_rounds: { count: 3, data: { id: 'h1', user_id: 'u0' } } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados).toHaveLength(0)
    expect(sb.actualizados[0]).toMatchObject({ user_id: 'u1', privacy: 'private', notes: null, excluded_from_handicap: false })
    expect(sb.rpc).toHaveBeenCalledWith('calcular_indice_golfers', { p_user_id: 'u1' })
    expect(sb.rpc).toHaveBeenCalledWith('calcular_indice_golfers', { p_user_id: 'u0' })
  })

  const duplicada = (indice: string) => ({ code: '23505', message: `duplicate key value violates unique constraint "${indice}"` })

  it('otra finalización simultánea de la ronda ya guardó la fila (23505 del índice de la ronda): no se reporta como error', async () => {
    vi.mocked(captureError).mockClear()
    const sb = fake(tablas({ historical_rounds: { count: 3, errorInsert: duplicada('ux_historical_rounds_tournament_round') } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados).toHaveLength(1)
    expect(captureError).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'torneo.historial-insert' }))
  })

  it('un 23505 de otro índice (el viejo de día, cancha y total) lanza: la tarjeta no entró', async () => {
    const sb = fake(tablas({ historical_rounds: { count: 3, errorInsert: duplicada('uq_historical_user_date_course_gross') } }))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toMatchObject({ code: '23505' })
    expect(sb.rpc).not.toHaveBeenCalled()
  })

  it('si falla la lectura de la fila previa, lanza sin escribir', async () => {
    const sb = fake(tablas({ historical_rounds: { error: { message: 'timeout' } } }))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toMatchObject({ message: 'timeout' })
    expect(sb.insertados).toHaveLength(0)
    expect(sb.actualizados).toHaveLength(0)
  })

  it('si falla el borrado de la fila de una ronda sin golpes, lanza', async () => {
    const sb = fake(tablas({ rounds: ronda({ total_gross: 0 }), historical_rounds: { error: { message: 'timeout' } } }))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toMatchObject({ message: 'timeout' })
  })

  it('una ronda que ya no existe no se guarda ni lanza', async () => {
    const sb = fake(tablas({ rounds: { data: null } }))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).resolves.toEqual([])
    expect(sb.insertados).toHaveLength(0)
  })

  it('volver a finalizar la ronda sin golpes tras reabrir el torneo borra su fila y recalcula el índice', async () => {
    const sb = fake(tablas({
      rounds: ronda({ total_gross: 0 }),
      historical_rounds: { data: [{ user_id: 'u1' }] },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados).toHaveLength(0)
    expect(sb.actualizados).toHaveLength(0)
    expect(sb.borrados).toEqual(['historical_rounds'])
    expect(sb.filtros).toContainEqual(['historical_rounds', 'metadata->>tournament_round_id', 'r1'])
    expect(sb.rpc).toHaveBeenCalledWith('calcular_indice_golfers', { p_user_id: 'u1' })
  })

  it('el índice del tope sale del perfil del jugador (nunca un 18 inventado): sin índice → par + 5', async () => {
    const sb = fake(tablas({ profiles: { data: { indice: null } } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    // tope del hoyo 4 = 5 + 5 = 10 → ajustado 94 (con un índice 18 inventado: CH 20 → tope 8 → 92)
    expect(sb.insertados[0].adjusted_gross).toBe(94)
    expect(sb.lecturas.some(l => l.tabla === 'profiles')).toBe(true)
  })

  it('el índice del tope es el registrado en el torneo (el del día), no el del perfil de hoy', async () => {
    const sb = fake(tablas({
      players: { data: { user_id: 'u1', handicap_at_registration: 14 } },
      profiles: { data: { indice: 10 } },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    // CH = 14 × 128/113 + (71.3 − 72) = 15.2 → 15 (con el 10 del perfil: 10.6 → 11)
    const meta = sb.insertados[0].metadata as { ajuste_whs: { course_hcp: number; indice: number } }
    expect(meta.ajuste_whs).toMatchObject({ indice: 14, course_hcp: 15 })
    expect(sb.lecturas.find(l => l.tabla === 'players')?.select).toContain('handicap_at_registration')
  })

  it('torneo raw/legacy: handicap_at_registration es un course handicap, NO un índice → el del perfil', async () => {
    for (const modo of ['raw', null]) {
      const sb = fake(tablas({
        tournaments: { data: torneo({ hcp_calc_mode: modo }) },
        players: { data: { user_id: 'u1', handicap_at_registration: 15 } },
        profiles: { data: { indice: 10 } },
      }))
      await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
      const meta = sb.insertados[0].metadata as { ajuste_whs: { course_hcp: number; indice: number } }
      expect(meta.ajuste_whs).toMatchObject({ indice: 10, course_hcp: 11 })
      expect(sb.lecturas.find(l => l.tabla === 'tournaments')?.select).toContain('hcp_calc_mode')
    }
  })

  it('sin índice registrado en el torneo: el del perfil', async () => {
    const sb = fake(tablas({
      players: { data: { user_id: 'u1', handicap_at_registration: null } },
      profiles: { data: { indice: 10 } },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const meta = sb.insertados[0].metadata as { ajuste_whs: { course_hcp: number; indice: number } }
    expect(meta.ajuste_whs).toMatchObject({ indice: 10, course_hcp: 11 })
  })

  it('torneo de 9 hoyos: tarjeta de 9 con su diferencial de 9 (antes se infería por el gross)', async () => {
    const nueve = H18.slice(0, 9)
    const sb = fake(tablas({
      tournaments: { data: torneo({ hole_count: 9 }) },
      rounds: ronda({ total_gross: 50 }),
      hole_scores: { data: holeScores(nueve) },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const fila = sb.insertados[0]
    expect(fila.scores).toHaveLength(9)
    expect(fila.holes_played).toBe(9)
    // 9 hoyos: bruto 50 (hoyo 4 con 11); CH 9h con CR/2 = round(6 + (35.65 − 36)) = 6 → tope 5+2+1 = 8 → 47
    expect(fila.adjusted_gross).toBe(47)
    expect(fila.diferencial).toBe(dif(47, 9))
  })

  it('bola compartida (scramble): diferencial null', async () => {
    const sb = fake(tablas({ tournaments: { data: torneo({ formato_juego: 'scramble' }) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].diferencial).toBeNull()
  })

  it('tarjeta a medias (retiro tras 12 hoyos): sin diferencial', async () => {
    const sb = fake(tablas({ hole_scores: { data: holeScores(H18.slice(0, 12)) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].holes_played).toBe(12)
    expect(sb.insertados[0].diferencial).toBeNull()
  })

  it('torneo de 18 jugado sólo el front 9: score de 9 con diferencial', async () => {
    const sb = fake(tablas({
      rounds: ronda({ total_gross: 50 }),
      hole_scores: { data: holeScores(H18.slice(0, 9)) },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].holes_played).toBe(9)
    expect(sb.insertados[0].diferencial).not.toBeNull()
  })

  it('9 hoyos sueltos de las dos mitades (1-5 y 10-13): no son un score de 9, sin diferencial', async () => {
    const sb = fake(tablas({
      rounds: ronda({ total_gross: 44 }),
      hole_scores: { data: holeScores([1, 2, 3, 4, 5, 10, 11, 12, 13]) },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0].holes_played).toBe(9)
    expect(sb.insertados[0].diferencial).toBeNull()
  })

  it('si la lectura de los golpes falla, lanza: no guarda una tarjeta vacía ni toca la fila que haya', async () => {
    const sb = fake(tablas({ hole_scores: { error: { message: 'timeout' } } }))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toMatchObject({ message: 'timeout' })
    expect(sb.insertados).toHaveLength(0)
    expect(sb.actualizados).toHaveLength(0)
    expect(sb.borrados).toHaveLength(0)
  })

  it('si la lectura de la ronda falla, lanza: no la da por inexistente', async () => {
    const sb = fake(tablas({ rounds: { error: { message: 'timeout' } } }))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toMatchObject({ message: 'timeout' })
    expect(sb.insertados).toHaveLength(0)
    expect(sb.borrados).toHaveLength(0)
  })

  it('devuelve la cuenta y recalcula su índice sin esperarlo, para no bloquear la finalización', async () => {
    const sb = fake(tablas())
    sb.rpc.mockImplementation(() => new Promise(() => {}))
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).resolves.toEqual(['u1'])
    expect(sb.rpc).toHaveBeenCalledWith('calcular_indice_golfers', { p_user_id: 'u1' })
  })

  it('un índice que no se recalcula no hace fallar la finalización', async () => {
    const sb = fake(tablas())
    sb.rpc.mockResolvedValue({ data: null, error: { message: 'timeout', code: '' } })
    await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).resolves.toEqual(['u1'])
  })

  describe('con recalcularElIndice: false devuelve las cuentas por recalcular sin recalcularlas', () => {
    const sinRecalcular = (sb: ReturnType<typeof fake>) =>
      guardarRondaDeTorneoEnHistorial(sb as never, 'r1', { recalcularElIndice: false })

    it('la del jugador', async () => {
      const sb = fake(tablas())
      await expect(sinRecalcular(sb)).resolves.toEqual(['u1'])
      expect(sb.rpc).not.toHaveBeenCalled()
    })

    it('la fila pasó a otra cuenta: las dos', async () => {
      const sb = fake(tablas({ historical_rounds: { count: 3, data: { id: 'h1', user_id: 'u0' } } }))
      await expect(sinRecalcular(sb)).resolves.toEqual(['u1', 'u0'])
      expect(sb.rpc).not.toHaveBeenCalled()
    })

    it('la de la fila que borró una ronda sin golpes', async () => {
      const sb = fake(tablas({ rounds: ronda({ total_gross: 0 }), historical_rounds: { data: [{ user_id: 'u1' }] } }))
      await expect(sinRecalcular(sb)).resolves.toEqual(['u1'])
      expect(sb.rpc).not.toHaveBeenCalled()
    })

    it('ninguna si el jugador no tiene cuenta, sin escribir', async () => {
      const sb = fake(tablas({ players: { data: { user_id: null } } }))
      await expect(sinRecalcular(sb)).resolves.toEqual([])
      expect(sb.insertados).toHaveLength(0)
      expect(sb.actualizados).toHaveLength(0)
      expect(sb.borrados).toHaveLength(0)
    })

    it('la del jugador aunque otra finalización simultánea haya guardado la fila', async () => {
      const sb = fake(tablas({ historical_rounds: { count: 3, errorInsert: duplicada('ux_historical_rounds_tournament_round') } }))
      await expect(sinRecalcular(sb)).resolves.toEqual(['u1'])
    })
  })

  describe('el cierre del torneo cerró la ronda sin que el jugador la finalizara', () => {
    it('completa: entra al historial', async () => {
      const sb = fake(tablas({ rounds: ronda({ closed_at: null }) }))
      await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
      expect(sb.insertados).toHaveLength(1)
      expect(sb.insertados[0].holes_played).toBe(18)
      expect(sb.borrados).toHaveLength(0)
    })

    it.each([
      ['la ida', H18.slice(0, 9)],
      ['la vuelta', H18.slice(9)],
    ])('torneo de 18 con sólo %s: entra como score de 9', async (_, hoyos) => {
      const sb = fake(tablas({ rounds: ronda({ total_gross: 50, closed_at: null }), hole_scores: { data: holeScores(hoyos) } }))
      await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
      expect(sb.insertados).toHaveLength(1)
      expect(sb.insertados[0].holes_played).toBe(9)
    })

    it.each([
      ['a medias (12 hoyos)', H18.slice(0, 12)],
      ['9 hoyos de las dos mitades', [1, 2, 3, 4, 5, 10, 11, 12, 13]],
    ])('%s: no entra y la fila que tenga la ronda queda como está', async (_, hoyos) => {
      const sb = fake(tablas({
        rounds: ronda({ closed_at: null }),
        hole_scores: { data: holeScores(hoyos) },
        historical_rounds: { data: { id: 'h1', user_id: 'u1' } },
      }))
      await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
      expect(sb.insertados).toHaveLength(0)
      expect(sb.actualizados).toHaveLength(0)
      expect(sb.borrados).toHaveLength(0)
      expect(sb.rpc).not.toHaveBeenCalled()
    })

    it('la misma tarjeta a medias que el jugador sí finalizó entra, sin diferencial', async () => {
      const sb = fake(tablas({ hole_scores: { data: holeScores(H18.slice(0, 12)) } }))
      await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
      expect(sb.insertados).toHaveLength(1)
      expect(sb.insertados[0].diferencial).toBeNull()
    })
  })

  it('torneo que no afecta estadísticas: no inserta y borra la fila que haya de la ronda', async () => {
    const sb = fake(tablas({ tournaments: { data: torneo({ afecta_estadisticas: false }) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados).toHaveLength(0)
    expect(sb.borrados).toEqual(['historical_rounds'])
    expect(sb.filtros).toContainEqual(['historical_rounds', 'metadata->>tournament_round_id', 'r1'])
  })
})

// "Azul" con dos filas (varones primero, damas después), como queda la lista de tees cuando la fila
// DAMAS llega por la variante de género: `resolvePlayerTee` elige por género entre las dos.
const tee = (id: string, nombre: string, genero: string, rating: number, slope: number, extra: Record<string, unknown> = {}) =>
  ({ id, nombre, genero, rating, slope, yardaje_total: null, ...extra })
const CANCHA_CON_TEES = {
  ...CANCHA,
  course_tees: [tee('az-m', 'azul', 'M', 71.3, 128), tee('az-f', 'azul', 'F', 74.1, 133), tee('bl-m', 'blanco', 'M', 69.8, 124)],
}
const conTees = (extra: Record<string, unknown> = {}) => ({ data: torneo({ courses: CANCHA_CON_TEES, ...extra }) })

describe('guardarRondaDeTorneoEnHistorial — CR/slope del tee del jugador (#525)', () => {
  it('una dama en un torneo de tee "azul" usa el azul de DAMAS, no la primera fila "azul" (varones)', async () => {
    const sb = fake(tablas({ tournaments: conTees(), players: { data: { user_id: 'u1', genero: 'F' } } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const fila = sb.insertados[0]
    expect(fila).toMatchObject({ course_rating: 74.1, slope_rating: 133 })
    expect(fila.diferencial).toBe(parseFloat((((fila.adjusted_gross as number) - 74.1) * 113 / 133).toFixed(2)))
  })

  it('la categoría Damas basta para saber el género', async () => {
    const sb = fake(tablas({
      tournaments: conTees(),
      players: { data: { user_id: 'u1', genero: null, categories: { default_tee_color: null, gender: 'F' } } },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ course_rating: 74.1, slope_rating: 133 })
  })

  it('el tee asignado al jugador gana sobre el del torneo', async () => {
    const sb = fake(tablas({ tournaments: conTees(), players: { data: { user_id: 'u1', genero: 'M', tee_id: 'bl-m' } } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ course_rating: 69.8, slope_rating: 124 })
    expect(sb.lecturas.find(l => l.tabla === 'players')?.select).toContain('tee_id')
  })

  it('el tee de la categoría gana sobre el del torneo', async () => {
    const sb = fake(tablas({
      tournaments: conTees(),
      players: { data: { user_id: 'u1', genero: 'M', categories: { default_tee_color: 'blanco', gender: null } } },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ course_rating: 69.8, slope_rating: 124 })
  })

  it('un tee sin rating no se mezcla con el slope de la cancha: usa el par CR/slope de la cancha entero', async () => {
    const sinRating = { ...CANCHA_CON_TEES, course_tees: [{ ...tee('az-m', 'azul', 'M', 0, 140), rating: null }] }
    const sb = fake(tablas({ tournaments: { data: torneo({ courses: sinRating }) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ course_rating: 71.3, slope_rating: 128 })
  })

  it('sin género conocido y dos "azul": gana la primera fila (la del torneo)', async () => {
    const sb = fake(tablas({ tournaments: conTees(), players: { data: { user_id: 'u1' } } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ course_rating: 71.3, slope_rating: 128 })
  })

  describe('la inscripción no dice el género (invitado que reclamó su jugador con una cuenta)', () => {
    const inscrito = (extra: Record<string, unknown> = {}) => ({ data: { user_id: 'u1', genero: null, ...extra } })
    const leyoElGenero = (sb: ReturnType<typeof fake>) => sb.lecturas.some(l => l.tabla === 'profiles' && l.select === 'genero')

    it('usa el de su perfil: una jugadora no suma con el rating de varones', async () => {
      const sb = fake(tablas({ tournaments: conTees(), players: inscrito(), profiles: { data: { indice: 12, genero: 'F' } } }))
      await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
      expect(sb.insertados[0]).toMatchObject({ course_rating: 74.1, slope_rating: 133 })
      expect(sb.consultas.find(c => c.tabla === 'profiles' && c.select === 'genero')?.filtros).toEqual([['id', 'u1']])
      // La inscripción no se toca: movería el neto de un torneo ya jugado.
      expect(sb.actualizados).toHaveLength(0)
    })

    it('un varón en un torneo de rojo no suma con el rojo de damas: usa el rating de la cancha', async () => {
      const conRojo = { ...CANCHA, course_tees: [tee('ro-f', 'rojo', 'F', 72.5, 125)] }
      const conPerfil = (genero: string) => fake(tablas({
        tournaments: { data: torneo({ courses: conRojo, tees: 'rojo' }) }, players: inscrito(), profiles: { data: { indice: 12, genero } },
      }))
      const varon = conPerfil('M'), dama = conPerfil('F')
      await guardarRondaDeTorneoEnHistorial(varon as never, 'r1')
      await guardarRondaDeTorneoEnHistorial(dama as never, 'r1')
      expect(varon.insertados[0]).toMatchObject({ course_rating: 71.3, slope_rating: 128 })
      expect(dama.insertados[0]).toMatchObject({ course_rating: 72.5, slope_rating: 125 })
    })

    it('el de la inscripción y el de la categoría mandan sobre el del perfil, y no se lee', async () => {
      for (const jugador of [inscrito({ genero: 'M' }), inscrito({ categories: { default_tee_color: null, gender: 'M' } })]) {
        const sb = fake(tablas({ tournaments: conTees(), players: jugador, profiles: { data: { indice: 12, genero: 'F' } } }))
        await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
        expect(sb.insertados[0]).toMatchObject({ course_rating: 71.3, slope_rating: 128 })
        expect(leyoElGenero(sb)).toBe(false)
      }
    })

    it('si el perfil no se puede leer, lanza sin escribir (el cierre y el reclamo la reintentan)', async () => {
      const sb = fake(tablas({ tournaments: conTees(), players: inscrito(), profiles: { data: null, error: { message: 'timeout' } } }))
      await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toThrow('género del perfil')
      expect(sb.insertados).toHaveLength(0)
    })
  })

  it('9 hoyos: el diferencial usa el CR/slope de 9 publicado del tee (el mismo del board), no CR/2', async () => {
    const conFront = { ...CANCHA, course_tees: [tee('az-m', 'azul', 'M', 71.3, 128, { front_course_rating: 35.9, front_slope_rating: 127 })] }
    const sb = fake(tablas({
      tournaments: { data: torneo({ hole_count: 9, courses: conFront }) },
      rounds: ronda({ total_gross: 50 }),
      hole_scores: { data: holeScores(H18.slice(0, 9)) },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const fila = sb.insertados[0]
    // La fila guarda lo publicado del tee; el diferencial, el de 9: (ajustado − 35.9) × 113 / 127, en escala de 18.
    expect(fila).toMatchObject({ course_rating: 71.3, slope_rating: 128 })
    const ajustado = fila.adjusted_gross as number
    expect(fila.diferencial).toBe(parseFloat((((ajustado - 35.9) * 113 / 127) * 2).toFixed(2)))
    // Los de 9 quedan en la fila: un recálculo posterior (corregir un hoyo, backfill) no parte el CR al medio.
    expect(fila.metadata).toMatchObject({ ratings_9h: { cr9h: 35.9, slope9h: 127 } })
  })

  it('cancha de 9 hoyos con el rating ya en escala de 9: no se parte al medio', async () => {
    // Par 36 de 9 hoyos reales, rating 35.2 (de 9). Con CR/2 sería 17.6 y el diferencial saldría ~+40.
    const nueveHoyos = { ...CANCHA, par_total: 36, course_rating: 35.2, slope_rating: 120 }
    const sb = fake(tablas({
      tournaments: { data: torneo({ hole_count: 9, courses: nueveHoyos }) },
      rounds: ronda({ total_gross: 50 }),
      hole_scores: { data: holeScores(H18.slice(0, 9)) },
      course_holes: { data: CATALOGO.slice(0, 9) },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const fila = sb.insertados[0]
    const ajustado = fila.adjusted_gross as number
    expect(fila.diferencial).toBe(parseFloat((((ajustado - 35.2) * 113 / 120) * 2).toFixed(2)))
    expect(fila.metadata).toMatchObject({ ratings_9h: { cr9h: 35.2, slope9h: 120 } })
  })

  it('cancha de 9 hoyos jugada a 18: la fila y el diferencial usan el CR de las DOS vueltas', async () => {
    // Par 36 por vuelta, tee 37.0/126 (de 9). 18 hoyos = dos vueltas → CR 74. Con el de una vuelta
    // contra 18 hoyos el diferencial saldría ~+40 y el tope WHS se derrumbaría.
    const nueveHoyos = { ...CANCHA, par_total: 36, course_rating: 37.0, slope_rating: 126, course_tees: [tee('az-m', 'azul', 'M', 37.0, 126)] }
    const sb = fake(tablas({
      tournaments: { data: torneo({ courses: nueveHoyos }) },
      course_holes: { data: CATALOGO.slice(0, 9) },
    }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    const fila = sb.insertados[0]
    expect(fila).toMatchObject({ course_rating: 74, slope_rating: 126 })
    expect((fila.metadata as Record<string, unknown>).ratings_9h).toBeUndefined()
    const ajustado = fila.adjusted_gross as number
    expect(ajustado).toBeGreaterThan(80)
    expect(fila.diferencial).toBe(parseFloat(((ajustado - 74) * 113 / 126).toFixed(2)))
  })

  it('tee con rating imposible (55 en par 72): el guardarrail cae al rating de la cancha', async () => {
    const teeRoto = { ...CANCHA, course_tees: [tee('az-m', 'azul', 'M', 55, 120)] }
    const sb = fake(tablas({ tournaments: { data: torneo({ courses: teeRoto }) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ course_rating: 71.3, slope_rating: 128, diferencial: dif(92) })
  })

  it('sin ratings creíbles (ni tee ni cancha): inserta la tarjeta sin diferencial y no lanza', async () => {
    const sinRatings = { ...CANCHA, slope_rating: null, course_rating: null }
    const sb = fake(tablas({ tournaments: { data: torneo({ courses: sinRatings }) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ diferencial: null, course_rating: null, slope_rating: null })
  })

  it('formato legado: sin formato_juego, el de `format` (scramble viejo → bola compartida, sin diferencial)', async () => {
    const sb = fake(tablas({ tournaments: { data: torneo({ formato_juego: null, format: 'scramble' }) } }))
    await guardarRondaDeTorneoEnHistorial(sb as never, 'r1')
    expect(sb.insertados[0]).toMatchObject({ formato_juego: 'scramble', diferencial: null })
  })

  it('si falla la lectura del torneo o del jugador, lanza en vez de perder la tarjeta en silencio', async () => {
    const caida = { code: '57014', message: 'canceling statement due to statement timeout' }
    for (const t of ['tournaments', 'players']) {
      const sb = fake(tablas({ [t]: { data: null, error: caida } }))
      await expect(guardarRondaDeTorneoEnHistorial(sb as never, 'r1')).rejects.toBe(caida)
      expect(sb.insertados).toHaveLength(0)
    }
  })
})

describe('tarjetaDeTorneo', () => {
  it('posiciones 1..N, null en hoyos sin score, par sólo donde está cargado', () => {
    const t = tarjetaDeTorneo([{ hole_number: 1, gross_score: 5, par: 4 }, { hole_number: 3, gross_score: 3, par: null }], 4)
    expect(t).toEqual({ scores: [5, null, 3, null], parPerHole: { '1': 4 }, hoyos: [1, 2, 3, 4], jugados: 2, totalGross: 8 })
  })
})

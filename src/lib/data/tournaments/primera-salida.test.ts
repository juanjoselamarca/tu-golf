// «Primera salida» del torneo (crear en 3 pasos, pantalla 1 del diseño v4): del borrador a `tournaments.first_tee_time`
// y de ahí a la hora con que el panel arma las salidas. La columna es nueva (20261218120000) y prod puede no tenerla
// todavía: crear un torneo tiene que funcionar igual.

import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

import { HORA_DE_INICIO_POR_DEFECTO, primeraSalidaDelTorneo, primeraSalidaElegida } from '@/golf/torneo/salidas'
import { tournamentConfigPartialSchema, tournamentConfigSchema } from '@/lib/draft/schema'
import { createInitialConfig } from '@/lib/draft/initial-config'
import { configFromTournament } from '@/lib/draft/duplicate-config'
import { esColumnaAusente } from '@/lib/data/pg-errors'
import { mapTournamentForInsert, type TournamentInsertRow } from './createTournament'
import { insertarTorneoTolerante } from './publishDraft'

describe('primera salida: la regla', () => {
  it('acepta HH:MM de 00:00 a 23:59 y nada más', () => {
    for (const ok of ['00:00', '08:30', '13:05', '23:59']) expect(primeraSalidaElegida(ok)).toBe(ok)
    for (const malo of ['8:30', '24:00', '08:60', '08:30:00', '', ' 08:30', null, undefined, 830]) {
      expect(primeraSalidaElegida(malo)).toBeNull()
    }
  })

  it('sin elegir, el panel parte de la hora de siempre', () => {
    expect(primeraSalidaDelTorneo(undefined)).toBe(HORA_DE_INICIO_POR_DEFECTO)
    expect(primeraSalidaDelTorneo(null)).toBe(HORA_DE_INICIO_POR_DEFECTO)
    expect(primeraSalidaDelTorneo('nada')).toBe(HORA_DE_INICIO_POR_DEFECTO)
    expect(primeraSalidaDelTorneo('09:10')).toBe('09:10')
  })
})

describe('primera salida en el borrador', () => {
  it('el schema la guarda, la deja vacía y rechaza una hora rara', () => {
    const base = createInitialConfig()
    expect(tournamentConfigSchema.parse({ ...base, first_tee_time: '08:30' }).first_tee_time).toBe('08:30')
    expect(tournamentConfigSchema.parse({ ...base, first_tee_time: null }).first_tee_time).toBeNull()
    expect('first_tee_time' in tournamentConfigSchema.parse(base)).toBe(false)
    expect(tournamentConfigSchema.safeParse({ ...base, first_tee_time: '25:00' }).success).toBe(false)
    // El PATCH del autosave la deja pasar (zod descarta en silencio lo que no declara).
    expect(tournamentConfigPartialSchema.parse({ first_tee_time: '07:50' })).toEqual({ first_tee_time: '07:50' })
  })

  it('se publica en la fila del torneo; sin elegir, null', () => {
    const config = { ...createInitialConfig(), name: 'Copa', date_start: '2026-12-26' }
    config.rounds = [{ ...config.rounds[0], date: '2026-12-26', course_id: 'c1' }]
    const meta = { organizerId: 'u1', slug: 'copa', code: 'ABC123' }
    expect(mapTournamentForInsert({ ...config, first_tee_time: '08:30' }, meta).first_tee_time).toBe('08:30')
    expect(mapTournamentForInsert(config, meta).first_tee_time).toBeNull()
  })

  it('repetir un torneo trae su primera salida; uno leído sin la columna parte sin ella', () => {
    const src = { format: 'stroke_play', modo_juego: 'neto', use_handicap: true }
    const rondas = [{ roundNumber: 1, courseId: 'c1', holeCount: 18 as const }]
    expect(configFromTournament({ ...src, first_tee_time: '08:30' }, [], rondas).first_tee_time).toBe('08:30')
    expect(configFromTournament(src, [], rondas).first_tee_time).toBeUndefined()
  })
})

describe('insertarTorneoTolerante: la base todavía sin la columna', () => {
  const fila = { name: 'Copa', slug: 'copa', first_tee_time: '08:30' } as unknown as TournamentInsertRow

  function servicio(respuestas: Array<{ data: unknown; error: { code: string; message: string } | null }>) {
    const filas: Record<string, unknown>[] = []
    const client = {
      from: () => ({
        insert: (row: Record<string, unknown>) => {
          filas.push(row)
          const r = respuestas[filas.length - 1]
          return { select: () => ({ single: async () => r }) }
        },
      }),
    }
    return { client: client as unknown as Parameters<typeof insertarTorneoTolerante>[0], filas }
  }

  it('con la columna, un solo insert y la hora va en la fila', async () => {
    const { client, filas } = servicio([{ data: { id: 't1', slug: 'copa' }, error: null }])
    const r = await insertarTorneoTolerante(client, fila)
    expect(r.data).toEqual({ id: 't1', slug: 'copa' })
    expect(filas).toHaveLength(1)
    expect(filas[0].first_tee_time).toBe('08:30')
  })

  it('sin la columna (PGRST204), reintenta sin ella y el torneo se crea', async () => {
    const { client, filas } = servicio([
      { data: null, error: { code: 'PGRST204', message: "Could not find the 'first_tee_time' column of 'tournaments' in the schema cache" } },
      { data: { id: 't1', slug: 'copa' }, error: null },
    ])
    const r = await insertarTorneoTolerante(client, fila)
    expect(r.error).toBeNull()
    expect(filas).toHaveLength(2)
    expect('first_tee_time' in filas[1]).toBe(false)
    expect(filas[1].name).toBe('Copa')
  })

  it('otra columna ausente u otro error no se tapan: vuelven tal cual, sin reintentar', async () => {
    const otra = { code: 'PGRST204', message: "Could not find the 'otra' column of 'tournaments' in the schema cache" }
    const a = servicio([{ data: null, error: otra }])
    expect((await insertarTorneoTolerante(a.client, fila)).error).toEqual(otra)
    expect(a.filas).toHaveLength(1)
    const slug = { code: '23505', message: 'duplicate key value violates unique constraint "tournaments_slug_key"' }
    const b = servicio([{ data: null, error: slug }])
    expect((await insertarTorneoTolerante(b.client, fila)).error).toEqual(slug)
    expect(b.filas).toHaveLength(1)
  })

  it('esColumnaAusente reconoce 42703 y PGRST204, y filtra por la columna nombrada', () => {
    expect(esColumnaAusente({ code: '42703', message: 'column "first_tee_time" does not exist' }, 'first_tee_time')).toBe(true)
    expect(esColumnaAusente({ code: '42703', message: 'column "x" does not exist' }, 'first_tee_time')).toBe(false)
    expect(esColumnaAusente({ code: '42703', message: 'x' })).toBe(true)
    expect(esColumnaAusente({ code: '23505', message: 'first_tee_time' })).toBe(false)
    expect(esColumnaAusente(null)).toBe(false)
  })
})

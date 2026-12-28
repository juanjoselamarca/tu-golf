// La opción «Si hay empate» viaja entera: borrador → publicar → duplicar → editar (Juanjo 28-dic-2026: por defecto,
// empate). Lo que hace el motor con ella está en `src/golf/leaderboard/opcion-empate.test.ts`.
import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
import { createInitialConfig } from '@/lib/draft/initial-config'
import { configFromTournament, sourceDeLaFila } from '@/lib/draft/duplicate-config'
import { tournamentConfigPartialSchema, tournamentConfigSchema } from '@/lib/draft/schema'
import type { TournamentConfig } from '@/lib/draft/types'
import { mapTournamentForInsert, type TournamentInsertRow } from './createTournament'
import { insertarTorneoTolerante } from './publishDraft'
import { filaDeLaEdicion } from './editar-torneo'

const publicado = (over: Partial<TournamentConfig>) =>
  mapTournamentForInsert({ ...createInitialConfig(), name: 'T', date_start: '2027-01-10', ...over }, { organizerId: 'o', slug: 's', code: 'ABC' })

describe('publicar', () => {
  it('sin elegir (también un borrador guardado antes de la opción): empate, la columna no se nombra', () => {
    expect(publicado({})).not.toHaveProperty('desempate')
    expect(publicado({ desempate: 'empate' })).not.toHaveProperty('desempate')
    expect(publicado({ desempate: null })).not.toHaveProperty('desempate')
  })
  it('desempatar: se guarda', () => {
    expect(publicado({ desempate: 'ultimos_hoyos' }).desempate).toBe('ultimos_hoyos')
  })
  it('match play: nunca se guarda', () => {
    expect(publicado({ format: 'match_play', desempate: 'ultimos_hoyos' })).not.toHaveProperty('desempate')
  })
})

describe('el schema del borrador', () => {
  it('conserva la opción (completo y parcial) y rechaza otro valor', () => {
    const c = { ...createInitialConfig(), desempate: 'ultimos_hoyos' }
    expect(tournamentConfigSchema.parse(c).desempate).toBe('ultimos_hoyos')
    expect(tournamentConfigPartialSchema.parse({ desempate: 'empate' })).toEqual({ desempate: 'empate' })
    expect(tournamentConfigPartialSchema.safeParse({ desempate: 'moneda' }).success).toBe(false)
  })
  it('un borrador viejo, sin la clave, sigue siendo válido', () => {
    const { desempate: _d, ...viejo } = createInitialConfig()
    expect(tournamentConfigSchema.safeParse(viejo).success).toBe(true)
  })
})

describe('insertar en una base que todavía no tiene la columna', () => {
  const servicio = (faltan: string[]) => {
    const filas: Record<string, unknown>[] = []
    const from = () => ({
      insert: (fila: Record<string, unknown>) => {
        filas.push(fila)
        const falta = faltan.find((c) => c in fila)
        return { select: () => ({ single: async () => falta
          ? { data: null, error: { code: 'PGRST204', message: `Could not find the '${falta}' column of 'tournaments'` } }
          : { data: { id: 't1', slug: 's' }, error: null } }) }
      },
    })
    return { client: { from } as never, filas }
  }
  const fila = { name: 'T', first_tee_time: '08:00', desempate: 'ultimos_hoyos' } as unknown as TournamentInsertRow

  it.each([[['desempate']], [['desempate', 'first_tee_time']], [['first_tee_time', 'desempate']]])('faltan %j: publica sin ellas', async (faltan) => {
    const s = servicio(faltan)
    expect((await insertarTorneoTolerante(s.client, fila)).error).toBeNull()
    for (const c of faltan) expect(s.filas.at(-1)).not.toHaveProperty(c)
    if (!faltan.includes('first_tee_time')) expect(s.filas.at(-1)).toHaveProperty('first_tee_time')
  })
})

describe('duplicar', () => {
  const dup = (fila: Record<string, unknown>) =>
    configFromTournament(sourceDeLaFila({ format: 'stroke_play', modo_juego: 'gross', use_handicap: false, ...fila }), [], [{ roundNumber: 1, courseId: null, holeCount: 18 }])
  it('copia la opción', () => {
    expect(dup({ desempate: 'ultimos_hoyos' }).desempate).toBe('ultimos_hoyos')
    expect(publicado(dup({ desempate: null })).desempate).toBeUndefined()
  })
  it('origen leído sin la columna: ese torneo desempata, el repetido también', () => {
    expect(dup({}).desempate).toBe('ultimos_hoyos')
  })
  it('match play: sin la opción', () => {
    expect(dup({ format: 'match_play', desempate: 'ultimos_hoyos' })).not.toHaveProperty('desempate')
  })
})

describe('la fila de la edición', () => {
  const e = { name: 'T', courseId: 'c', format: 'stroke_play', modo: 'gross', holeCount: 18, hoyoInicio: 1, coverImageUrl: null, dateStart: '2027-01-10', totalRounds: 1 }
  const fijo = { estructuraBloqueada: true, canchaBloqueada: true }
  it('viaja también con el resto fijo; «Queda empate» escribe NULL; si no viaja, no se toca', () => {
    expect(filaDeLaEdicion({ ...e, desempate: 'ultimos_hoyos' }, fijo)).toMatchObject({ desempate: 'ultimos_hoyos' })
    expect(filaDeLaEdicion({ ...e, desempate: 'empate' }, fijo)).toMatchObject({ desempate: null })
    expect(filaDeLaEdicion(e, fijo)).not.toHaveProperty('desempate')
  })
})

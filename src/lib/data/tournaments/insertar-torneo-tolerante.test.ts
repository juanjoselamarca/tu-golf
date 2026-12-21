// La inserción del torneo tolera una base sin las columnas nuevas SOLO cuando quitarlas no cambia lo que se juega:
// `first_tee_time` (la hora por defecto) sí; `stableford_points` con una tabla propia NO (el torneo puntuaría con la
// oficial sin que nadie lo sepa): ese error se devuelve.
import { describe, it, expect, vi } from 'vitest'
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
import { insertarTorneoTolerante } from './publishDraft'
import type { TournamentInsertRow } from './createTournament'

const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }

function service(faltan: string[]) {
  const filas: Record<string, unknown>[] = []
  const from = () => ({
    insert: (fila: Record<string, unknown>) => {
      filas.push(fila)
      const falta = faltan.find((c) => c in fila)
      return {
        select: () => ({
          single: async () => falta
            ? { data: null, error: { code: 'PGRST204', message: `Could not find the '${falta}' column of 'tournaments'` } }
            : { data: { id: 't1', slug: 's' }, error: null },
        }),
      }
    },
  })
  return { client: { from } as never, filas }
}

const base = { name: 'T', first_tee_time: '08:00' } as unknown as TournamentInsertRow

describe('insertarTorneoTolerante', () => {
  it('sin first_tee_time en la base: reintenta sin ella', async () => {
    const s = service(['first_tee_time'])
    const r = await insertarTorneoTolerante(s.client, base)
    expect(r.error).toBeNull()
    expect(s.filas.at(-1)).not.toHaveProperty('first_tee_time')
  })

  it('tabla propia y la base sin stableford_points: devuelve el error, no publica con la oficial', async () => {
    const s = service(['stableford_points'])
    const r = await insertarTorneoTolerante(s.client, { ...base, stableford_points: PROPIA })
    expect(r.error?.code).toBe('PGRST204')
    expect(s.filas.every((f) => 'stableford_points' in f)).toBe(true)
  })

  it('con las dos columnas ausentes: quita la hora y sigue frenando por la tabla', async () => {
    const s = service(['first_tee_time', 'stableford_points'])
    const r = await insertarTorneoTolerante(s.client, { ...base, stableford_points: PROPIA })
    expect(r.error).not.toBeNull()
  })
})

import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { updateMaxPlayers } from './cupo'
import { CUPO_MAXIMO, MENSAJE_CUPO_INVALIDO } from '@/lib/torneo/cupo-maximo'

function makeMock(opts: {
  approvedCount?: number
  currentMax?: number | null
  updateError?: { message: string } | null
  /** La cuenta de inscritos falla (la base no contestó). */
  countError?: { message: string } | null
}): { client: SupabaseClient; updated: (number | null)[] } {
  const updated: (number | null)[] = []
  const client = {
    from: vi.fn((tabla: string) => {
      if (tabla === 'tournaments') {
        return {
          select: () => ({
            eq: () => ({
              single: () =>
                Promise.resolve({ data: { max_players: opts.currentMax ?? null }, error: null }),
            }),
          }),
          update: (row: { max_players: number | null }) => {
            updated.push(row.max_players)
            return { eq: () => Promise.resolve({ error: opts.updateError ?? null }) }
          },
        }
      }
      if (tabla === 'players') {
        const cnt = opts.approvedCount ?? 0
        return {
          select: () => ({
            eq: () => ({
              eq: () => {
                const cuenta = opts.countError ? { count: null, error: opts.countError } : { count: cnt, error: null }
                const obj: Record<string, unknown> = { ...cuenta }
                obj.then = (resolve: (v: unknown) => unknown) => resolve(cuenta)
                return obj
              },
            }),
          }),
        }
      }
      throw new Error(`tabla inesperada: ${tabla}`)
    }),
  } as unknown as SupabaseClient
  return { client, updated }
}

describe('updateMaxPlayers — ampliar cupo', () => {
  it('sube el cupo (ampliar) → ok', async () => {
    const { client, updated } = makeMock({ approvedCount: 24, currentMax: 24 })
    const res = await updateMaxPlayers(client, 't1', 30)
    expect(res.ok).toBe(true)
    expect(updated).toEqual([30])
  })

  it('null quita el tope → ok', async () => {
    const { client, updated } = makeMock({ approvedCount: 24, currentMax: 24 })
    const res = await updateMaxPlayers(client, 't1', null)
    expect(res.ok).toBe(true)
    expect(updated).toEqual([null])
  })

  it('no permite bajar por debajo de los inscritos → below_current', async () => {
    const { client, updated } = makeMock({ approvedCount: 24, currentMax: 24 })
    const res = await updateMaxPlayers(client, 't1', 20)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.reason).toBe('below_current')
      expect(res.approved).toBe(24)
    }
    expect(updated).toEqual([])
  })

  it('permite fijar exactamente en los inscritos actuales (cerrar cupo) → ok', async () => {
    const { client } = makeMock({ approvedCount: 24, currentMax: null })
    const res = await updateMaxPlayers(client, 't1', 24)
    expect(res.ok).toBe(true)
  })

  it('torneo SIN tope (max_players null) con inscritos: no deja fijar por debajo → below_current', async () => {
    // Regresión: antes tournamentCapacity devolvía approved=0 cuando no había tope,
    // dejando fijar un cupo menor que los ya inscritos (sobre-cupo silencioso).
    const { client, updated } = makeMock({ approvedCount: 30, currentMax: null })
    const res = await updateMaxPlayers(client, 't1', 5)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.reason).toBe('below_current')
      expect(res.approved).toBe(30)
    }
    expect(updated).toEqual([])
  })

  it('rechaza valores no enteros o < 1 → invalid_value', async () => {
    const { client } = makeMock({ approvedCount: 0 })
    expect((await updateMaxPlayers(client, 't1', 0)).ok).toBe(false)
    expect((await updateMaxPlayers(client, 't1', -5)).ok).toBe(false)
    expect((await updateMaxPlayers(client, 't1', 3.5)).ok).toBe(false)
  })

  it('rechaza un cupo sobre CUPO_MAXIMO sin tocar la base (antes: 500 por overflow del integer)', async () => {
    const { client, updated } = makeMock({ approvedCount: 0 })
    const res = await updateMaxPlayers(client, 't1', 3_000_000_000)
    expect(res).toMatchObject({ ok: false, reason: 'invalid_value', message: MENSAJE_CUPO_INVALIDO })
    expect((await updateMaxPlayers(client, 't1', CUPO_MAXIMO + 1)).ok).toBe(false)
    expect(updated).toEqual([])
    expect((await updateMaxPlayers(client, 't1', CUPO_MAXIMO)).ok).toBe(true)
  })

  it('propaga error de update → unknown', async () => {
    const { client } = makeMock({ approvedCount: 0, updateError: { message: 'rls denied' } })
    const res = await updateMaxPlayers(client, 't1', 40)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.reason).toBe('unknown')
      // El texto interno de la base no llega al organizador.
      expect(res.message).not.toContain('rls denied')
    }
  })

  // «No pude contar» no es «0 inscritos»: con la cuenta fallida, la guardia de below_current se apagaba y el
  // organizador podía dejar el cupo bajo los ya inscritos (torneo sobre-cupo).
  it('si no puede contar los inscritos, no toca el cupo → unknown', async () => {
    const { client, updated } = makeMock({ approvedCount: 24, countError: { message: 'statement timeout' } })
    const res = await updateMaxPlayers(client, 't1', 10)
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.reason).toBe('unknown')
      expect(res.message).not.toContain('statement timeout')
    }
    expect(updated).toEqual([])
  })
})

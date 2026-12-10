import { describe, it, expect } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { torneosDeLasRondas } from './torneos-de-las-rondas'

function cliente(tablas: Record<string, { data?: unknown; error?: { message: string } | null }>) {
  const llamadas: string[] = []
  const client = {
    from: (tabla: string) => {
      llamadas.push(tabla)
      const r = tablas[tabla] ?? { data: [] }
      const b: Record<string, unknown> = {}
      b.select = () => b
      b.in = () => Promise.resolve({ data: r.data ?? null, error: r.error ?? null })
      return b
    },
  } as unknown as SupabaseClient
  return { client, llamadas }
}

describe('torneosDeLasRondas', () => {
  it('junta cada ronda con su torneo; las rondas libres no aparecen', async () => {
    const { client } = cliente({
      tournament_groups: { data: [
        { ronda_libre_id: 'r1', tournament_id: 't1' },
        { ronda_libre_id: 'r2', tournament_id: 't1' },
      ] },
      tournaments: { data: [{ id: 't1', slug: 'lb-ryder', name: ' LB Ryder Cup ' }] },
    })
    const mapa = await torneosDeLasRondas(client, ['r1', 'r2', 'r3'])
    expect(mapa.get('r1')).toEqual({ slug: 'lb-ryder', nombre: 'LB Ryder Cup' })
    expect(mapa.get('r2')).toEqual({ slug: 'lb-ryder', nombre: 'LB Ryder Cup' })
    expect(mapa.has('r3')).toBe(false)
  })

  it('sin rondas no consulta; sin grupos no lee torneos', async () => {
    const vacio = cliente({})
    expect((await torneosDeLasRondas(vacio.client, [])).size).toBe(0)
    expect(vacio.llamadas).toEqual([])
    const sinGrupos = cliente({ tournament_groups: { data: [] } })
    expect((await torneosDeLasRondas(sinGrupos.client, ['r1'])).size).toBe(0)
    expect(sinGrupos.llamadas).toEqual(['tournament_groups'])
  })

  it('un torneo que no se ve (borrador, RLS) deja su ronda como libre', async () => {
    const { client } = cliente({
      tournament_groups: { data: [{ ronda_libre_id: 'r1', tournament_id: 't1' }] },
      tournaments: { data: [] },
    })
    expect((await torneosDeLasRondas(client, ['r1'])).size).toBe(0)
  })

  it('lanza si falla la lectura', async () => {
    const { client } = cliente({ tournament_groups: { error: { message: 'timeout' } } })
    await expect(torneosDeLasRondas(client, ['r1'])).rejects.toThrow('timeout')
  })
})

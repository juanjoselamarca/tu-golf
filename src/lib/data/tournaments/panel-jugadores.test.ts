import { describe, it, expect, vi } from 'vitest'
import { fetchIdDelTorneoDelPanel, fetchTorneoDelPanel } from './panel-jugadores'

describe('fetchTorneoDelPanel', () => {
  it('lee el torneo con `*`: trae first_tee_time, de donde arman los grupos ArmarGrupos y useGroups', async () => {
    const select = vi.fn(() => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 't1', first_tee_time: '08:30' }, error: null }) }) }))
    const supabase = { from: () => ({ select }) } as never
    const t = await fetchTorneoDelPanel<{ first_tee_time: string }>(supabase, 'copa')
    expect((select.mock.calls[0] as unknown as [string])[0].startsWith('*')).toBe(true)
    expect(t?.first_tee_time).toBe('08:30')
  })

  it('una lectura fallida lanza: no se confunde con «el torneo no existe» (que manda a /dashboard)', async () => {
    const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'timeout' } }) }) }) }) } as never
    await expect(fetchTorneoDelPanel(supabase, 'copa')).rejects.toThrow('timeout')
  })

  it('sin torneo con ese slug devuelve null', async () => {
    const supabase = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) } as never
    await expect(fetchTorneoDelPanel(supabase, 'copa')).resolves.toBeNull()
  })
})

describe('fetchIdDelTorneoDelPanel', () => {
  const cliente = (r: { data: unknown; error: unknown }) => {
    const select = vi.fn(() => ({ eq: () => ({ maybeSingle: async () => r }) }))
    return { select, supabase: { from: () => ({ select }) } as never }
  }

  it('lee solo el id', async () => {
    const { select, supabase } = cliente({ data: { id: 't1' }, error: null })
    await expect(fetchIdDelTorneoDelPanel(supabase, 'copa')).resolves.toBe('t1')
    expect((select.mock.calls[0] as unknown as [string])[0]).toBe('id')
  })

  it('null si no existe, y lanza si la lectura falla', async () => {
    await expect(fetchIdDelTorneoDelPanel(cliente({ data: null, error: null }).supabase, 'copa')).resolves.toBeNull()
    await expect(fetchIdDelTorneoDelPanel(cliente({ data: null, error: { message: 'timeout' } }).supabase, 'copa')).rejects.toThrow('timeout')
  })
})

import { describe, it, expect, vi } from 'vitest'
import { fetchTorneoDelPanel } from './panel-jugadores'

describe('fetchTorneoDelPanel', () => {
  it('lee el torneo con `*`: trae first_tee_time, de donde arman los grupos ArmarGrupos y useGroups', async () => {
    const select = vi.fn(() => ({ eq: () => ({ single: async () => ({ data: { id: 't1', first_tee_time: '08:30' } }) }) }))
    const supabase = { from: () => ({ select }) } as never
    const t = await fetchTorneoDelPanel<{ first_tee_time: string }>(supabase, 'copa')
    expect((select.mock.calls[0] as unknown as [string])[0].startsWith('*')).toBe(true)
    expect(t?.first_tee_time).toBe('08:30')
  })
})

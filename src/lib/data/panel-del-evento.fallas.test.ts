// fetchPanelDelEvento ante fallas parciales: un dato decorativo (el valor de los matches) no puede tumbar la preparación
// del Ryder (sin ella, el panel pierde «Iniciar torneo» en la mañana del torneo).
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/data/torneos-dos-formatos', () => ({
  canchaDelTorneo: () => null,
  fetchPortadaPorSlug: vi.fn(async () => ({
    id: 'ev', slug: 'lb', nombre: 'LB Open 2026',
    primero: { id: 't1', slug: 'ryder', name: 'Ryder', status: 'open', formato_juego: 'match_play' },
    segundo: { id: 't2', slug: 'ph', name: 'Padre e Hijo', status: 'open', formato_juego: 'scramble' },
  })),
}))
vi.mock('@/lib/data/tournaments/valor-en-copa', () => ({ leerValoresDeLaCopa: vi.fn(async () => { throw new Error('timeout valores') }) }))
vi.mock('@/lib/data/tournaments/groups', () => ({
  listGroups: vi.fn(async () => [
    { anotador_user_id: 'u1', tournament_group_players: [{ id: 'm1', player_id: 'a', jugador_ronda_id: null }, { id: 'm2', player_id: 'b', jugador_ronda_id: null }] },
  ]),
}))

import { fetchPanelDelEvento } from './panel-del-evento'

const supabase = {
  from: () => ({ select: () => ({ eq: async () => ({ data: [{ id: 'a', status: 'approved' }, { id: 'b', status: 'approved' }], error: null }) }) }),
} as never

describe('fetchPanelDelEvento con el valor de los matches caído', () => {
  it('el Ryder conserva su preparación (sin «×2») y la falla se reporta', async () => {
    const alFallar = vi.fn()
    const panel = await fetchPanelDelEvento(supabase, 'lb', alFallar)
    const ryder = panel?.torneos[0].preparacion
    expect(ryder).toMatchObject({ inscritos: 2, grupos: 1, conAnotador: 1 })
    expect(ryder?.conValor).toBeUndefined()
    expect(alFallar).toHaveBeenCalledWith(expect.objectContaining({ message: 'timeout valores' }), 't1')
  })
})

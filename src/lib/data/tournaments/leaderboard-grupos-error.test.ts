/**
 * Ficha del torneo: si la lectura de `tournament_groups` falla, el error se propaga. Con `[]` la ficha creía que el
 * torneo no juega con tarjetas de grupo: una copa cerrada caía al podio legacy (un ganador falso) en vez de avisar.
 * Único llamador: `src/app/torneo/[slug]/page.tsx` (su error.tsx muestra el reintento).
 */
import { describe, it, expect } from 'vitest'
import { fetchTournamentGroups } from './leaderboard'

const cliente = (respuesta: { data: unknown; error: unknown }) => ({
  from: () => {
    const q: Record<string, unknown> = {}
    // La consulta es encadenable (`.order('sort_order').order('id')`) y se resuelve al esperarla, como PostgREST.
    for (const m of ['select', 'eq', 'order']) q[m] = () => q
    q.then = (ok: (v: unknown) => unknown, mal: (e: unknown) => unknown) => Promise.resolve(respuesta).then(ok, mal)
    return q
  },
}) as unknown as Parameters<typeof fetchTournamentGroups>[0]

describe('fetchTournamentGroups', () => {
  it('propaga el error en vez de devolver una lista vacía', async () => {
    const error = { code: '57014', message: 'canceling statement due to statement timeout' }
    await expect(fetchTournamentGroups(cliente({ data: null, error }), 't1')).rejects.toMatchObject(error)
  })
  it('sin grupos y sin error devuelve []', async () => {
    await expect(fetchTournamentGroups(cliente({ data: null, error: null }), 't1')).resolves.toEqual([])
  })
})

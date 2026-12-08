// The organizer panel pages open for whoever holds the permission (owner or admin), never by comparing organizer_id.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeAccessDb, type FakeAccessDb } from '@/lib/data/tournaments/__fixtures__/tournament-access'

class Redirect extends Error {}
vi.mock('next/navigation', () => ({ redirect: vi.fn((to: string) => { throw new Redirect(to) }) }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({}) }))
let user: { id: string } | null = null
vi.mock('@/lib/auth/getPageUser', () => ({ getPageUser: async () => user }))
const TOURNAMENT = { id: 't1', slug: 'copa', organizer_id: 'owner' }
vi.mock('@/lib/data/tournaments/panel-jugadores', () => ({
  fetchTorneoDelPanel: async () => TOURNAMENT,
  fetchInscritosYCategorias: async () => ({ players: [], categories: [] }),
}))
vi.mock('@/lib/data/tournaments/editar-torneo', () => ({
  leerTorneoParaEditar: async () => TOURNAMENT,
  leerCanchasParaEditar: async () => [],
}))
vi.mock('../jugadores/JugadoresPanel', () => ({ default: () => null }))
vi.mock('../editar/EditTorneoForm', () => ({ default: () => null }))
let accessDb: FakeAccessDb = {}
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => fakeAccessDb(accessDb) }))

import JugadoresPage from '../jugadores/page'
import EditarTorneoPage from '../editar/page'
import ScoringLayout from '../scoring/layout'

const PAGES = [
  ['jugadores (tournament.view)', JugadoresPage],
  ['editar (tournament.edit)', EditarTorneoPage],
  // Antes era cliente y abría para cualquiera con sesión: «Reabrir» y la grilla de anotar quedaban sin salida.
  ['scoring (tournament.view)', (p: { params: Promise<{ slug: string }> }) => ScoringLayout({ ...p, children: null })],
] as const
const params = Promise.resolve({ slug: 'copa' })

beforeEach(() => {
  accessDb = { owners: { t1: 'owner' }, members: [{ tournament_id: 't1', user_id: 'admin', role: 'admin' }] }
})

describe.each(PAGES)('/organizador/[slug]/%s', (_name, Page) => {
  it('the owner and an admin open it', async () => {
    for (const id of ['owner', 'admin']) {
      user = { id }
      await expect(Page({ params })).resolves.toBeTruthy()
    }
  })

  it('anyone else goes to the dashboard', async () => {
    user = { id: 'stranger' }
    await expect(Page({ params })).rejects.toThrow(new Redirect('/dashboard'))
  })

  it('a role without the permission goes to the dashboard', async () => {
    accessDb = { ...accessDb, roles: { owner: [], admin: [] } }
    user = { id: 'admin' }
    await expect(Page({ params })).rejects.toThrow(new Redirect('/dashboard'))
  })

  it('a failed access read throws to the error boundary instead of redirecting', async () => {
    accessDb = { error: { message: 'timeout' } }
    user = { id: 'owner' }
    const err = await Page({ params }).catch((e: unknown) => e)
    expect(err).not.toBeInstanceOf(Redirect)
    expect((err as Error).name).toBe('TournamentAccessReadError')
  })
})

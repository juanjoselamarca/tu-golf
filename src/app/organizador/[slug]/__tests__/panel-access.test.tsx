// The organizer panel pages open for whoever holds the permission (owner or admin), never by comparing organizer_id.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeAccessDb, type FakeAccessDb } from '@/lib/data/tournaments/__fixtures__/tournament-access'

class Redirect extends Error {}
vi.mock('next/navigation', () => ({ redirect: vi.fn((to: string) => { throw new Redirect(to) }) }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({}) }))
let user: { id: string } | null = null
vi.mock('@/lib/auth/getPageUser', () => ({ getPageUser: async () => user }))
const TOURNAMENT = { id: 't1', slug: 'copa', organizer_id: 'owner', status: 'draft' }
vi.mock('@/lib/data/tournaments/panel-jugadores', () => ({
  fetchTorneoDelPanel: async () => TOURNAMENT,
  fetchInscritosYCategorias: async () => ({ players: [], categories: [] }),
}))
vi.mock('@/lib/data/tournaments/editar-torneo', () => ({
  leerTorneoParaEditar: async () => TOURNAMENT,
}))
vi.mock('@/lib/data/nuevo-torneo', () => ({ fetchCanchasDelTorneo: async () => [] }))
vi.mock('../jugadores/JugadoresPanel', () => ({ default: () => null }))
let slugDelEvento: () => Promise<string | null> = async () => null
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ fetchSlugDelEventoDelTorneo: () => slugDelEvento() }))
let torneosParaTraer: () => Promise<unknown[]> = async () => []
vi.mock('@/lib/data/tournaments/traer-inscritos', () => ({ fetchTorneosParaTraer: () => torneosParaTraer() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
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
const searchParams = Promise.resolve({})

beforeEach(() => {
  slugDelEvento = async () => null
  torneosParaTraer = async () => []
  accessDb = { owners: { t1: 'owner' }, members: [{ tournament_id: 't1', user_id: 'admin', role: 'admin' }] }
})

describe.each(PAGES)('/organizador/[slug]/%s', (_name, Page) => {
  it('the owner and an admin open it', async () => {
    for (const id of ['owner', 'admin']) {
      user = { id }
      await expect(Page({ params, searchParams })).resolves.toBeTruthy()
    }
  })

  it('anyone else goes to the dashboard', async () => {
    user = { id: 'stranger' }
    await expect(Page({ params, searchParams })).rejects.toThrow(new Redirect('/dashboard'))
  })

  it('a role without the permission goes to the dashboard', async () => {
    accessDb = { ...accessDb, roles: { owner: [], admin: [] } }
    user = { id: 'admin' }
    await expect(Page({ params, searchParams })).rejects.toThrow(new Redirect('/dashboard'))
  })

  it('a failed access read throws to the error boundary instead of redirecting', async () => {
    accessDb = { error: { message: 'timeout' } }
    user = { id: 'owner' }
    const err = await Page({ params, searchParams }).catch((e: unknown) => e)
    expect(err).not.toBeInstanceOf(Redirect)
    expect((err as Error).name).toBe('TournamentAccessReadError')
  })
})

describe('/organizador/[slug]/jugadores: el evento en que está', () => {
  it('llega del servidor: el «volver» nace apuntando al panel del evento', async () => {
    user = { id: 'owner' }
    slugDelEvento = async () => 'lb-open-2026'
    const el = (await JugadoresPage({ params, searchParams })) as { props: { children: { props: { slugDelEventoInicial: string | null } } } }
    expect(el.props.children.props.slugDelEventoInicial).toBe('lb-open-2026')
  })

  it('si esa lectura falla, el panel se abre igual (sin evento; el cliente lo resuelve)', async () => {
    user = { id: 'owner' }
    slugDelEvento = async () => { throw new Error('timeout') }
    const el = (await JugadoresPage({ params, searchParams })) as { props: { children: { props: { slugDelEventoInicial: string | null } } } }
    expect(el.props.children.props.slugDelEventoInicial).toBeNull()
  })

  it('si no se pueden leer los torneos de donde traer jugadores, el panel se abre igual', async () => {
    user = { id: 'owner' }
    torneosParaTraer = async () => { throw new Error('timeout') }
    const el = (await JugadoresPage({ params, searchParams })) as unknown as { props: { torneosParaTraer: unknown[] } }
    expect(el.props.torneosParaTraer).toEqual([])
  })
})

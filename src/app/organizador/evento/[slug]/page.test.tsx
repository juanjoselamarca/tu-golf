// @vitest-environment jsdom
// El panel del evento nunca devuelve mudo a Mis torneos (su tarjeta del evento traería de vuelta acá: un bucle).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'

class Redirect extends Error {}
vi.mock('next/navigation', () => ({ redirect: vi.fn((to: string) => { throw new Redirect(to) }), useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('@/lib/auth/getPageUser', () => ({ getPageUser: async () => ({ id: 'u1' }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const datos = { panel: null as unknown, sinPanel: { nombre: null as string | null, torneos: [] as Array<{ id: string; slug: string; name: string }> } }
vi.mock('@/lib/data/panel-del-evento', () => ({
  fetchPanelDelEvento: async () => datos.panel,
  fetchEventoSinPanel: async () => datos.sinPanel,
}))
let puedeVer: (torneoId: string) => boolean = () => true
vi.mock('@/lib/data/tournaments/viewer-access', () => ({
  getViewerTournamentAccess: async (t: { id: string }) => ({ can: () => puedeVer(t.id) }),
}))
vi.mock('./components/PanelDelEvento', () => ({ PanelDelEvento: () => <p>panel completo</p> }))

import PanelDelEventoPage from './page'

const params = Promise.resolve({ slug: 'lb-open-2026' })
const RYDER = { id: 't1', slug: 'lb-ryder', name: 'LB Open 2026 Ryder' }
const PH = { id: 't2', slug: 'lb-ph', name: 'LB Open 2026 Padre e Hijo' }

beforeEach(() => {
  datos.panel = null
  datos.sinPanel = { nombre: null, torneos: [] }
  puedeVer = () => true
})

describe('/organizador/evento/[slug]', () => {
  it('sin panel completo: ofrece el panel de cada torneo que sí se lee, sin redirigir', async () => {
    datos.sinPanel = { nombre: 'LB Open 2026', torneos: [RYDER] }
    render((await PanelDelEventoPage({ params })) as ReactElement)
    const links = screen.getAllByTestId('panel-evento-torneo-conocido')
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('href')).toBe('/organizador/lb-ryder/jugadores')
    expect(links[0].textContent).toContain('Ryder')
  })

  it('sin panel completo: solo ofrece los torneos que esta cuenta organiza', async () => {
    datos.sinPanel = { nombre: 'LB Open 2026', torneos: [RYDER, PH] }
    puedeVer = (id) => id === 't1'
    render((await PanelDelEventoPage({ params })) as ReactElement)
    const links = screen.getAllByTestId('panel-evento-torneo-conocido')
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/organizador/lb-ryder/jugadores'])
  })

  it('sin panel completo y sin organizar ninguno: a la portada pública', async () => {
    datos.sinPanel = { nombre: 'LB Open 2026', torneos: [RYDER, PH] }
    puedeVer = () => false
    await expect(PanelDelEventoPage({ params })).rejects.toThrow(new Redirect('/evento/lb-open-2026'))
  })

  it('evento que no se encuentra: lo dice y ofrece Mis torneos (no es un redirect mudo)', async () => {
    render((await PanelDelEventoPage({ params })) as ReactElement)
    expect(screen.getByTestId('panel-evento-no-disponible').textContent).toContain('No encontramos este evento')
    expect(screen.getByRole('link', { name: 'Ir a Mis torneos' }).getAttribute('href')).toBe('/organizador')
  })

  it('organiza solo uno de los dos: entra a ese desde acá', async () => {
    datos.panel = { id: 'e1', slug: 'lb-open-2026', nombre: 'LB Open 2026', torneos: [RYDER, PH] }
    puedeVer = (id) => id === 't2'
    render((await PanelDelEventoPage({ params })) as ReactElement)
    const links = screen.getAllByTestId('panel-evento-torneo-conocido')
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/organizador/lb-ph/jugadores'])
  })

  it('no organiza ninguno: a la portada pública', async () => {
    datos.panel = { id: 'e1', slug: 'lb-open-2026', nombre: 'LB Open 2026', torneos: [RYDER, PH] }
    puedeVer = () => false
    await expect(PanelDelEventoPage({ params })).rejects.toThrow(new Redirect('/evento/lb-open-2026'))
  })

  it('organiza los dos: el panel completo', async () => {
    datos.panel = { id: 'e1', slug: 'lb-open-2026', nombre: 'LB Open 2026', torneos: [RYDER, PH] }
    render((await PanelDelEventoPage({ params })) as ReactElement)
    expect(screen.getByText('panel completo')).toBeTruthy()
  })
})

/**
 * /torneo/[slug]/en-vivo (server component) — quién entra.
 *
 * LB-14 (LB Open, 1-dic-2026): ruta PÚBLICA de solo lectura. Sin sesión se pinta la
 * misma vista que con sesión (el mismo armado, neto incluido; decisión 28-dic), sin redirigir al login. Un slug
 * inexistente es 404.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const estado = vi.hoisted(() => ({
  user: null as { id: string } | null,
  row: null as Record<string, unknown> | null,
  evento: null as Record<string, unknown> | null,
  pantallas: [] as unknown[] | Error,
  /** ¿La tarjeta de `?tarjeta=` es de este torneo y la anota quien mira? (`fetchAnotaLaTarjetaDelTorneo`) */
  anotaLaFinalizada: true as boolean | Error,
}))

class Redireccion extends Error {
  constructor(readonly destino: string) { super(`redirect:${destino}`) }
}
class NoEncontrado extends Error {}

vi.mock('next/navigation', () => ({
  // Como en Next real: redirect() y notFound() cortan el render lanzando.
  redirect: vi.fn((destino: string) => { throw new Redireccion(destino) }),
  notFound: vi.fn(() => { throw new NoEncontrado('notFound') }),
}))
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: estado.user } }) } }),
}))
// Usuario FREE: si alguien vuelve a poner un gate de plan en la página, este test lo ve.
vi.mock('@/golf/billing/server', () => ({ canAccessServer: vi.fn(async () => false) }))
vi.mock('@/lib/data/tournaments/en-vivo', () => ({
  fetchTorneoEnVivoRow: vi.fn(async () => estado.row),
  armarTorneoEnVivo: vi.fn(async (..._a: unknown[]) => ({
    tournament: { slug: 'copa-verano', name: 'Copa Verano' },
    players: [], teams: [], categories: [], groups: [], fuera: [],
    hoyosDeLasTarjetas: { base: [{ numero: 1, par: 4, stroke_index: 1 }] },
  })),
}))
vi.mock('@/lib/data/indices-de-perfil', () => ({ indicesDePerfil: vi.fn() }))
vi.mock('@/lib/data/nombres-de-perfil', () => ({ nombresDePerfil: vi.fn() }))
vi.mock('@/lib/data/tournaments/cruces-de-la-llave-servidor', () => ({ crucesDeLaLlaveDelTorneo: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
// The service-role client only answers `tournament_access_of` (owner org-1, admin u-admin).
let accessDb: FakeAccessDb = {}
vi.mock('@/lib/supabaseAdmin', () => ({ createAdminClient: () => fakeAccessDb(accessDb) }))
vi.mock('./EnVivoDesdeLive', () => ({
  default: ({ slug, matchAbierto }: { slug: string; matchAbierto?: string | null }) => <p>DESDE LIVE {slug}{matchAbierto ? ` match=${matchAbierto}` : ''}</p>,
}))
vi.mock('./LiveView', () => ({
  default: ({ audiencia, matchAbierto, siguientePaso, tarjetaRegistrada, hoyosDeLasTarjetas }: { hoyosDeLasTarjetas?: { base: unknown[] }; audiencia: string; matchAbierto?: string | null; siguientePaso?: import('@/lib/torneo/siguiente-del-anotador').SiguientePasoDelAnotador | null; tarjetaRegistrada?: boolean }) => (
    <>
      <p>HOYOS {hoyosDeLasTarjetas?.base.length}</p>
      {tarjetaRegistrada && <p>REGISTRADA</p>}
      <p>LIVEVIEW {audiencia}{matchAbierto ? ` match=${matchAbierto}` : ''}</p>
      {siguientePaso && <p>PASO {siguientePaso.tipo} {siguientePaso.tipo === 'anotar' ? siguientePaso.href : siguientePaso.opciones.map(o => o.href).join(' ')}</p>}
    </>
  ),
}))
vi.mock('@/lib/data/torneos-dos-formatos', () => ({ fetchEventoDelEnVivo: vi.fn(async () => estado.evento) }))
vi.mock('@/lib/data/tournaments/pantallas-del-anotador', () => ({
  fetchPantallasQueAnotaEnElEvento: vi.fn(async () => { if (estado.pantallas instanceof Error) throw estado.pantallas; return estado.pantallas }),
}))
vi.mock('@/lib/data/tournaments/tarjetas-que-anoto', () => ({
  fetchAnotaLaTarjetaDelTorneo: vi.fn(async () => { if (estado.anotaLaFinalizada instanceof Error) throw estado.anotaLaFinalizada; return estado.anotaLaFinalizada }),
}))

import { armarTorneoEnVivo, fetchTorneoEnVivoRow } from '@/lib/data/tournaments/en-vivo'
import { captureError } from '@/lib/error-tracking'
import { crucesDeLaLlaveDelTorneo } from '@/lib/data/tournaments/cruces-de-la-llave-servidor'
import LivePage from './page'
import { fakeAccessDb, type FakeAccessDb } from '@/lib/data/tournaments/__fixtures__/tournament-access'

async function pintar(slug = 'copa-verano', searchParams?: Record<string, string | string[] | undefined>) {
  render(await LivePage({ params: Promise.resolve({ slug }), ...(searchParams ? { searchParams: Promise.resolve(searchParams) } : {}) }))
}

beforeEach(() => {
  document.body.innerHTML = ''
  estado.user = null
  estado.row = { id: 't1', slug: 'copa-verano', organizer_id: 'org-1' }
  estado.evento = null
  estado.pantallas = []
  estado.anotaLaFinalizada = true
  accessDb = { owners: { t1: 'org-1' }, members: [{ tournament_id: 't1', user_id: 'u-admin', role: 'admin' }] }
  vi.mocked(fetchTorneoEnVivoRow).mockClear()
})

describe('/torneo/[slug]/en-vivo — sin sesión (LB-14)', () => {
  it('pinta el en vivo sin redirigir al login, con el MISMO armado que un visor con sesión (neto incluido)', async () => {
    await pintar()
    expect(screen.getByText('LIVEVIEW player')).toBeTruthy()
    const anonimo = vi.mocked(armarTorneoEnVivo).mock.calls.at(-1)?.[2]
    expect(anonimo).toMatchObject({ leerCruces: crucesDeLaLlaveDelTorneo })
    expect(anonimo).not.toHaveProperty('visorConSesion')
    estado.user = { id: 'u-free' }
    await pintar()
    expect(vi.mocked(armarTorneoEnVivo).mock.calls.at(-1)?.[2]).toEqual(anonimo)
  })

  it('la carga inicial lleva los hoyos de las tarjetas: un torneo terminado no sondea y sin ellos no se abre ninguna', async () => {
    await pintar()
    expect(screen.getByText('HOYOS 1')).toBeTruthy()
  })
})

describe('/torneo/[slug]/en-vivo — slug inexistente', () => {
  it('es 404 sin pedir login', async () => {
    estado.row = null
    const error = await pintar('no-existe').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NoEncontrado)
    expect(fetchTorneoEnVivoRow).toHaveBeenCalledWith(expect.anything(), 'no-existe')
  })
})

describe('/torneo/[slug]/en-vivo — slug con caracteres que no existen en un slug', () => {
  it.each(['copa#x', 'copa?next=/x', 'Copa-Verano', 'copa%2F..'])('«%s» es 404 sin consultar la base ni pedir login', async (slug) => {
    const error = await pintar(slug).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(NoEncontrado)
    expect(fetchTorneoEnVivoRow).not.toHaveBeenCalled()
  })
})

describe('/torneo/[slug]/en-vivo — con sesión de plan gratis', () => {
  it('ve el en vivo, no un upsell', async () => {
    estado.user = { id: 'u-free' }
    await pintar()
    expect(screen.getByText('LIVEVIEW player')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/PRO|Ver planes/)
  })

  it('el organizador lo ve como organizador', async () => {
    estado.user = { id: 'org-1' }
    await pintar()
    expect(screen.getByText('LIVEVIEW organizer')).toBeTruthy()
  })

  it('a tournament admin also sees the organizer view', async () => {
    estado.user = { id: 'u-admin' }
    await pintar()
    expect(screen.getByText('LIVEVIEW organizer')).toBeTruthy()
  })

  it('a failed access read shows the player view and is reported (the public page stays up)', async () => {
    estado.user = { id: 'org-1' }
    accessDb = { error: { message: 'timeout' } }
    await pintar()
    expect(screen.getByText('LIVEVIEW player')).toBeTruthy()
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'torneo.en-vivo.acceso' }))
  })
})

describe('/torneo/[slug]/en-vivo — la base falla al armar (P2-2)', () => {
  it('sin sesión: no tumba la página; la arma el navegador desde la respuesta cacheada de /live', async () => {
    vi.mocked(armarTorneoEnVivo).mockRejectedValueOnce(new Error('57014 statement timeout'))
    await pintar()
    expect(screen.getByText('DESDE LIVE copa-verano')).toBeTruthy()
    expect(captureError).toHaveBeenCalled()
  })
  it('con sesión: el error sube a error.tsx (Reintentar)', async () => {
    estado.user = { id: 'u-free' }
    vi.mocked(armarTorneoEnVivo).mockRejectedValueOnce(new Error('57014'))
    await expect(pintar()).rejects.toThrow('57014')
  })
})

describe('/torneo/[slug]/en-vivo — ?match= (LB-I: llegar con el match abierto al finalizar)', () => {
  it('pasa el match pedido a la vista, con y sin sesión', async () => {
    estado.user = { id: 'u-free' }
    await pintar('copa-verano', { match: 'g-3' })
    expect(screen.getByText('LIVEVIEW player match=g-3')).toBeTruthy()
    document.body.innerHTML = ''
    estado.user = null
    vi.mocked(armarTorneoEnVivo).mockRejectedValueOnce(new Error('57014'))
    await pintar('copa-verano', { match: 'g-3' })
    expect(screen.getByText('DESDE LIVE copa-verano match=g-3')).toBeTruthy()
  })
  it('un ?match repetido o vacío no se pasa (sin error)', async () => {
    estado.user = { id: 'u-free' }
    await pintar('copa-verano', { match: ['g-1', 'g-2'] })
    expect(screen.getByText('LIVEVIEW player')).toBeTruthy()
  })
})

describe('/torneo/[slug]/en-vivo — el anotador de un evento (simulación LB Open 8-dic)', () => {
  const EVENTO = {
    nombre: 'LB Open', cancha: null, fecha: null, pestanas: [], slug: 'lb-open',
    torneos: [{ id: 't1', slug: 'copa-verano', status: 'in_progress' }, { id: 't2', slug: 'lb-ph', status: 'in_progress' }],
  }
  const PH = { torneoSlug: 'lb-ph', grupos: ['P3', 'P4'], href: '/ronda-libre/PH3/score-grupo' }

  it('tras finalizar, con otra tarjeta en curso: su siguiente tarjeta', async () => {
    estado.user = { id: 'u-anotador' }
    estado.evento = EVENTO
    estado.pantallas = [PH]
    await pintar('copa-verano', { tarjeta: 'ABC123' })
    expect(screen.getByText('PASO anotar /ronda-libre/PH3/score-grupo')).toBeTruthy()
    expect(screen.getByText('REGISTRADA')).toBeTruthy()
  })

  it('anota solo el Padre-Hijo y mira el Ryder: sin «Anotar» (Juanjo 11-dic), tampoco con un ?tarjeta= ajeno a este torneo', async () => {
    estado.user = { id: 'u-anotador' }
    estado.evento = EVENTO
    estado.pantallas = [PH]
    await pintar('copa-verano', {})
    expect(screen.queryByText(/^PASO/)).toBeNull()
    document.body.innerHTML = ''
    estado.anotaLaFinalizada = false
    await pintar('copa-verano', { tarjeta: 'PH0003' })
    expect(screen.queryByText(/^PASO/)).toBeNull()
  })

  it('si falla solo la verificación de ?tarjeta=, sigue su «Anotar» de este torneo (y se reporta)', async () => {
    estado.user = { id: 'u-anotador' }
    estado.evento = EVENTO
    estado.pantallas = [PH]
    estado.anotaLaFinalizada = new Error('timeout')
    estado.row = { id: 't2', slug: 'lb-ph', organizer_id: 'org-1' }
    await pintar('lb-ph', { tarjeta: 'PH0002' })
    expect(screen.getByText('PASO anotar /ronda-libre/PH3/score-grupo')).toBeTruthy()
    expect(captureError).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'torneo.en-vivo.acaba-de-finalizar' }))
  })

  it('anota en el torneo que mira: su tarjeta, sin venir de finalizar', async () => {
    estado.user = { id: 'u-anotador' }
    estado.evento = EVENTO
    estado.pantallas = [PH]
    estado.row = { id: 't2', slug: 'lb-ph', organizer_id: 'org-1' }
    await pintar('lb-ph', {})
    expect(screen.getByText('PASO anotar /ronda-libre/PH3/score-grupo')).toBeTruthy()
  })

  it('«quedó registrada» solo para quien llega de finalizar con sesión (también sin evento); nunca al anónimo ni sin ?tarjeta', async () => {
    estado.user = { id: 'u-anotador' }
    estado.evento = null
    await pintar('copa-verano', { tarjeta: 'ABC123' })
    expect(screen.getByText('REGISTRADA')).toBeTruthy()
    document.body.innerHTML = ''
    await pintar('copa-verano', {})
    expect(screen.queryByText('REGISTRADA')).toBeNull()
    document.body.innerHTML = ''
    estado.user = null
    await pintar('copa-verano', { tarjeta: 'ABC123' })
    expect(screen.queryByText('REGISTRADA')).toBeNull()
  })

  it('tras finalizar la última (o sin poder leer sus tarjetas): sin paso; la vuelta al evento es la de la cabecera', async () => {
    estado.user = { id: 'u-anotador' }
    estado.evento = EVENTO
    estado.pantallas = new Error('base caída')
    await pintar('copa-verano', { tarjeta: 'ABC123' })
    expect(screen.queryByText(/^PASO/)).toBeNull()
    expect(captureError).toHaveBeenCalled()
  })

  it('el anónimo y el torneo suelto no consultan tarjetas ni ven el paso', async () => {
    estado.evento = EVENTO
    await pintar('copa-verano', { tarjeta: 'ABC123' })
    expect(screen.queryByText(/^PASO/)).toBeNull()
    estado.user = { id: 'u-anotador' }
    estado.evento = null
    document.body.innerHTML = ''
    await pintar('copa-verano', { tarjeta: 'ABC123' })
    expect(screen.queryByText(/^PASO/)).toBeNull()
  })
})

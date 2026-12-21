// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))
const toast = { showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn(), showWarning: vi.fn() }
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
// «Editar evento» lee el vínculo por su cuenta: acá no interesa.
vi.mock('./AjustesDelEvento', () => ({ AjustesDelEvento: () => null }))
// El marcador y el líder en vivo leen /live por su cuenta (sus tests aparte); acá solo se cuentan los pedidos del panel.
vi.mock('@/components/torneo/MarcadorDeLaCopaEnVivo', () => ({ MarcadorDeLaCopaEnVivo: () => <div data-testid="marcador-copa" /> }))
vi.mock('@/components/torneo/LiderDelTorneoEnVivo', () => ({ LiderDelTorneoEnVivo: () => null }))

import { PanelDelEvento } from './PanelDelEvento'
import type { PanelDelEvento as Datos, TorneoDelPanelDelEvento } from '@/lib/data/panel-del-evento'
import type { TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'

const RYDER: TorneoDelPanelDelEvento = {
  id: 't1', slug: 'lb-ryder', name: 'LB Open 2026 Ryder Junior vs Senior', status: 'open', formato_juego: 'match_play', format: null,
  modo_juego: 'neto', hole_count: 9, hoyo_inicio: 1, total_rounds: 1, date_start: '2026-12-12', organizer_id: 'u1',
  cancha: 'C.G. Los Leones', preparacion: { inscritos: 16, grupos: 8, incompletos: 0, conAnotador: 8, sinGrupo: 0 },
}
const PH: TorneoDelPanelDelEvento = {
  ...RYDER, id: 't2', slug: 'lb-ph', name: 'LB Open 2026 Padre e Hijo', status: 'draft', formato_juego: 'scramble',
  hoyo_inicio: 10, preparacion: { inscritos: 0, grupos: 0, incompletos: 0, conAnotador: 0, sinGrupo: 0 },
}
/** El evento como lo lee la portada, a partir de los torneos del panel. */
function enLaPortada(t: TorneoDelPanelDelEvento): TorneoDelEvento {
  return { ...t, date_end: null, course_name: t.cancha, courses: null, cover_image_url: null } as TorneoDelEvento
}
function evento(torneos: readonly [TorneoDelPanelDelEvento, TorneoDelPanelDelEvento]): Datos {
  return {
    id: 'e1', slug: 'lb-open-2026', nombre: 'LB Open 2026', torneos,
    portada: { id: 'e1', slug: 'lb-open-2026', nombre: 'LB Open 2026', organizer_id: 'u1', primero: enLaPortada(torneos[0]), segundo: enLaPortada(torneos[1]) },
  }
}
const EVENTO = evento([RYDER, PH])

describe('PanelDelEvento', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    vi.clearAllMocks()
    fetchSpy = vi.spyOn(globalThis, 'fetch')
  })
  afterEach(() => fetchSpy.mockRestore())

  it('es la portada con otros botones: la foto con el nombre, la cámara, y cada torneo con su estado, lo armado y su acción', () => {
    render(<PanelDelEvento evento={EVENTO} />)
    expect(screen.getByRole('heading', { level: 1, name: 'LB Open 2026' })).toBeTruthy()
    expect(screen.getByTestId('portada-cabecera').textContent).toContain('C.G. Los Leones')
    // Cámara de 44 px sobre la foto: lleva al selector de la foto del evento.
    expect(screen.getByTestId('panel-evento-cambiar-foto').getAttribute('href')).toBe('/organizador/evento/lb-open-2026/foto')
    expect(screen.getByTestId('panel-evento-cambiar-foto').className).toContain('h-11')
    const [ryder, ph] = screen.getAllByTestId('panel-evento-torneo')
    const [estadoRyder, estadoPh] = screen.getAllByTestId('panel-evento-estado')
    expect(estadoRyder.textContent).toBe('Armando lista')
    // Lo armado en una línea (variante B), con lo que vale cada match en la copa.
    expect(within(ryder).getByTestId('panel-evento-linea').textContent).toBe('16 inscritos · 8 matches · 8 de 8 con anotador')
    // Con todo armado, UN botón: «Iniciar torneo»; la preparación queda a mano en un link chico.
    expect(within(ryder).getByTestId('panel-evento-iniciar').getAttribute('href')).toBe('/organizador/lb-ryder/jugadores?paso=preparar&iniciar=1')
    expect(within(ryder).getByTestId('panel-evento-revisar').getAttribute('href')).toBe('/organizador/lb-ryder/jugadores?paso=preparar')
    expect(within(ryder).queryByTestId('panel-evento-preparar')).toBeNull()
    expect(within(ryder).queryByTestId('panel-evento-falta')).toBeNull()
    // El match play muestra la copa desde antes de empezar (0 a 0 y lo que hay en juego).
    expect(screen.getAllByTestId('marcador-copa')).toHaveLength(1)
    expect(estadoPh.textContent).toBe('Borrador')
    // Falta algo: «Preparar» y dice qué; nunca «Iniciar» al lado (Juanjo 9-dic).
    expect(within(ph).getByTestId('panel-evento-preparar').getAttribute('href')).toBe('/organizador/lb-ph/jugadores?paso=inscritos')
    expect(within(ph).queryByTestId('panel-evento-iniciar')).toBeNull()
    // En borrador lo primero es abrir el evento (lo pide el bloque de arriba), no lo que falta adentro.
    expect(within(ph).getByTestId('panel-evento-falta').textContent).toBe('Falta: abrir el evento')
    // Un solo «Abrir el evento» arriba de los torneos, no uno por torneo.
    expect(screen.getAllByTestId('panel-evento-abrir')).toHaveLength(1)
    expect(screen.getByTestId('panel-evento-portada').getAttribute('href')).toBe('/evento/lb-open-2026?portada=1')
    // Ni «Compartir» ni «¿Anotas? Ingresa» del espectador: el panel lleva los suyos.
    expect(screen.queryByTestId('portada-compartir')).toBeNull()
  })

  it('el match ×2 de la copa aparece en la línea', () => {
    const conCapitanes = { ...RYDER, preparacion: { ...RYDER.preparacion!, conValor: [{ valor: 2, matches: 1 }] } }
    render(<PanelDelEvento evento={evento([conCapitanes, PH])} />)
    expect(screen.getAllByTestId('panel-evento-linea')[0].textContent).toBe('16 inscritos · 8 matches · 1 match ×2 · 8 de 8 con anotador')
  })

  it('with a tournament in draft there is no link to share and «Abrir el evento» says why', () => {
    render(<PanelDelEvento evento={EVENTO} />)
    expect(screen.queryByRole('button', { name: 'Compartir link del evento' })).toBeNull()
    expect(screen.getByTestId('panel-evento-abrir-evento').textContent).toContain('la portada y el link no se ven hasta abrirlo')
  })

  it('«Abrir el evento» abre el torneo en borrador con la acción de siempre (/api/game open_inscriptions) y relee la página', async () => {
    fetchSpy.mockResolvedValue(new Response('{}', { status: 200 }))
    render(<PanelDelEvento evento={EVENTO} />)
    fireEvent.click(screen.getByTestId('panel-evento-abrir'))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/game')
    expect(JSON.parse(init.body as string)).toEqual({ action: 'open_inscriptions', tournament_id: 't2' })
    expect(toast.showSuccess).toHaveBeenCalledWith('Evento abierto', 'Ya puedes armar su lista desde «Preparar».')
  })

  it('con los dos en borrador los abre a los dos, uno tras otro, con un solo aviso', async () => {
    fetchSpy.mockImplementation(async () => new Response('{}', { status: 200 }))
    render(<PanelDelEvento evento={evento([{ ...RYDER, status: 'draft' }, PH])} />)
    fireEvent.click(screen.getByTestId('panel-evento-abrir'))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    const ids = fetchSpy.mock.calls.map((c: unknown[]) => JSON.parse((c[1] as RequestInit).body as string).tournament_id)
    expect(ids).toEqual(['t1', 't2'])
    expect(toast.showSuccess).toHaveBeenCalledTimes(1)
    expect(toast.showSuccess).toHaveBeenCalledWith('Evento abierto', 'Ya puedes armar la lista de cada torneo desde su «Preparar».')
  })

  it('si el segundo falla dice cuál, y que el primero sí quedó abierto', async () => {
    fetchSpy
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Falta la cancha' }), { status: 400 }))
    render(<PanelDelEvento evento={evento([{ ...RYDER, status: 'draft' }, PH])} />)
    fireEvent.click(screen.getByTestId('panel-evento-abrir'))
    await waitFor(() => expect(toast.showError).toHaveBeenCalled())
    const [titulo, texto] = toast.showError.mock.calls[0] as [string, string]
    expect(titulo).toMatch(/^«.+» no se abrió$/)
    expect(texto).toMatch(/^Falta la cancha\. «.+» sí quedó abierto\.$/)
    expect(toast.showSuccess).not.toHaveBeenCalled()
  })

  it('si el primero falla no sigue con el segundo, y lo dice', async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: 'Falta la cancha' }), { status: 400 }))
    render(<PanelDelEvento evento={evento([{ ...RYDER, status: 'draft' }, PH])} />)
    fireEvent.click(screen.getByTestId('panel-evento-abrir'))
    await waitFor(() => expect(toast.showError).toHaveBeenCalledWith(expect.stringMatching(/no se abrió$/), 'Falta la cancha.'))
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(toast.showSuccess).not.toHaveBeenCalled()
  })

  it('doble toque: un solo pedido y, abierto, la tarjeta pasa a «Armando lista» sin esperar la relectura', async () => {
    // La relectura no llega (router.refresh no se espera): sin el arreglo el botón volvía y el 2º toque daba 409.
    let responder: (r: Response) => void = () => {}
    fetchSpy.mockImplementation(() => new Promise<Response>((r) => { responder = r }))
    render(<PanelDelEvento evento={EVENTO} />)
    const boton = screen.getByTestId('panel-evento-abrir')
    fireEvent.click(boton)
    fireEvent.click(boton)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    responder(new Response('{}', { status: 200 }))
    await waitFor(() => expect(screen.queryByTestId('panel-evento-abrir')).toBeNull())
    expect(screen.getAllByTestId('panel-evento-estado')[1].textContent).toBe('Armando lista')
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(toast.showError).not.toHaveBeenCalled()
  })

  it('si el servidor rechaza, lo dice con su motivo y relee el estado real', async () => {
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: 'Falta la cancha' }), { status: 400 }))
    render(<PanelDelEvento evento={EVENTO} />)
    fireEvent.click(screen.getByTestId('panel-evento-abrir'))
    await waitFor(() => expect(toast.showError).toHaveBeenCalledWith(expect.stringMatching(/no se abrió$/), 'Falta la cancha.'))
    expect(router.refresh).toHaveBeenCalled()
  })

  it('sin señal: «Sin conexión»', async () => {
    fetchSpy.mockRejectedValue(new TypeError('Failed to fetch'))
    render(<PanelDelEvento evento={EVENTO} />)
    fireEvent.click(screen.getByTestId('panel-evento-abrir'))
    await waitFor(() => expect(toast.showError).toHaveBeenCalledWith(expect.stringMatching(/no se abrió$/), expect.stringContaining('Revisa tu conexión')))
    // El pedido pudo llegar y perderse la respuesta: se relee para no dejar un botón que responde 409.
    expect(router.refresh).toHaveBeenCalled()
  })

  it('un torneo sin lo armado leído lo dice, sin ceros inventados', () => {
    render(<PanelDelEvento evento={evento([{ ...RYDER, preparacion: null }, PH])} />)
    const [ryder] = screen.getAllByTestId('panel-evento-torneo')
    expect(within(ryder).getByTestId('panel-evento-falta').textContent).toContain('revisarlo en «Preparar»')
    expect(within(ryder).getByTestId('panel-evento-preparar')).toBeTruthy()
    expect(within(ryder).queryByTestId('panel-evento-iniciar')).toBeNull()
    expect(within(ryder).getByTestId('panel-evento-linea').textContent).toBe('No pudimos leer lo armado de este torneo.')
  })

  it('with both open, a full-width «Compartir link del evento» opens the share sheet', () => {
    render(<PanelDelEvento evento={evento([RYDER, { ...PH, status: 'open' }])} />)
    expect(screen.queryByTestId('panel-evento-abrir-evento')).toBeNull()
    const compartir = screen.getByRole('button', { name: 'Compartir link del evento' })
    expect(compartir.className).toContain('w-full')
    fireEvent.click(compartir)
    expect(screen.getByText('Copiar link')).toBeTruthy()
  })
})

// @vitest-environment jsdom
// Con el interruptor en «Apagada» (o sin respuesta) la pantalla de siempre no cambia en NADA: ni un nodo, ni un parpadeo.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from './hooks/useCreadorDeRonda'
import { TOPE_PARA_DECIDIR_MS } from './hooks/usePantallaDeNuevaRonda'

const red = vi.hoisted(() => ({ creador: {} as CreadorDeRonda, pantalla: vi.fn(), creando: false, cancha: { error: false, reintentando: false, conHoyos: true, tees: [] as { nombre: string }[] }, reintentar: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
// El catálogo de canchas no llega: el selector se queda en su estado de carga.
vi.mock('@/lib/data/catalogo-de-canchas', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/data/catalogo-de-canchas')>()), fetchCatalogoFedegolf: () => new Promise(() => {}),
}))
vi.mock('./hooks/useCreadorDeRonda', () => ({ useCreadorDeRonda: () => red.creador, recordarUltimaCancha: vi.fn() }))
vi.mock('./hooks/usePermisoDeJuego', () => ({ useEstadoDelPermisoDeJuegosDeLaRonda: () => 'si' }))
vi.mock('./hooks/useEmbudoDeNuevaRonda', () => ({
  useEmbudoDeNuevaRonda: () => ({ marcarCanchaPrecargada: vi.fn(), datosDelEmbudo: () => ({}) }),
}))
vi.mock('./hooks/useSetupDeCancha', async importOriginal => ({
  ...(await importOriginal<typeof import('./hooks/useSetupDeCancha')>()),
  useSetupDeCancha: () => ({
    details: red.cancha.error ? null : { par_total: 72, has_holes: red.cancha.conHoyos }, tees: red.cancha.tees, loops: [], recorridosElegidos: [], setRecorridosElegidos: vi.fn(),
    cargando: red.cancha.reintentando, error: red.cancha.error, reintentando: red.cancha.reintentando, reintentar: red.reintentar,
  }),
}))
vi.mock('./hooks/useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => i, indiceParaHcp: () => ({ estado: 'listo', indice: 10 }),
    datosParaMostrar: () => null, reintentarCarga: vi.fn(),
  }),
}))
vi.mock('./hooks/useNuevaRonda', async importOriginal => {
  const real = await importOriginal<typeof import('./hooks/useNuevaRonda')>()
  return { ...real, useNuevaRonda: () => { const n = real.useNuevaRonda(); return red.creando ? { ...n, creando: true } : n } }
})

import NuevaRondaLibrePage from './page'

const ULTIMA: RondaReciente = {
  course_name: 'C.G. Los Leones', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id: 'c1', tees: 'azul', holes: 18,
  hoyo_inicio: 1, recorridos: [], formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', equiposDeClub: null, skins: null,
  jugadores: [{ nombre: 'Nico', handicap: 8, tees: null, esCreador: false, perfilId: null }],
}
const creador = (over: Partial<CreadorDeRonda> = {}): CreadorDeRonda => ({
  userId: 'u1', nombre: 'Ana', indice: 12.4, genero: null, setIndice: vi.fn(), rondasRecientes: [ULTIMA], rondasLeidas: true,
  ultimaCancha: { id: 'c1', nombre: 'C.G. Los Leones' }, yaCreoUnaRonda: true, cargado: true, ...over,
})
const PANTALLAS: [string, () => CreadorDeRonda][] = [
  ['con la cancha puesta', () => creador()],
  ['sin cancha', () => creador({ ultimaCancha: null, rondasRecientes: [] })],
  ['mientras carga', () => creador({ ultimaCancha: null, rondasRecientes: [], rondasLeidas: false, cargado: false })],
]
const contesta = (pantalla: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify({ pantalla }), { status }))
const enLaUrl = (query: string) => window.history.replaceState(null, '', `/ronda-libre/nueva${query}`)
const pasar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  localStorage.clear()
  red.creador = creador()
  red.creando = false
  red.cancha = { error: false, reintentando: false, conHoyos: true, tees: [] }
  red.reintentar.mockReset()
  red.pantalla.mockReset()
  vi.stubGlobal('fetch', vi.fn((url: string) => (url === '/api/ronda-libre/pantalla' ? red.pantalla() : new Promise(() => {}))))
  enLaUrl('')
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe('Nueva ronda con el interruptor apagado', () => {
  const RESPUESTAS: [string, () => Promise<Response>][] = [
    ['apagado', () => contesta('apagado')],
    ['a pedido, sin pedirla', () => contesta('a_pedido')],
    ['un valor raro', () => contesta('encendido')],
    ['error del servidor', () => contesta('todos', 500)],
    ['sin red', () => Promise.reject(new TypeError('sin red'))],
    ['no contesta nunca', () => new Promise(() => {})],
  ]
  const CASOS = PANTALLAS.flatMap(([p, preparar]) => RESPUESTAS.map(([r, responder]) => [p, r, preparar, responder] as const))

  it.each(CASOS)('%s, %s: ni un cambio en la pantalla desde que se dibuja', async (_, respuesta, preparar, responder) => {
    vi.useFakeTimers()
    red.creador = preparar()
    red.pantalla.mockImplementation(responder)
    if (respuesta !== 'a pedido, sin pedirla') enLaUrl('?pantalla=dos-pasos')
    const { container } = render(<NuevaRondaLibrePage />)
    const alDibujar = container.innerHTML
    const nodos = [...container.querySelectorAll('*')]
    expect(screen.getByRole('link', { name: '← Dashboard' })).toBeTruthy()
    const cambios: MutationRecord[] = []
    const ojo = new MutationObserver(c => { cambios.push(...c) })
    ojo.observe(container, { childList: true, subtree: true, attributes: true, characterData: true })

    await pasar(TOPE_PARA_DECIDIR_MS + 100)
    ojo.disconnect()
    expect(red.pantalla).toHaveBeenCalledTimes(1)
    // React reescribe `name` y `type` de un <input> en cada render, con el mismo valor: eso no es un cambio (lo cubre `innerHTML`).
    expect(cambios.filter(c => !(c.type === 'attributes' && c.target.nodeName === 'INPUT'))).toHaveLength(0)
    expect(container.innerHTML).toBe(alDibujar)
    expect([...container.querySelectorAll('*')].every((n, i) => n === nodos[i])).toBe(true)
  })
})

describe('la pantalla de siempre, con la cancha sin cargar', () => {
  const reintentar = () => screen.queryAllByRole('button', { name: 'Reintentar' })
  beforeEach(() => { red.pantalla.mockReturnValue(contesta('apagado')) })

  it('un solo aviso y un solo «Reintentar», en el pie pegado abajo', () => {
    red.cancha.error = true
    render(<NuevaRondaLibrePage />)
    const cta = document.getElementById('nueva-ronda-cta')!
    expect(reintentar()).toHaveLength(1)
    expect(cta.parentElement!.contains(reintentar()[0])).toBe(true)
    // Lo dice el botón; para el lector de pantalla va además en el aviso, antes de qué hacer.
    const aViva = screen.getAllByText(/No cargaron los tees/).filter(e => !e.classList.contains('sr-only'))
    expect(aViva).toEqual([cta])
    expect(screen.getByRole('status').textContent).toBe('No cargaron los tees. Reintenta o cambia la cancha.')
    expect(document.getElementById(cta.getAttribute('aria-describedby')!)!.textContent).toBe('Reintenta o cambia la cancha.')
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => reintentar()[0].click())
    expect(red.reintentar).toHaveBeenCalledTimes(1)
  })

  it('mientras reintenta, un solo «Cargando la cancha…» y nada que tocar', () => {
    red.cancha.reintentando = true
    render(<NuevaRondaLibrePage />)
    expect(screen.getAllByText(/Cargando la cancha…/).filter(e => !e.classList.contains('sr-only'))).toEqual([document.getElementById('nueva-ronda-cta')])
    expect(reintentar()).toHaveLength(0)
  })

  it('en la carta de damas, si la de varones no se pudo leer, al varón sin índice no se le dice «—»', async () => {
    red.cancha.tees = [{ nombre: 'rojo' }]
    red.creador = creador({ genero: 'M', indice: null })
    render(<NuevaRondaLibrePage />)
    await waitFor(() => expect(document.getElementById('nueva-ronda-cta')!.textContent).toBe('No cargaron los tees'))
    expect(screen.getByRole('button', { name: 'Agregar el índice de Ana' }).textContent).toBe('Índice')
  })

  it('«Datos parciales» sigue bajo la cancha', () => {
    red.cancha.conHoyos = false
    render(<NuevaRondaLibrePage />)
    expect(document.getElementById('nueva-ronda-cancha')!.textContent).toContain('Datos parciales')
  })
})

describe('la pantalla de siempre, lo que los arreglos de la nueva no pueden cambiar', () => {
  const botones = (nombre: RegExp) => screen.queryAllByRole('button', { name: nombre })
  const tocar = (nombre: RegExp) => fireEvent.click(botones(nombre)[0])
  const pie = () => document.getElementById('nueva-ronda-cta') as HTMLButtonElement
  beforeEach(() => { red.pantalla.mockReturnValue(contesta('apagado')) })

  it('«Cada uno»: con gente se conserva al cambiar de formato; sin nadie vuelve a «Yo, por todos» y se puede agregar', () => {
    const { container } = render(<NuevaRondaLibrePage />)
    const campo = () => container.querySelector<HTMLInputElement>('#jugador-2-nombre')
    const cadaUno = () => botones(/^Cada uno/)[0]?.getAttribute('aria-pressed') ?? null
    fireEvent.change(campo()!, { target: { value: 'Pedro' } })
    tocar(/^Cada uno/)
    expect(campo(), 'cada uno anota lo suyo: no se agrega a nadie').toBeNull()
    tocar(/^Match Play/); tocar(/^Stroke Play/)
    expect(cadaUno()).toBe('true')

    tocar(/^Match Play/)
    fireEvent.change(campo()!, { target: { value: '' } })
    tocar(/^Stroke Play/)
    expect(campo(), 'sin nadie la pregunta no se ve: el campo para agregar tampoco puede faltar').not.toBeNull()
    expect(cadaUno()).toBeNull()
    fireEvent.change(campo()!, { target: { value: 'Pía' } })
    expect(cadaUno(), 'con gente vuelve la pregunta, en «Yo, por todos»').toBe('false')
  })

  it.each([
    ['gross', 99, 'Índice fuera de rango', true], ['neto', 99, 'Índice fuera de rango', true], ['gross', null, 'Ir al hoyo 1', false], ['gross', 12.4, 'Ir al hoyo 1', false],
  ])('en %s con índice %s el botón dice «%s»', (modo, indice, texto, frena) => {
    red.creador = creador({ indice, rondasRecientes: [{ ...ULTIMA, modo_juego: modo }] })
    render(<NuevaRondaLibrePage />)
    expect([pie().textContent, pie().disabled]).toEqual([texto, frena])
  })
})

describe('Nueva ronda con el interruptor abierto', () => {
  const vista = () => document.querySelector('[data-vista]')

  it('«A pedido» con el enlace abre la de dos pasos, en el paso 1', async () => {
    red.creador = creador({ rondasRecientes: [] })
    enLaUrl('?pantalla=dos-pasos')
    red.pantalla.mockReturnValue(contesta('a_pedido'))
    render(<NuevaRondaLibrePage />)
    expect(vista()).toBeNull()
    await waitFor(() => expect(vista()?.getAttribute('data-vista')).toBe('paso1'))
    expect(screen.queryByRole('link', { name: '← Dashboard' })).toBeNull()
    expect(vista()?.hasAttribute('inert')).toBe(false)
  })

  it('quien repite su última ronda entra directo al paso 2, y «atrás» lo lleva al 1 con sus jugadores', async () => {
    red.pantalla.mockReturnValue(contesta('todos'))
    render(<NuevaRondaLibrePage />)
    await waitFor(() => expect(vista()?.getAttribute('data-vista')).toBe('paso2'))
    expect(screen.getByRole('button', { name: /^C\.G\. Los Leones 18 hoyos, Stroke Play, Neto$/ })).toBeTruthy()
    act(() => screen.getByRole('button', { name: 'Volver' }).click())
    await waitFor(() => expect(vista()?.getAttribute('data-vista')).toBe('paso1'))
    expect(window.location.pathname).toBe('/ronda-libre/nueva')
  })

  it.each([true, false])('las ayudas son solo de quien nunca creó una (ya creó: %s)', async ya => {
    red.creador = creador({ rondasRecientes: [], yaCreoUnaRonda: ya })
    red.pantalla.mockReturnValue(contesta('todos'))
    render(<NuevaRondaLibrePage />)
    await waitFor(() => expect(vista()?.getAttribute('data-vista')).toBe('paso1'))
    expect(!!screen.queryByText('cuenta cada golpe')).toBe(!ya)
  })

  it('sin saber si ya creó una, sin ayudas', async () => {
    red.creador = creador({ rondasRecientes: [], yaCreoUnaRonda: null })
    red.pantalla.mockReturnValue(contesta('todos'))
    render(<NuevaRondaLibrePage />)
    await waitFor(() => expect(vista()?.getAttribute('data-vista')).toBe('paso1'))
    expect(screen.queryByText('cuenta cada golpe')).toBeNull()
  })

  it('quien ya tuvo la nueva no ve pasar la clásica: espera un momento, y si no hay respuesta queda la clásica', async () => {
    vi.useFakeTimers()
    localStorage.setItem('gp_nueva_ronda_pantalla', 'dos-pasos')
    red.pantalla.mockReturnValue(new Promise(() => {}))
    render(<NuevaRondaLibrePage />)
    expect(screen.getByRole('status', { name: 'Cargando la cancha' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: '← Dashboard' })).toBeNull()
    await pasar(TOPE_PARA_DECIDIR_MS + 10)
    expect(screen.getByRole('link', { name: '← Dashboard' })).toBeTruthy()
  })

  it('mientras se crea la ronda no acepta toques', async () => {
    red.creando = true
    red.pantalla.mockReturnValue(contesta('todos'))
    render(<NuevaRondaLibrePage />)
    await waitFor(() => expect(vista()?.hasAttribute('inert')).toBe(true))
  })
})

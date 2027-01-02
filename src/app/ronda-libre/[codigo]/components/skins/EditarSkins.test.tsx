import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MENSAJE_SKINS_YA_EMPEZO } from '@/lib/data/skins-editar'
import { MAX_JUGADORES_POR_RONDA } from '@/golf/ronda-libre/plantilla-de-jugadores'
import { EditarSkins, TEXTO_DESCARTAR, TEXTO_EDITAR, textoDelPie } from './EditarSkins'
import { MENSAJE_EDITAR_SIN_SENAL, MENSAJE_EDITAR_TOPE, pedidoDeEdicion, puedeEditarElSkins, filasIniciales } from '../../hooks/useEditarSkins'

const base = vi.hoisted(() => {
  const AZUL_Y_BLANCO = [
    { nombre: 'Azul', yardaje_total: 6400, rating: 72, slope: 130 },
    { nombre: 'Blanco', yardaje_total: 6000, rating: 70, slope: 125 },
  ]
  return { AZUL_Y_BLANCO, tees: AZUL_Y_BLANCO, generos: async (): Promise<Map<string, string | null>> => new Map(), cuentas: [] as unknown[] }
})
vi.mock('@/lib/data/ronda-libre-nueva', () => ({
  fetchTeesDeCancha: vi.fn(async () => base.tees),
  fetchGenerosDeCuentas: vi.fn(async () => base.generos()),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
// La búsqueda de cuentas de TarjetaDeRival no va a la red: salvo que la prueba ponga `base.cuentas`, no encuentra a nadie.
vi.mock('../../../nueva/hooks/usePlayerSearch', () => ({
  usePlayerSearch: () => ({ results: base.cuentas, searching: false, open: base.cuentas.length > 0, dismiss: () => {}, containerRef: { current: null } }),
}))

const CREADOR = 'u-creador'
const JUGADORES = [
  { id: 'j2', nombre: 'Beto Soto', user_id: null, handicap: 18.4, tees: 'blanco' },
  { id: 'j1', nombre: 'Ana Pérez', user_id: CREADOR, handicap: 10.2, tees: 'azul' },
]
const ORDEN = ['j1', 'j2']

const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  base.tees = base.AZUL_Y_BLANCO
  base.generos = async () => new Map()
  base.cuentas = []
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

function montar(over: Partial<Parameters<typeof EditarSkins>[0]> = {}) {
  const onGuardado = vi.fn()
  render(
    <EditarSkins
      visible codigo="ABC123" creadorId={CREADOR} jugadores={JUGADORES} orden={ORDEN} courseId="c1" recorridos={null}
      teeGlobal="blanco" pozoPorJugador={10_000} onGuardado={onGuardado} {...over}
    />,
  )
  return { onGuardado }
}
const abrir = () => fireEvent.click(screen.getByRole('button', { name: TEXTO_EDITAR }))
const hoja = () => screen.getByRole('dialog', { name: 'Editar jugadores del Skins' })
const responder = (status: number, cuerpo: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } }))

describe('quién ve «Editar» (puedeEditarElSkins)', () => {
  const vista = { empezado: false, rondaCerrada: false, jugadorIds: ORDEN }
  it('el creador, sin empezar, con la lista que calza: sí', () => {
    expect(puedeEditarElSkins({ userId: CREADOR, creadorId: CREADOR, vista, jugadores: JUGADORES })).toBe(true)
  })
  it('otro jugador o un espectador sin sesión: no', () => {
    expect(puedeEditarElSkins({ userId: 'otro', creadorId: CREADOR, vista, jugadores: JUGADORES })).toBe(false)
    expect(puedeEditarElSkins({ userId: null, creadorId: CREADOR, vista, jugadores: JUGADORES })).toBe(false)
  })
  it('empezado, sin saberlo (campo ausente) o con la ronda cerrada: no', () => {
    expect(puedeEditarElSkins({ userId: CREADOR, creadorId: CREADOR, vista: { ...vista, empezado: true }, jugadores: JUGADORES })).toBe(false)
    expect(puedeEditarElSkins({ userId: CREADOR, creadorId: CREADOR, vista: { rondaCerrada: false, jugadorIds: ORDEN }, jugadores: JUGADORES })).toBe(false)
    expect(puedeEditarElSkins({ userId: CREADOR, creadorId: CREADOR, vista: { ...vista, rondaCerrada: true }, jugadores: JUGADORES })).toBe(false)
  })
  it('la pantalla tiene una lista vieja (falta o sobra alguien): no, guardarla sacaría a alguien', () => {
    expect(puedeEditarElSkins({ userId: CREADOR, creadorId: CREADOR, vista: { ...vista, jugadorIds: ['j1', 'j2', 'j3'] }, jugadores: JUGADORES })).toBe(false)
  })
})

describe('el botón', () => {
  it('no visible: no hay botón', () => {
    montar({ visible: false })
    expect(screen.queryByRole('button', { name: TEXTO_EDITAR })).toBeNull()
  })
  it('visible: dice exactamente «Editar» y abre la hoja con el creador primero', async () => {
    montar()
    abrir()
    const filas = within(hoja()).getAllByRole('listitem')
    expect(filas[0].textContent).toContain('Ana Pérez')
    expect(filas[0].textContent).toContain('(tú)')
    // El creador no se puede quitar.
    expect(within(filas[0]).queryByRole('button', { name: /Quitar/ })).toBeNull()
    expect(await within(hoja()).findAllByRole('combobox', { name: /Tee de/ })).toHaveLength(2)
  })
})

describe('la hoja', () => {
  it('quitar pide confirmación y Cancelar no quita', () => {
    montar()
    abrir()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Quitar a Beto Soto' }))
    expect(within(hoja()).getByText('¿Quitar a Beto Soto del Skins?')).toBeTruthy()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Cancelar' }))
    expect(within(hoja()).getAllByRole('listitem')).toHaveLength(2)
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Quitar a Beto Soto' }))
    const grupo = within(hoja()).getByRole('group', { name: 'Quitar a Beto Soto' })
    fireEvent.click(within(grupo).getByRole('button', { name: 'Quitar' }))
    expect(within(hoja()).getAllByRole('listitem')).toHaveLength(1)
    expect(within(hoja()).getByText('Pozo: $10.000 · 1 jugador')).toBeTruthy()
  })

  it('el pie cambia al sumar un jugador con nombre, y «+ Sumar jugador» se apaga al llegar al tope', () => {
    montar()
    abrir()
    expect(within(hoja()).getByText('Pozo: $20.000 · 2 jugadores')).toBeTruthy()
    const sumar = () => fireEvent.click(within(hoja()).getByRole('button', { name: '+ Sumar jugador' }))
    sumar()
    // Una tarjeta sin nombre todavía no cuenta.
    expect(within(hoja()).getByText('Pozo: $20.000 · 2 jugadores')).toBeTruthy()
    fireEvent.change(within(hoja()).getByLabelText('Nombre del jugador 3'), { target: { value: 'Coni Díaz' } })
    expect(within(hoja()).getByText('Pozo: $30.000 · 3 jugadores')).toBeTruthy()
    sumar()
    expect(within(hoja()).getAllByRole('listitem')).toHaveLength(MAX_JUGADORES_POR_RONDA)
    const boton = within(hoja()).getByRole('button', { name: '+ Sumar jugador' }) as HTMLButtonElement
    expect(boton.disabled).toBe(true)
    expect(within(hoja()).getByText(MENSAJE_EDITAR_TOPE)).toBeTruthy()
  })

  it('un índice inválido bloquea «Guardar»', () => {
    montar()
    abrir()
    fireEvent.change(within(hoja()).getAllByLabelText('Índice')[1], { target: { value: 'abc' } })
    expect((within(hoja()).getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('guardar: PUT con ids de los que estaban, sin perfil_sugerido_id; con éxito cierra y recarga', async () => {
    responder(200, { ok: true })
    const { onGuardado } = montar()
    abrir()
    fireEvent.change(within(hoja()).getAllByLabelText('Índice')[1], { target: { value: '20' } })
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(onGuardado).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('dialog')).toBeNull()
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/ronda-libre/ABC123/skins/jugadores')
    expect(init.method).toBe('PUT')
    const cuerpo = JSON.parse(init.body as string) as { jugadores: Record<string, unknown>[] }
    expect(cuerpo.jugadores).toEqual([
      { id: 'j1', nombre: 'Ana Pérez', user_id: CREADOR, handicap: 10.2, tees: 'azul' },
      { id: 'j2', nombre: 'Beto Soto', user_id: null, handicap: 20, tees: 'blanco' },
    ])
  })

  it('409 «ya empezó»: muestra el mensaje y «Entendido» cierra y recarga', async () => {
    responder(409, { error: MENSAJE_SKINS_YA_EMPEZO })
    const { onGuardado } = montar()
    abrir()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Guardar' }))
    expect(await within(hoja()).findByText(MENSAJE_SKINS_YA_EMPEZO)).toBeTruthy()
    expect(onGuardado).not.toHaveBeenCalled()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onGuardado).toHaveBeenCalledTimes(1)
  })

  it('400 de validación: el mensaje se muestra y se puede corregir sin cerrar', async () => {
    responder(400, { error: 'Índice de Beto Soto: usa un decimal.' })
    montar()
    abrir()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Guardar' }))
    expect(await within(hoja()).findByText('Índice de Beto Soto: usa un decimal.')).toBeTruthy()
    expect(within(hoja()).getByRole('button', { name: 'Guardar' })).toBeTruthy()
  })

  it('sin señal: no reintenta solo (los nuevos volverían a crearse con otro id); pide cerrar y mirar', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    montar()
    abrir()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Guardar' }))
    expect(await within(hoja()).findByText(MENSAJE_EDITAR_SIN_SENAL)).toBeTruthy()
    expect(within(hoja()).getByRole('button', { name: 'Entendido' })).toBeTruthy()
  })
})

describe('revisión Fable #898', () => {
  it('P2-1: a un jugador con cuenta no se le ofrece «Quitar» (la API no lo saca: no hay 409 en bucle)', () => {
    montar({ jugadores: [...JUGADORES, { id: 'j3', nombre: 'Coni Ruiz', user_id: 'u-coni', handicap: 5, tees: null }], orden: ['j1', 'j2', 'j3'] })
    abrir()
    expect(within(hoja()).queryByRole('button', { name: 'Quitar a Coni Ruiz' })).toBeNull()
    expect(within(hoja()).getByRole('button', { name: 'Quitar a Beto Soto' })).toBeTruthy()
  })

  it('P2-5: con «ya empezó» en pantalla, cerrar por el fondo también recarga (como «Entendido»)', async () => {
    responder(409, { error: MENSAJE_SKINS_YA_EMPEZO })
    const { onGuardado } = montar()
    abrir()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Guardar' }))
    expect(await within(hoja()).findByText(MENSAJE_SKINS_YA_EMPEZO)).toBeTruthy()
    fireEvent.click(screen.getByTestId('bottom-sheet-fondo'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onGuardado).toHaveBeenCalledTimes(1)
  })

  it('P2-6: cerrar con cambios pregunta; «Seguir editando» los conserva y «Descartar» cierra sin guardar', () => {
    const { onGuardado } = montar()
    abrir()
    fireEvent.change(within(hoja()).getAllByLabelText('Índice')[1], { target: { value: '20' } })
    fireEvent.click(screen.getByTestId('bottom-sheet-fondo'))
    expect(within(hoja()).getByText(TEXTO_DESCARTAR)).toBeTruthy()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Seguir editando' }))
    expect((within(hoja()).getAllByLabelText('Índice')[1] as HTMLInputElement).value).toBe('20')
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Cerrar' }))
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Descartar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(onGuardado).not.toHaveBeenCalled()
    // Al volver a abrir, la hoja parte de lo guardado.
    abrir()
    expect((within(hoja()).getAllByLabelText('Índice')[1] as HTMLInputElement).value).toBe('18.4')
  })

  it('tees que no cargan: cada jugador muestra el tee que tiene (no queda vacío)', async () => {
    const { fetchTeesDeCancha } = await import('@/lib/data/ronda-libre-nueva')
    vi.mocked(fetchTeesDeCancha).mockRejectedValueOnce(new Error('sin señal'))
    montar()
    abrir()
    expect(await within(hoja()).findByText('No pudimos cargar los tees. El índice sí se puede cambiar.')).toBeTruthy()
    expect(within(hoja()).getByText('Tee Azul')).toBeTruthy()
    expect(within(hoja()).getByText('Tee Blanco')).toBeTruthy()
  })

  it('P2-6: sin cambios, cerrar no pregunta', () => {
    montar()
    abrir()
    fireEvent.click(within(hoja()).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('el Rojo es solo de damas', () => {
  const ROJO = { nombre: 'Rojo', yardaje_total: 5200, rating: 71, slope: 122, genero: 'F', deOtraCarta: true }
  const CON_CUENTAS = [
    { id: 'j1', nombre: 'Ana Pérez', user_id: CREADOR, handicap: 10.2, tees: 'blanco' },
    { id: 'j2', nombre: 'Beto Soto', user_id: 'u-beto', handicap: 18.4, tees: 'blanco' },
    { id: 'j3', nombre: 'Cata Ruiz', user_id: null, handicap: 20, tees: 'blanco' },
  ]
  const ORDEN3 = ['j1', 'j2', 'j3']
  const teesDe = async (nombre: string) => {
    const s = await screen.findByLabelText(`Tee de ${nombre}`)
    return within(s).getAllByRole('option').map(o => (o as HTMLOptionElement).value)
  }
  beforeEach(() => {
    base.tees = [...base.AZUL_Y_BLANCO, ROJO]
    base.generos = async () => new Map([[CREADOR, 'F'], ['u-beto', 'M']])
  })

  it('a un varón con cuenta no se le ofrece; a una dama y a un invitado sin género conocido, sí', async () => {
    montar({ jugadores: CON_CUENTAS, orden: ORDEN3 })
    abrir()
    await waitFor(async () => expect(await teesDe('Beto Soto')).toEqual(['azul', 'blanco']))
    expect(await teesDe('Ana Pérez')).toEqual(['azul', 'blanco', 'rojo'])
    expect(await teesDe('Cata Ruiz')).toEqual(['azul', 'blanco', 'rojo'])
  })

  it('si el varón ya lo tenía, la hoja muestra el que tiene (no otro que no eligió)', async () => {
    montar({ jugadores: CON_CUENTAS.map(j => (j.id === 'j2' ? { ...j, tees: 'rojo' } : j)), orden: ORDEN3 })
    abrir()
    await teesDe('Beto Soto')
    await act(async () => {})
    expect((screen.getByLabelText('Tee de Beto Soto') as HTMLSelectElement).value).toBe('rojo')
    fireEvent.change(screen.getByLabelText('Tee de Beto Soto'), { target: { value: 'azul' } })
    expect(await teesDe('Beto Soto')).toEqual(['azul', 'blanco'])
  })

  it('al varón que heredaba el Rojo de la ronda y le queda un solo tee, se le deja elegirlo: sin eso no se podía guardar', async () => {
    base.tees = [base.AZUL_Y_BLANCO[1], ROJO]
    montar({ jugadores: CON_CUENTAS.map(j => (j.id === 'j2' ? { ...j, tees: null as unknown as string } : { ...j, tees: 'rojo' })), orden: ORDEN3, teeGlobal: 'rojo' })
    abrir()
    await waitFor(async () => expect(await teesDe('Beto Soto')).toEqual(['', 'blanco']))
    const selector = screen.getByLabelText('Tee de Beto Soto')
    expect(within(selector).getByText('Elige tee')).toBeTruthy()
    responder(200, { ok: true })
    fireEvent.change(selector, { target: { value: 'blanco' } })
    expect(screen.getByText('Tee Blanco')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /^Guardar/ }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const { jugadores } = JSON.parse(fetchMock.mock.calls[0][1].body) as { jugadores: { nombre: string; tees: string | null }[] }
    expect(jugadores.find(j => j.nombre === 'Beto Soto')?.tees).toBe('blanco')
  })

  it('si no se pudo leer el género, se ofrecen todos: editar no se bloquea', async () => {
    base.generos = async () => { throw new Error('sin señal') }
    montar({ jugadores: CON_CUENTAS, orden: ORDEN3 })
    abrir()
    expect(await teesDe('Beto Soto')).toEqual(['azul', 'blanco', 'rojo'])
  })

  const sumarAMax = () => {
    base.cuentas = [{ id: 'p-max', name: 'Max Silva', indice: 7.1, genero: 'M', home_club: null, avatar_url: null }]
    fireEvent.click(screen.getByRole('button', { name: /Sumar jugador/ }))
    fireEvent.click(screen.getByRole('button', { name: /cuenta/i }))
    fireEvent.click(screen.getAllByText('Max Silva')[0])
  }
  it('un varón que se suma con su cuenta tampoco lo ve', async () => {
    montar({ jugadores: CON_CUENTAS, orden: ORDEN3 })
    abrir()
    await teesDe('Ana Pérez')
    sumarAMax()
    expect(await teesDe('Max Silva')).toEqual(['azul', 'blanco'])
  })

  it('un varón que se suma en una cancha que solo publica el Rojo no queda sin salida: va con el tee de siempre', async () => {
    base.tees = [ROJO]
    montar({ jugadores: CON_CUENTAS.map(j => ({ ...j, tees: 'rojo' })), orden: ORDEN3, teeGlobal: 'rojo' })
    abrir()
    await act(async () => {})
    sumarAMax()
    responder(200, { ok: true })
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: /^Guardar/ }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    const { jugadores } = JSON.parse(fetchMock.mock.calls[0][1].body) as { jugadores: { nombre: string; tees: string | null }[] }
    expect(jugadores.find(j => j.nombre === 'Max Silva')?.tees).toBe('blanco')
  })
})

describe('el pedido', () => {
  it('un nuevo invitado va sin cuenta y con sus datos; uno con cuenta, con la sugerencia; los sin nombre no van', () => {
    const filas = [
      ...filasIniciales(JUGADORES, CREADOR, ORDEN),
      { clave: 'n1', tipo: 'nuevo' as const, rival: { id: 'n1', tipo: 'invitado' as const, nombre: ' Coni ', telefono: '+569', handicap: 5, tees: null, profileId: 'p-x' } },
      { clave: 'n2', tipo: 'nuevo' as const, rival: { id: 'n2', tipo: 'cuenta' as const, nombre: 'Dani', telefono: '', handicap: 7, tees: 'azul', profileId: 'p-dani' } },
      { clave: 'n3', tipo: 'nuevo' as const, rival: { id: 'n3', tipo: 'invitado' as const, nombre: '  ', telefono: '', handicap: null, tees: null, profileId: null } },
    ]
    const pedido = pedidoDeEdicion(filas, CREADOR)
    expect(pedido).toHaveLength(4)
    expect(pedido[2]).toEqual({
      nombre: 'Coni', user_id: null, perfil_sugerido_id: null, handicap: 5, tees: null, is_guest: true, telefono_invitado: '+569', nombre_invitado: 'Coni',
    })
    expect(pedido[3]).toMatchObject({ nombre: 'Dani', perfil_sugerido_id: 'p-dani', is_guest: false })
    expect('perfil_sugerido_id' in pedido[1]).toBe(false)
  })

  it('textoDelPie', () => {
    expect(textoDelPie(40_000, 4)).toBe('Pozo: $40.000 · 4 jugadores')
    expect(textoDelPie(0, 3)).toBe('Sin pozo · 3 jugadores')
  })
})

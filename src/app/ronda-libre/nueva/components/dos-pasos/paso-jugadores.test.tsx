// @vitest-environment jsdom
// El paso 2 con el formulario de verdad (`useNuevaRonda`) y el historial del navegador; solo la red es falsa.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CourseTee, RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from '../../hooks/useCreadorDeRonda'
import type { SearchResult } from '../../hooks/usePlayerSearch'

const red = vi.hoisted(() => ({
  creador: {} as CreadorDeRonda, tees: [] as CourseTee[], error: false, hoyosCargados: true, rojoSinLeer: undefined as true | undefined, releyendo: false, reintentar: vi.fn(), teesPedidos: [] as string[],
  cuentas: [] as SearchResult[], fetch: vi.fn(), replace: vi.fn(), carta: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: red.replace }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('@/components/CourseSelector', () => ({ default: () => null }))
vi.mock('../../hooks/useCreadorDeRonda', async () => {
  const { useState } = await import('react')
  return {
    recordarUltimaCancha: vi.fn(),
    useCreadorDeRonda: () => {
      const [indice, setIndice] = useState(red.creador.indice)
      return { ...red.creador, indice, setIndice }
    },
  }
})
vi.mock('../../hooks/usePermisoDeJuego', () => ({ useEstadoDelPermisoDeJuegosDeLaRonda: () => 'si' }))
vi.mock('../../hooks/useEmbudoDeNuevaRonda', () => ({
  useEmbudoDeNuevaRonda: () => ({ marcarCanchaPrecargada: vi.fn(), datosDelEmbudo: () => ({}) }),
}))
vi.mock('../../hooks/usePlayerSearch', () => ({
  usePlayerSearch: (t: string) => ({ results: t.trim().length < 2 ? [] : red.cuentas, searching: false }),
}))
vi.mock('../../hooks/useSetupDeCancha', async () => {
  const { useState } = await import('react')
  return {
    PLAZO_DE_LA_CANCHA_MS: 12_000,
    useSetupDeCancha: () => {
      const [recorridosElegidos, setRecorridosElegidos] = useState<string[]>([])
      return {
        details: { par_total: 72, has_holes: red.hoyosCargados }, tees: red.tees, loops: [], recorridosElegidos, setRecorridosElegidos,
        cargando: false, error: red.error, rojoSinLeer: red.rojoSinLeer, releyendo: red.releyendo, reintentar: red.reintentar,
      }
    },
  }
})
vi.mock('@/lib/data/ronda-libre-nueva', async original => ({
  ...(await original<typeof import('@/lib/data/ronda-libre-nueva')>()), fetchCartaDeVarones: red.carta,
}))
vi.mock('../../hooks/useHandicapDeCancha', () => ({
  useHandicapDeCancha: ({ teesEnJuego }: { teesEnJuego: string[] }) => {
    red.teesPedidos = teesEnJuego
    return {
      golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => (i == null ? null : Math.round(i) + 1),
      indiceParaHcp: (h: number) => (h > 50 ? { estado: 'fuera-de-rango' } : { estado: 'listo', indice: h - 0.6 }),
      datosParaMostrar: () => ({ slope: 128, courseRating: 71.2, par: 72 }), reintentarCarga: vi.fn(),
    }
  },
}))

import { conElHistorial } from '../../hooks/historial-de-prueba'
import { useNuevaRonda } from '../../hooks/useNuevaRonda'
import { NuevaRondaDosPasos } from './NuevaRondaDosPasos'

const tee = (nombre: string) => ({ nombre }) as CourseTee
const jugador = (nombre: string, over: Partial<RondaReciente['jugadores'][number]> = {}) =>
  ({ nombre, handicap: 8, tees: 'azul', esCreador: false, perfilId: null, ...over })
const ronda = (jugadores: RondaReciente['jugadores'], over: Partial<RondaReciente> = {}): RondaReciente => ({
  course_name: 'C.G. Los Leones', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id: 'c1', tees: 'azul', holes: 18,
  hoyo_inicio: 1, recorridos: [], formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', equiposDeClub: null, skins: null,
  jugadores, ...over,
})
const creador = (over: Partial<CreadorDeRonda> = {}): CreadorDeRonda => ({
  userId: 'u1', nombre: 'Ana', indice: 12.4, genero: 'F', setIndice: vi.fn(), rondasLeidas: true,
  rondasRecientes: [ronda([jugador('Nico'), jugador('Pía', { handicap: null, perfilId: 'p-pia', genero: 'F' }), jugador('Max', { genero: 'M' }), jugador('Tomás')])],
  ultimaCancha: { id: 'c1', nombre: 'C.G. Los Leones' }, yaCreoUnaRonda: true, cargado: true, ...over,
})

function Pantalla() { return <NuevaRondaDosPasos nueva={useNuevaRonda()} /> }
const boton = (name: string | RegExp, en: HTMLElement = document.body) => within(en).getByRole('button', { name })
const tocar = (name: string | RegExp, en?: HTMLElement) => fireEvent.click(boton(name, en))
const hay = (name: string | RegExp) => screen.queryByRole('button', { name }) != null
const escribir = (etiqueta: string, value: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } })
const enVista = (v: string) => waitFor(() => expect(document.querySelector('[data-vista]')?.getAttribute('data-vista')).toBe(v))
const hojaCerrada = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
const ficha = () => screen.getByRole('dialog')
const nombres = () => within(screen.getByRole('list', { name: 'Jugadores' })).getAllByRole('listitem').map(f => f.textContent ?? '')
const cta = () => document.getElementById('nueva-ronda-cta') as HTMLButtonElement
const enElPie = () => document.getElementById('nueva-ronda-aviso')?.textContent
const abrirDe = (nombre: string) => fireEvent.click(within(screen.getByRole('list', { name: 'Jugadores' })).getByText(nombre))

/** Con la última ronda en su cancha se abre en el paso 2: para elegir otro juego se vuelve al 1, como lo haría el jugador. */
async function alPaso1() {
  render(<Pantalla />)
  const donde = () => document.querySelector('[data-vista]')?.getAttribute('data-vista')
  if (donde() === 'paso2') tocar('Volver')
  await enVista('paso1')
}
async function alPaso2(formato?: string, modo: 'Neto' | 'Gross' = 'Neto') {
  await alPaso1()
  if (formato) tocar(formato)
  tocar(new RegExp(`^${modo}`))
  tocar('Elegir jugadores')
  await enVista('paso2')
}
async function agregar(...quienes: RegExp[]) {
  tocar('Agregar jugador')
  await enVista('agregar')
  for (const q of quienes) tocar(q)
  tocar(/^Agregar \d jugador/)
  await enVista('paso2')
}
const cuerpo = () => JSON.parse(red.fetch.mock.calls.find(([u]) => String(u).includes('/create'))?.[1].body)

beforeEach(() => {
  Object.assign(red, { creador: creador(), tees: [tee('Azul'), tee('Blanco'), tee('Rojo')], error: false, hoyosCargados: true, rojoSinLeer: undefined, releyendo: false, cuentas: [], teesPedidos: [] })
  red.reintentar.mockReset()
  red.replace.mockReset()
  red.carta.mockReset().mockResolvedValue(null)
  red.fetch.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ codigo: 'ABC123' }) })
  vi.stubGlobal('fetch', red.fetch)
  vi.stubGlobal('scrollTo', vi.fn())
  window.history.replaceState(null, '', '/ronda-libre/nueva')
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('los datos parciales de la cancha', () => {
  it('quien repite llega directo al paso 2 y los ve ahí', async () => {
    red.hoyosCargados = false
    render(<Pantalla />)
    await enVista('paso2')
    expect(screen.getByRole('note').textContent).toContain('Datos parciales')
  })
  it('con la cancha completa no hay aviso', async () => {
    render(<Pantalla />)
    await enVista('paso2')
    expect(screen.queryByRole('note')).toBeNull()
  })
})

describe('la lista', () => {
  it('parte con el creador: su índice, su HCP a 18, su tee y el logo de su cuenta', async () => {
    await alPaso2()
    expect(nombres()).toEqual(['Ana(tú)Índice 12.413Azul'])
    expect(screen.getByRole('img', { name: 'Con cuenta en Golfers+' })).toBeTruthy()
    expect(cta().textContent).toContain('Ir al hoyo 1')
  })

  it('agrega a varios de una vez y cada uno trae su índice; los agregados no se vuelven a ofrecer', async () => {
    await alPaso2()
    await agregar(/^Nico/, /^Tomás/)
    expect(nombres().map(t => t.slice(0, 4))).toEqual(['Ana(', 'Nico', 'Tomá'])
    tocar('Agregar jugador')
    await enVista('agregar')
    expect(hay(/^Nico/)).toBe(false)
    expect(hay(/^Max/)).toBe(true)
  })

  it('no deja elegir más de los que caben, y con la ronda llena no hay cómo agregar', async () => {
    await alPaso2()
    await agregar(/^Nico/, /^Pía/)
    tocar('Agregar jugador')
    await enVista('agregar')
    // Queda un cupo: elegir a otro lo cambia.
    tocar(/^Max/); tocar(/^Tomás/)
    expect(boton(/^Max/).getAttribute('aria-pressed')).toBe('false')
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(nombres()).toHaveLength(4)
    expect(hay('Agregar jugador')).toBe(false)
  })

  it('un doble toque en «Agregar» no los duplica', async () => {
    await alPaso2()
    tocar('Agregar jugador')
    await enVista('agregar')
    tocar(/^Nico/)
    const b = boton('Agregar 1 jugador')
    act(() => { b.click(); b.click() })
    await enVista('paso2')
    expect(nombres()).toHaveLength(2)
  })

  it('quitar saca al jugador, cierra la ficha y se queda en el paso 2', async () => {
    await alPaso2()
    await agregar(/^Nico/, /^Tomás/)
    abrirDe('Nico')
    await conElHistorial(() => tocar('Quitar', ficha()))
    await hojaCerrada()
    await enVista('paso2')
    expect(nombres().map(t => t.slice(0, 4))).toEqual(['Ana(', 'Tomá'])
  })
})

describe('agregar: cuentas e invitados', () => {
  it('una cuenta buscada entra vinculada, con su índice; un varón no se lleva el Rojo', async () => {
    red.creador = creador({ rondasRecientes: [ronda([jugador('Nico')], { tees: 'rojo' })] })
    red.cuentas = [{ id: 'p-cris', name: 'Cristián', indice: 4.5, genero: 'M' }]
    await alPaso2()
    abrirDe('Ana')
    tocar('Rojo', ficha()); tocar('Listo', ficha())
    await hojaCerrada()
    tocar('Agregar jugador')
    await enVista('agregar')
    escribir('Nombre', 'cris')
    tocar(/^Cristián/)
    // Elegido, el buscador se limpia y queda a la vista entre los elegidos.
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('')
    expect(boton(/^Cristián/).getAttribute('aria-pressed')).toBe('true')
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(nombres()[1]).toContain('Elige tee')
    expect(cta().textContent).toBe('Falta un tee')
    fireEvent.click(cta())
    expect(ficha().textContent).toContain('Cristián')
    expect(within(ficha()).queryByRole('button', { name: /Rojo/ })).toBeNull()
    tocar('Blanco', ficha()); tocar('Listo', ficha())
    await hojaCerrada()
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores[1]).toMatchObject({ nombre: 'Cristián', perfil_sugerido_id: 'p-cris', handicap: 4.5, tees: 'blanco', is_guest: false })
  })

  it('carta que solo publica el Rojo de damas: al varón no se le nombra un tee que no está, ni en su fila ni al elegirlo', async () => {
    Object.assign(red, { tees: [tee('Rojo')] })
    red.creador = creador({ genero: 'F', rondasRecientes: [ronda([jugador('Hugo', { genero: 'M', perfilId: 'p-hugo', tees: 'blanco' })], { tees: 'rojo' })] })
    await alPaso2()
    tocar('Agregar jugador')
    await enVista('agregar')
    expect(boton(/^Hugo/).textContent).not.toContain('Blanco')
    tocar(/^Hugo/)
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(nombres()[0]).toContain('Rojo')
    expect(nombres()[1]).toMatch(/Hugo.*—/)
    expect(nombres()[1]).not.toMatch(/Blanco|Elige tee/)
  })

  it('si la ficha de varones no se pudo leer, el paso 2 ofrece «Reintentar»; leída y sin tees para él, el freno limpio', async () => {
    red.carta.mockRejectedValue(new Error('sin señal'))
    Object.assign(red, { tees: [tee('Rojo')] })
    red.creador = creador({ genero: 'F', rondasRecientes: [ronda([jugador('Hugo', { genero: 'M', perfilId: 'p-hugo', tees: 'azul' })], { tees: 'rojo' })] })
    await alPaso2()
    await agregar(/^Hugo/)
    await waitFor(() => expect(cta().textContent).toBe('No cargaron los tees'))
    expect(enElPie()).not.toContain('carta')
    red.carta.mockResolvedValue(null)
    tocar('Reintentar')
    await waitFor(() => expect(cta().textContent).toBe('Carta de damas'))
    expect(cta().disabled).toBe(true)
    expect(enElPie()).toContain('Hugo no tiene tee en esta carta. Vuelve a elegir la cancha o juega Gross.')
    expect(hay('Reintentar')).toBe(false)
    expect(document.body.textContent).not.toMatch(/No carg|Cargando/)
    expect(nombres()).toEqual([expect.stringMatching(/^Ana.*13Rojo$/), expect.stringMatching(/^Hugo.*—/)])
  })

  it('con «No cargaron los tees» tampoco se pide un índice; leída la carta, vuelve', async () => {
    red.carta.mockRejectedValue(new Error('sin señal'))
    Object.assign(red, { tees: [tee('Rojo')] })
    red.creador = creador({ genero: 'F', indice: null, rondasRecientes: [ronda([jugador('Hugo', { genero: 'M', perfilId: 'p-hugo', handicap: 9, tees: 'azul' })], { tees: 'rojo' })] })
    await alPaso2()
    await agregar(/^Hugo/)
    await waitFor(() => expect(cta().textContent).toBe('No cargaron los tees'))
    expect(hay('Poner índice')).toBe(false)
    expect(document.body.textContent).not.toContain('Juegas gross')
    cleanup()
    window.history.replaceState(null, '', '/ronda-libre/nueva')
    Object.assign(red, { tees: [tee('Azul'), tee('Rojo')] })
    await alPaso2()
    await agregar(/^Hugo/)
    expect(hay('Poner índice')).toBe(true)
  })

  it('con el freno de la carta de damas no se pide un índice, que no lo destraba; con otra cancha vuelve', async () => {
    Object.assign(red, { tees: [tee('Rojo')] })
    red.creador = creador({ genero: 'F', indice: null, rondasRecientes: [ronda([jugador('Hugo', { genero: 'M', perfilId: 'p-hugo', handicap: null, tees: 'azul' })], { tees: 'rojo' })] })
    await alPaso2('Match Play')
    await agregar(/^Hugo/)
    await waitFor(() => expect(cta().textContent).toBe('Carta de damas'))
    expect(hay('Poner índice')).toBe(false)
    expect(nombres()[1]).toMatch(/Hugo.*—/)
    expect(document.body.textContent).not.toContain('Índice requerido')
    cleanup()
    window.history.replaceState(null, '', '/ronda-libre/nueva')
    Object.assign(red, { tees: [tee('Azul'), tee('Rojo')] })
    await alPaso2('Match Play')
    await agregar(/^Hugo/)
    expect(cta().textContent).toBe('Índice requerido')
    // Lleno el match, la vista cambia antes de que llegue el «atrás» del historial; hasta entonces no se abre nada.
    await waitFor(() => expect(window.history.state.nuevaRonda.vista).toBe('paso2'))
    fireEvent.click(cta())
    expect(ficha().textContent).toContain('Ana')
    fireEvent.change(document.getElementById('ficha-indice') as HTMLInputElement, { target: { value: '12' } })
    tocar('Listo', ficha())
    await hojaCerrada()
    fireEvent.click(cta())
    expect(ficha().textContent).toContain('Hugo')
  })

  it('si el Rojo no cargó, el selector de tee de una dama lo dice con «Reintentar»; a un varón no', async () => {
    Object.assign(red, { rojoSinLeer: true, tees: [tee('Azul')] })
    await alPaso2()
    await agregar(/^Max/)
    abrirDe('Ana')
    const aviso = within(ficha()).getByRole('note')
    expect(aviso.textContent).toContain('Rojo no cargó')
    tocar('Reintentar', aviso)
    expect(red.reintentar).toHaveBeenCalledTimes(1)
    tocar('Listo', ficha())
    await hojaCerrada()
    abrirDe('Max')
    expect(within(ficha()).queryByText(/Rojo/)).toBeNull()
  })

  it('mientras el Rojo se vuelve a leer, «Reintentar» está apagado', async () => {
    Object.assign(red, { rojoSinLeer: true, releyendo: true, tees: [tee('Azul'), tee('Blanco')] })
    await alPaso2()
    abrirDe('Ana')
    expect(boton('Reintentar', within(ficha()).getByRole('note')).hasAttribute('disabled')).toBe(true)
  })

  it('creadora en Rojo y un varón recordado que salió de Rojo: no lo hereda, y no se crea hasta elegirle tee', async () => {
    red.creador = creador({ rondasRecientes: [ronda([jugador('Hugo', { genero: 'M', perfilId: 'p-hugo', tees: 'rojo' })], { tees: 'rojo' })] })
    await alPaso2()
    abrirDe('Ana')
    tocar('Rojo', ficha()); tocar('Listo', ficha())
    await hojaCerrada()
    await agregar(/^Hugo/)
    expect(nombres()[0]).toContain('Rojo')
    expect(nombres()[1]).toContain('Elige tee')
    expect(nombres()[1]).not.toContain('Rojo')
    expect(cta().textContent).toMatch(/tee/i)
    fireEvent.click(cta())
    expect(red.fetch).not.toHaveBeenCalled()
    expect(ficha().textContent).toContain('Hugo')
    tocar('Azul', ficha()); tocar('Listo', ficha())
    await hojaCerrada()
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores.map((j: { tees: string }) => j.tees)).toEqual(['rojo', 'azul'])
  })

  it('un invitado en neto pasa por su ficha y entra junto a los ya elegidos', async () => {
    await alPaso2()
    tocar('Agregar jugador')
    await enVista('agregar')
    tocar(/^Nico/)
    escribir('Nombre', 'Lalo')
    tocar('Agregar a Lalo sin cuenta')
    await enVista('ficha')
    escribir('Índice', '18.5')
    tocar('Blanco')
    expect(red.teesPedidos).toContain('blanco')
    expect(screen.getByText('18.5 × 128 ÷ 113 + (71.2 − 72)')).toBeTruthy()
    escribir('Teléfono (opcional)', '912345678')
    tocar('Agregar 2 jugadores')
    await enVista('paso2')
    expect(nombres().map(t => t.slice(0, 4))).toEqual(['Ana(', 'Nico', 'Lalo'])
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores[2]).toMatchObject({ nombre: 'Lalo', handicap: 18.5, tees: 'blanco', is_guest: true, telefono_invitado: '912345678' })
  })

  it('dos personas con el mismo nombre: el segundo se agrega igual, como en la clásica', async () => {
    await alPaso2(undefined, 'Gross')
    for (let i = 0; i < 2; i++) {
      tocar('Agregar jugador')
      await enVista('agregar')
      escribir('Nombre', 'Lalo')
      tocar('Agregar a Lalo sin cuenta')
      await enVista('paso2')
    }
    expect(nombres()).toEqual(['Ana(tú)', 'Lalo', 'Lalo'])
  })

  it('en gross el invitado entra directo, sin pedirle índice', async () => {
    await alPaso2(undefined, 'Gross')
    tocar('Agregar jugador')
    await enVista('agregar')
    escribir('Nombre', 'Lalo')
    tocar('Agregar a Lalo sin cuenta')
    await enVista('paso2')
    expect(nombres()).toEqual(['Ana(tú)', 'Lalo'])
  })

  it('volver desde la ficha del invitado no pierde a los elegidos ni agrega a nadie', async () => {
    await alPaso2()
    await invitarALalo(/^Nico/)
    act(() => window.history.back())
    await enVista('agregar')
    expect(marcado(/^Nico/)).toBe(true)
    act(() => window.history.back())
    await enVista('paso2')
    expect(nombres()).toHaveLength(1)
  })
})

/** Marca a `quienes` y abre la ficha de Lalo, sin cuenta. */
async function invitarALalo(...quienes: RegExp[]) {
  tocar('Agregar jugador')
  await enVista('agregar')
  for (const q of quienes) tocar(q)
  escribir('Nombre', 'Lalo')
  tocar('Agregar a Lalo sin cuenta')
  await enVista('ficha')
}
const marcado = (name: RegExp) => boton(name).getAttribute('aria-pressed') === 'true'
const quienes = () => nombres().map(t => t.slice(0, 4))

// Entra a la ronda exactamente lo que se ve marcado: el invitado es un elegido más y tiene su lugar desde que se abre su ficha.
describe('agregar: nadie se pierde sin que se vea', () => {
  it('Match Play: el invitado reemplaza al que estaba marcado, y es él quien entra', async () => {
    await alPaso2('Match Play')
    await invitarALalo(/^Nico/)
    escribir('Índice', '18')
    tocar('Agregar a Lalo')
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Lalo'])
  })

  it('Match Play en Gross: lo mismo, sin pasar por la ficha', async () => {
    await alPaso2('Match Play', 'Gross')
    tocar('Agregar jugador')
    await enVista('agregar')
    tocar(/^Nico/)
    escribir('Nombre', 'Lalo')
    tocar('Agregar a Lalo sin cuenta')
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Lalo'])
  })

  it('Match Play: volver y marcar a otro cambia al invitado por él; «adelante» no abre una ficha sin dueño', async () => {
    await alPaso2('Match Play')
    await invitarALalo()
    act(() => window.history.back())
    await enVista('agregar')
    expect(marcado(/^Lalo/)).toBe(true)
    tocar(/^Nico/)
    expect(hay(/^Lalo/)).toBe(false)
    await conElHistorial(() => window.history.forward())
    await enVista('agregar')
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Nico'])
  })

  it('con más cupo: volver, marcar uno más, adelante y confirmar; no cabe otro y entran todos', async () => {
    await alPaso2()
    await invitarALalo(/^Nico/)
    escribir('Índice', '18')
    act(() => window.history.back())
    await enVista('agregar')
    expect(marcado(/^Lalo/)).toBe(true)
    tocar(/^Max/)
    // Con Lalo ya son tres: los demás se ven apagados y tocarlos no hace nada.
    expect(boton(/^Tomás/).getAttribute('aria-disabled')).toBe('true')
    tocar(/^Tomás/)
    act(() => window.history.forward())
    await enVista('ficha')
    tocar('Agregar 3 jugadores')
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Nico', 'Lalo', 'MaxÍ'])
  })

  it('con la ronda llena de elegidos, «Sin cuenta» está apagado y no abre nada', async () => {
    await alPaso2()
    tocar('Agregar jugador')
    await enVista('agregar')
    for (const q of [/^Nico/, /^Max/, /^Tomás/]) tocar(q)
    escribir('Nombre', 'Lalo')
    expect(boton('Agregar a Lalo sin cuenta').getAttribute('aria-disabled')).toBe('true')
    tocar('Agregar a Lalo sin cuenta')
    await enVista('agregar')
    escribir('Nombre', '')
    tocar('Agregar 3 jugadores')
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Nico', 'MaxÍ', 'Tomá'])
  })

  it('desde la lista también entra el invitado que quedó marcado, con lo que se le puso', async () => {
    await alPaso2()
    await invitarALalo()
    escribir('Índice', '18.5')
    act(() => window.history.back())
    await enVista('agregar')
    expect(boton(/^Lalo/).textContent).toContain('Índice 18.5')
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(nombres()[1]).toContain('Índice 18.5')
  })

  it('se desmarca como cualquier otro', async () => {
    await alPaso2()
    await invitarALalo(/^Nico/)
    act(() => window.history.back())
    await enVista('agregar')
    tocar(/^Lalo/)
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Nico'])
  })

  it.each(['Neto', 'Gross'] as const)('un doble toque en «Sin cuenta» no lo agrega dos veces (%s)', async modo => {
    await alPaso2(undefined, modo)
    tocar('Agregar jugador')
    await enVista('agregar')
    escribir('Nombre', 'Lalo')
    const b = boton('Agregar a Lalo sin cuenta')
    act(() => { b.click(); b.click() })
    if (modo === 'Neto') {
      await enVista('ficha')
      tocar('Agregar a Lalo')
    }
    await enVista('paso2')
    expect(quienes()).toEqual(['Ana(', 'Lalo'])
  })

  it('cada uno aparece una sola vez, en la sección de lo que es; sin una lista aparte de «Elegidos»', async () => {
    red.cuentas = [{ id: 'p-cris', name: 'Cristián', indice: 4.5, genero: 'M' }]
    await alPaso2()
    tocar('Agregar jugador')
    await enVista('agregar')
    tocar(/^Nico/)
    escribir('Nombre', 'cris')
    tocar(/^Cristián/)
    expect(screen.queryByText('Elegidos')).toBeNull()
    expect(within(screen.getByRole('group', { name: 'Con cuenta' })).getAllByRole('button')).toHaveLength(1)
    expect(within(screen.getByRole('group', { name: 'Has jugado con' })).getAllByRole('button').map(b => b.textContent?.slice(0, 4))).toEqual(['Nico', 'PíaS', 'MaxÍ', 'Tomá'])
    expect(marcado(/^Cristián/) && marcado(/^Nico/)).toBe(true)
  })
})

describe('el índice', () => {
  it('a un jugador con cuenta sin índice se le puede poner: el aviso abre su ficha y se va al ponerlo', async () => {
    await alPaso2()
    await agregar(/^Pía/)
    expect(screen.getByRole('note').textContent).toContain('Pía juega gross.')
    tocar('Poner índice')
    escribir('Índice', '20.1')
    tocar('Listo', ficha())
    await hojaCerrada()
    expect(screen.queryByRole('note')).toBeNull()
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores[1]).toMatchObject({ nombre: 'Pía', perfil_sugerido_id: 'p-pia', handicap: 20.1 })
  })

  it('el creador sin índice en neto: no crea hasta ponerlo', async () => {
    red.creador = creador({ indice: null })
    await alPaso2()
    fireEvent.click(cta())
    expect(red.fetch).not.toHaveBeenCalled()
    // Lo dicen su cuadro «Índice», que es donde se toca, y el botón. Nada más.
    expect(screen.queryByRole('note')).toBeNull()
    expect([cta().textContent, enElPie()]).toEqual(['Índice requerido', ''])
    expect(nombres()).toEqual([expect.stringMatching(/^Ana\D*\(tú\)Índice(Azul|Blanco|Rojo)?$/)])
    tocar(/^Ana/)
    escribir('Índice', '9')
    tocar('Listo', ficha())
    await hojaCerrada()
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores[0]).toMatchObject({ user_id: 'u1', handicap: 9 })
  })

  it('si basta con el índice de uno cualquiera no hay a quién nombrar: lo dice el botón, una sola vez', async () => {
    red.creador = creador({ indice: null })
    await alPaso2()
    await agregar(/^Pía/)
    expect(screen.queryByRole('note')).toBeNull()
    expect([cta().textContent, enElPie()]).toEqual(['Índice requerido', ''])
    // El botón apagado no se anuncia: el lector de pantalla lo oye en el aviso.
    expect(document.getElementById('nueva-ronda-aviso')?.parentElement?.textContent).toContain('Índice requerido')
  })

  it('«Plus» pone el signo que el teclado numérico no trae', async () => {
    await alPaso2()
    abrirDe('Ana')
    expect(screen.getByLabelText('Índice').getAttribute('inputmode')).toBe('decimal')
    escribir('Índice', '2.1')
    tocar('Índice plus', ficha())
    expect(boton('Índice plus', ficha()).getAttribute('aria-pressed')).toBe('true')
    tocar('Listo', ficha())
    await hojaCerrada()
    expect(nombres()[0]).toContain('Índice +2.1')
  })

  it.each(['12.35', '+', 'abc', '99'])('«%s» no cierra la ficha', async malo => {
    await alPaso2()
    abrirDe('Ana')
    escribir('Índice', malo)
    expect(within(ficha()).getByRole('alert')).toBeTruthy()
    expect((boton('Listo', ficha()) as HTMLButtonElement).disabled).toBe(true)
  })

  it('HCP a mano: manda en la fila, viaja con el índice propio, y volver al índice lo borra', async () => {
    await alPaso2()
    await agregar(/^Nico/)
    abrirDe('Nico')
    tocar('HCP a mano', ficha())
    expect(screen.getByLabelText('HCP').getAttribute('inputmode')).toBe('numeric')
    escribir('HCP', '14')
    expect(within(ficha()).queryByText(/÷ 113/)).toBeNull()
    tocar('Listo', ficha())
    await hojaCerrada()
    expect(nombres()[1]).toBe('NicoHCP a mano14Azul')
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores[1]).toMatchObject({ hcp_a_mano: 14, indice_propio: 8 })
  })

  it('volver de «HCP a mano» a «Índice» lo borra', async () => {
    await alPaso2()
    abrirDe('Ana')
    tocar('HCP a mano', ficha()); escribir('HCP', '14'); tocar('Índice', ficha())
    tocar('Listo', ficha())
    await hojaCerrada()
    expect(nombres()).toEqual(['Ana(tú)Índice 12.413Azul'])
  })

  it('en gross, un índice fuera de rango se dice en la fila y se corrige en su ficha', async () => {
    red.creador = creador({ indice: 99 })
    await alPaso2(undefined, 'Gross')
    expect(cta().textContent).toBe('Índice fuera de rango')
    expect(nombres()).toEqual(['Ana(tú)Revisa el índice'])
    fireEvent.click(cta())
    expect(hay('HCP a mano')).toBe(false)
    fireEvent.change((document.getElementById('ficha-indice') as HTMLInputElement), { target: { value: '9.9' } })
    // El campo no desaparece bajo el dedo al quedar bien.
    expect((document.getElementById('ficha-indice') as HTMLInputElement).value).toBe('9.9')
    tocar('Listo', ficha())
    await hojaCerrada()
    expect(nombres()).toEqual(['Ana(tú)'])
    expect((cta() as HTMLButtonElement).disabled).toBe(false)
  })

  it('un HCP con decimales no vale', async () => {
    await alPaso2()
    abrirDe('Ana')
    tocar('HCP a mano', ficha()); escribir('HCP', '12.5')
    expect(within(ficha()).getByRole('alert').textContent).toContain('número entero')
    expect((boton('Listo', ficha()) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('Match Play', () => {
  it('cabe un rival: muestra la ventaja y la tarjeta la lleva uno', async () => {
    await alPaso2('Match Play')
    expect(cta().textContent).not.toContain('Ir al hoyo')
    await agregar(/^Nico/)
    expect(hay('Agregar jugador')).toBe(false)
    expect(document.body.textContent).toMatch(/Nico recibe|Ana recibe|recibe/)
    expect(screen.queryByRole('group', { name: 'Tarjeta' })).toBeNull()
    expect(cta().textContent).toContain('Ir al hoyo 1')
  })

  it('el rival sin índice frena: lo pide su cuadro', async () => {
    await alPaso2('Match Play')
    await agregar(/^Pía/)
    expect(screen.queryByRole('note')).toBeNull()
    expect([cta().textContent, enElPie()]).toEqual(['Índice requerido', ''])
    expect(nombres()[1]).toMatch(/^PíaÍndice/)
    // Sin los dos HCP no hay ventaja que mostrar, y su tarjeta no vuelve a pedir el índice.
    expect(document.body.textContent).not.toContain('Diferencia de hándicap')
    fireEvent.click(cta())
    expect(red.fetch).not.toHaveBeenCalled()
  })
})

describe('al crear', () => {
  const entrada = () => window.location.pathname + window.location.search

  it('el anotador reemplaza a la única entrada de la pantalla: «atrás» desde él no cae en un formulario listo para otra ronda', async () => {
    const entradas: string[] = []
    red.replace.mockImplementation(() => entradas.push(entrada()))
    red.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, codigo: 'ABC123' }) })
    await alPaso2()
    expect(entrada()).toBe('/ronda-libre/nueva?vista=paso2')
    act(() => { cta().click(); cta().click() })
    await waitFor(() => expect(red.replace).toHaveBeenCalledWith('/ronda-libre/ABC123/score'))
    expect(entradas).toEqual(['/ronda-libre/nueva'])
    expect(red.fetch).toHaveBeenCalledTimes(1)
  })

  it('si falla se queda en el paso 2, con su «atrás» intacto, y se puede reintentar', async () => {
    red.fetch.mockRejectedValueOnce(new Error('sin señal'))
    await alPaso2()
    fireEvent.click(cta())
    await waitFor(() => expect(cta().textContent).toBe('Ir al hoyo 1'))
    expect(red.fetch).toHaveBeenCalledTimes(1)
    expect([entrada(), red.replace.mock.calls.length]).toEqual(['/ronda-libre/nueva?vista=paso2', 0])
    act(() => window.history.back())
    await enVista('paso1')
    tocar('Elegir jugadores')
    await enVista('paso2')
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalledTimes(2))
  })
})

describe('la tarjeta', () => {
  it('«Cada uno la suya»: viaja solo el creador, no se agrega a nadie, y volver los recupera', async () => {
    await alPaso2()
    expect(screen.queryByRole('group', { name: 'Tarjeta' })).toBeNull()
    await agregar(/^Nico/)
    tocar('Cada uno la suya')
    expect(nombres()).toHaveLength(1)
    expect(hay('Agregar jugador')).toBe(false)
    expect(screen.getByText(/se unen con el enlace/)).toBeTruthy()
    tocar('La llevo yo')
    expect(nombres()).toHaveLength(2)
    tocar('Cada uno la suya')
    fireEvent.click(cta())
    await waitFor(() => expect(red.fetch).toHaveBeenCalled())
    expect(cuerpo().jugadores).toHaveLength(1)
  })
})

describe('los tees y los otros formatos', () => {
  it.each(['Neto', 'Gross'] as const)('si los tees no cargaron no se crea (%s), y se reintenta desde el botón', async modo => {
    red.error = true
    red.tees = []
    await alPaso2(undefined, modo)
    expect(cta().disabled).toBe(true)
    expect(cta().textContent).toBe('No cargaron los tees')
    fireEvent.click(cta())
    expect(red.fetch).not.toHaveBeenCalled()
    tocar('Reintentar')
    expect(red.reintentar).toHaveBeenCalledTimes(1)
    // Lo que aparece y desaparece va arriba del botón: pegado abajo, el botón no se mueve cuando se va «Reintentar».
    expect(boton('Reintentar').compareDocumentPosition(cta()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('el resumen de arriba vuelve al paso 1', async () => {
    await alPaso2()
    tocar(/18 hoyos, Stroke Play, Neto$/)
    await enVista('paso1')
    // La fecha se dice solo cuando no es hoy.
    tocar(/^Fecha/)
    await screen.findByRole('dialog')
    tocar(/^Ayer/)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    tocar('Elegir jugadores')
    await enVista('paso2')
    expect(boton(/18 hoyos, Stroke Play, Neto, Ayer$/)).toBeTruthy()
  })
})

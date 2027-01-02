// @vitest-environment jsdom
// El paso 2 de los equipos, la Timba y el Skins, con el formulario de verdad (`useNuevaRonda`) y el historial del navegador; solo la red es falsa.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { CourseTee, RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from '../../hooks/useCreadorDeRonda'
import type { SearchResult } from '../../hooks/usePlayerSearch'

const red = vi.hoisted(() => ({
  creador: {} as CreadorDeRonda, tees: [] as CourseTee[], error: false, reintentar: vi.fn(), teesPedidos: [] as string[],
  cuentas: [] as SearchResult[], fetch: vi.fn(), replace: vi.fn(),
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
    useSetupDeCancha: () => {
      const [recorridosElegidos, setRecorridosElegidos] = useState<string[]>([])
      return {
        details: { par_total: 72, has_holes: true }, tees: red.tees, loops: [], recorridosElegidos, setRecorridosElegidos,
        cargando: false, error: red.error, reintentar: red.reintentar,
      }
    },
  }
})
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
vi.mock('../../hooks/useCanchaDeLosEquipos', () => ({
  useCanchaDeLosEquipos: () => ({ datosDe: () => ({ slope: 128, courseRating: 71.2, par: 72 }), fallo: false, reintentar: vi.fn() }),
}))
vi.mock('@/lib/red/cliente-con-senal', () => ({ clienteConSenal: () => ({}) }))
vi.mock('@/lib/data/skins-ronda-nueva', async importOriginal => ({
  ...(await importOriginal<object>()),
  contextoSkinsDeRondaNueva: async (_c: unknown, r: { jugadores: { nombre: string; indice: number | null }[] }) => ({
    jugadores: r.jugadores.map(j => ({ nombre: j.nombre, courseHandicap: j.indice == null ? null : Math.round(j.indice) })),
    hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, si: i + 1 })),
  }),
}))

import { KNOWN_FORMAT_KEYS, isTeamFormat } from '@/golf/formats'
import { JUEGOS_A_LA_VISTA, nombreDelJuego } from '../pantalla/juegos'
import type { FormatoJuego } from '@/golf/core/rules'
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
  rondasRecientes: [ronda([jugador('Nico'), jugador('Pía', { handicap: 20, perfilId: 'p-pia', genero: 'F' }), jugador('Max', { genero: 'M' }), jugador('Tomás')])],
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
const filas = (lista: string) => within(screen.getByRole('list', { name: lista })).getAllByRole('listitem').map(f => f.textContent ?? '')
const quienes = (lista: string) => filas(lista).map(t => t.slice(0, 4))
const cta = () => document.getElementById('nueva-ronda-cta') as HTMLButtonElement
const enElPie = () => document.getElementById('nueva-ronda-aviso')?.textContent
const marcada = (name: string | RegExp) => boton(name).getAttribute('aria-pressed') === 'true' || boton(name).getAttribute('aria-checked') === 'true'

/** Elige en el paso 1 cualquier formato o juego, esté a la vista o en «Más», y pasa al paso 2. */
/** Con la última ronda en su cancha se abre en el paso 2: para elegir otro juego se vuelve al 1, como lo haría el jugador. */
async function alPaso1() {
  render(<Pantalla />)
  const donde = () => document.querySelector('[data-vista]')?.getAttribute('data-vista')
  if (donde() === 'paso2') tocar('Volver')
  await enVista('paso1')
}
async function alPaso2(juego: string, modo: 'Neto' | 'Gross' = 'Neto', armar?: () => void) {
  await alPaso1()
  if (JUEGOS_A_LA_VISTA.some(f => nombreDelJuego(f) === juego)) tocar(juego)
  else {
    tocar('Más')
    await enVista('mas')
    tocar(new RegExp(`^${juego}`))
    if (/Timba|Skins/.test(juego)) { await waitFor(() => expect(hay('Listo')).toBe(true)); armar?.(); tocar('Listo') }
    await enVista('paso1')
  }
  tocar(new RegExp(`^${modo}`))
  tocar(/^Elegir (jugadores|equipos)$/)
  await enVista('paso2')
}
async function agregar(...quienes: RegExp[]) {
  fireEvent.click(screen.getAllByRole('button', { name: 'Agregar jugador' })[0])
  await enVista('agregar')
  for (const q of quienes) tocar(q)
  tocar(/^Agregar \d jugador/)
  await enVista('paso2')
  // Con la ronda llena la vista ya es el paso 2 y el historial todavía está volviendo.
  await waitFor(() => expect(window.history.state?.nuevaRonda?.vista).toBe('paso2'))
}
const crear = async () => { fireEvent.click(cta()); await waitFor(() => expect(red.fetch).toHaveBeenCalled()) }
const cuerpo = () => JSON.parse(red.fetch.mock.calls.find(([u]) => String(u).includes('/create'))?.[1].body)

beforeEach(() => {
  Object.assign(red, { creador: creador(), tees: [tee('Azul'), tee('Blanco'), tee('Rojo')], error: false, cuentas: [], teesPedidos: [] })
  red.reintentar.mockReset()
  red.replace.mockReset()
  red.fetch.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ codigo: 'ABC123' }) })
  vi.stubGlobal('fetch', red.fetch)
  vi.stubGlobal('scrollTo', vi.fn())
  window.history.replaceState(null, '', '/ronda-libre/nueva')
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const CUATRO = [/^Nico/, /^Pía/, /^Max/] as const
const FORMATOS_DE_EQUIPO = ['Scramble', 'Best Ball', 'Foursome'] as const

describe('todo formato del motor se crea desde esta pantalla', () => {
  it.each([...KNOWN_FORMAT_KEYS])('%s', async clave => {
    const f = clave as FormatoJuego
    await alPaso2(nombreDelJuego(f))
    await agregar(...(f === 'match_play' ? [/^Nico/] : CUATRO))
    expect(cta().textContent).toContain('Ir al hoyo 1')
    await crear()
    expect(cuerpo().formato_juego).toBe(f)
    expect(cuerpo().jugadores).toHaveLength(f === 'match_play' ? 2 : 4)
    expect(cuerpo().equipos?.map((e: { jugadorIndices: number[] }) => e.jugadorIndices.length) ?? null).toEqual(isTeamFormat(f) ? [2, 2] : null)
  })
})

describe('equipos con jugadores', () => {
  it.each(FORMATOS_DE_EQUIPO)('%s: al entrar falta el compañero, y la fila vacía lo agrega', async formato => {
    await alPaso2(formato)
    expect(filas('Equipo 1')).toHaveLength(2)
    expect(filas('Equipo 1')[1]).toBe('Agregar jugador')
    expect(cta().textContent).toBe('Falta un jugador')
    expect(enElPie()).toBe('')
    fireEvent.click(cta())
    await enVista('agregar')
    tocar(/^Nico/)
    tocar('Agregar 1 jugador')
    await enVista('paso2')
    expect(quienes('Equipo 1')).toEqual(['Ana(', 'Nico'])
    expect(screen.getByText('Juega contra el par. Con un rival hay ganador.')).toBeTruthy()
    expect(cta().disabled).toBe(false)
  })

  it('con tres: en Scramble va un equipo de tres contra el par; en Foursome la segunda pareja espera al que falta', async () => {
    await alPaso2('Scramble')
    await agregar(/^Nico/, /^Pía/)
    expect(filas('Equipo 1')).toHaveLength(3)
    expect(cta().disabled).toBe(false)
    cleanup()
    window.history.replaceState(null, '', '/ronda-libre/nueva')
    await alPaso2('Foursome')
    await agregar(/^Nico/, /^Pía/)
    expect(filas('Equipo 2')).toEqual([expect.stringMatching(/^Pía/), 'Agregar jugador'])
    expect(cta().textContent).toBe('Falta un jugador')
  })

  it('cuatro de una vez quedan en dos parejas', async () => {
    await alPaso2('Best Ball')
    await agregar(...CUATRO)
    expect(quienes('Equipo 1')).toEqual(['Ana(', 'Nico'])
    expect(filas('Equipo 2')).toEqual([expect.stringMatching(/^Pía/), expect.stringMatching(/^Max/)])
    expect(hay('Agregar jugador')).toBe(false)
  })

  it('«Agregar equipo rival» abre el segundo equipo con sus dos lugares', async () => {
    await alPaso2('Scramble')
    await agregar(/^Nico/)
    tocar('Agregar equipo rival')
    expect(filas('Equipo 2')).toEqual(['Agregar jugador', 'Agregar jugador'])
    expect(cta().textContent).toBe('Faltan 2 jugadores')
    expect(enElPie()).toBe('')
    await agregar(/^Max/, /^Tomás/)
    expect(filas('Equipo 2')).toHaveLength(2)
    expect(cta().disabled).toBe(false)
  })

  it('quitar a un jugador deja su lugar en su equipo, no desarma el otro', async () => {
    await alPaso2('Foursome')
    await agregar(...CUATRO)
    fireEvent.click(within(screen.getByRole('list', { name: 'Equipo 2' })).getByText('Max'))
    tocar('Quitar', screen.getByRole('dialog'))
    await hojaCerrada()
    expect(quienes('Equipo 1')).toEqual(['Ana(', 'Nico'])
    expect(filas('Equipo 2')).toHaveLength(2)
    expect(filas('Equipo 2')[1]).toBe('Agregar jugador')
    expect(cta().textContent).toBe('Falta un jugador')
  })

  it('«Cambiar equipos»: mover, renombrar y juntar en un equipo; viajan así', async () => {
    await alPaso2('Scramble')
    await agregar(...CUATRO)
    tocar('Cambiar equipos')
    const hoja = screen.getByRole('dialog')
    escribir('Nombre del equipo 1', 'Los Pinos')
    fireEvent.click(within(hoja).getAllByRole('button', { name: /: (Cambiar con|Mover a)/ })[0])
    expect(boton('Quitar Equipo 2', hoja).parentElement).toBe(boton('Juntar en un equipo', hoja).parentElement)
    tocar('Juntar en un equipo', hoja)
    tocar('Listo', hoja)
    await hojaCerrada()
    expect(filas('Los Pinos')).toHaveLength(4)
    await crear()
    expect(cuerpo().equipos).toHaveLength(1)
    expect(cuerpo().equipos[0].nombre).toBe('Los Pinos')
  })

  it('el HCP del equipo sale del motor, y su hoja dice qué parte entra de cada uno, sin decimales', async () => {
    await alPaso2('Scramble')
    await agregar(/^Nico/)
    tocar(/^HCP del equipo/)
    const hoja = screen.getByRole('dialog')
    const textos = within(hoja).getAllByRole('listitem').map(l => l.textContent)
    expect(textos[0]).toBe('Ana15 % de 13')
    expect(textos[1]).toBe('Nico35 % de 8')
    expect(hoja.textContent).not.toMatch(/\d[.,]\d/)
    expect(textos[2]).toBe(`HCP del equipo${boton(/^HCP del equipo/, document.body).querySelector('b')?.textContent}`)
  })

  it('cada fila dice el mismo HCP del que se saca su parte, aunque el individual salga de otra fuente (acá, índice + 1)', async () => {
    await alPaso2('Scramble')
    await agregar(/^Nico/, /^Max/)
    const enFilas = filas('Equipo 1').slice(0, 3).map(f => /\d[.,]\d(\d+)/.exec(f)?.[1])
    tocar(/^HCP del equipo/)
    const enLaHoja = within(screen.getByRole('dialog')).getAllByRole('listitem').slice(0, 3).map(l => /de (\d+)$/.exec(l.textContent ?? '')?.[1])
    expect(enLaHoja.every(Boolean)).toBe(true)
    expect(enFilas).toEqual(enLaHoja)
  })

  it('con tres en desorden, cada nombre lleva su parte: la mayor al HCP más bajo', async () => {
    await alPaso2('Scramble')
    await agregar(/^Nico/, /^Max/)
    tocar(/^HCP del equipo/)
    const suyas = within(screen.getByRole('dialog')).getAllByRole('listitem').slice(0, 3).map(l => {
      const [, quien, parte, hcp] = /^(\D+?)(\d\d) % de (\d+)$/.exec(l.textContent ?? '') ?? []
      return { quien, parte: Number(parte), hcp: Number(hcp) }
    })
    expect(suyas.map(x => x.quien)).toEqual(['Ana', 'Nico', 'Max'])
    const delMasBajo = [...suyas].sort((a, b) => a.hcp - b.hcp)
    expect(delMasBajo.map(x => x.hcp)).not.toEqual(suyas.map(x => x.hcp))
    expect(delMasBajo.map(x => x.parte)).toEqual([30, 20, 10])
  })

  it('en Gross no hay HCP, y Best Ball no tiene uno de equipo', async () => {
    await alPaso2('Scramble', 'Gross')
    await agregar(/^Nico/)
    expect(hay(/HCP del equipo/)).toBe(false)
    cleanup()
    window.history.replaceState(null, '', '/ronda-libre/nueva')
    await alPaso2('Best Ball')
    await agregar(/^Nico/)
    expect(hay(/HCP del equipo/)).toBe(false)
  })

  it('por equipos no se elige «Tarjeta»: la lleva quien crea, como en la clásica', async () => {
    await alPaso2('Best Ball')
    await agregar(...CUATRO)
    expect(hay('Cada uno la suya')).toBe(false)
    await crear()
    expect(cuerpo().admin_mode).toBe(true)
  })

  it('«Cada uno la suya» y después Scramble: el grupo vuelve entero y la lleva quien crea', async () => {
    await alPaso2('Stroke Play')
    await agregar(/^Nico/)
    tocar('Cada uno la suya')
    tocar(/18 hoyos, Stroke Play, Neto/)
    await enVista('paso1')
    tocar('Scramble')
    tocar('Elegir equipos')
    await enVista('paso2')
    expect(quienes('Equipo 1')).toEqual(['Ana(', 'Nico'])
    await crear()
    expect(cuerpo()).toMatchObject({ admin_mode: true })
    expect(cuerpo().jugadores).toHaveLength(2)
  })

  it('de Scramble con equipos a Stroke Play: siguen todos, sin equipos, y se elige la tarjeta', async () => {
    await alPaso2('Scramble')
    await agregar(...CUATRO)
    tocar(/18 hoyos, Scramble, Neto/)
    await enVista('paso1')
    tocar('Stroke Play')
    tocar('Elegir jugadores')
    await enVista('paso2')
    expect(filas('Jugadores')).toHaveLength(4)
    expect(hay('Cada uno la suya')).toBe(true)
    await crear()
    expect(cuerpo().equipos ?? null).toBeNull()
  })
})

describe('solo equipos', () => {
  it('van los equipos con el HCP del club, sin jugadores; quien anota se elige antes de crear', async () => {
    await alPaso2('Scramble')
    tocar('Solo equipos')
    expect(hay('Agregar jugador')).toBe(false)
    escribir('Nombre del equipo 1', 'Los Pinos')
    escribir('HCP de Los Pinos', '12')
    tocar('Agregar equipo')
    expect(document.activeElement).toBe(screen.getByLabelText('Nombre del equipo 2'))
    expect(cta().disabled).toBe(true)
    expect(marcada('La llevo yo')).toBe(false)
    expect(marcada('Cada equipo')).toBe(false)
    tocar('Cada equipo')
    expect(screen.getByText(/^Tú llevas la de Los Pinos\./)).toBeTruthy()
    await crear()
    expect(cuerpo().equipos_de_club.equipos.map((e: { nombre: string; handicap: number | null }) => [e.nombre, e.handicap])).toEqual([['Los Pinos', 12], ['Equipo 2', null]])
  })

  it('un HCP fuera de rango marca cuál y lo explica el pie; quitar el equipo lo resuelve', async () => {
    await alPaso2('Scramble')
    tocar('Solo equipos')
    tocar('Agregar equipo')
    tocar('La llevo yo')
    escribir('HCP de Equipo 2', '99')
    expect(screen.getByLabelText('HCP de Equipo 2').getAttribute('aria-describedby')).toBe('nueva-ronda-aviso')
    expect(cta().disabled).toBe(true)
    expect(enElPie()).toBeTruthy()
    tocar('Quitar Equipo 2')
    expect(cta().disabled).toBe(false)
  })

  it('anotar drives pide los cuatro nombres y su mínimo; viajan', async () => {
    await alPaso2('Scramble')
    tocar('Solo equipos')
    tocar('Anotar')
    for (const [i, n] of ['A', 'B', 'C', 'D'].entries()) escribir(`Jugador ${i + 1} de Equipo 1`, n)
    await crear()
    expect(JSON.stringify(cuerpo())).toContain('"A","B","C","D"')
  })

  it('volver a «Con jugadores» recupera a los que ya estaban', async () => {
    await alPaso2('Scramble')
    await agregar(/^Nico/)
    tocar('Solo equipos'); tocar('Con jugadores')
    expect(quienes('Equipo 1')).toEqual(['Ana(', 'Nico'])
  })
})

/** A la vista, una pareja por línea y sin «contra»; el lector de pantalla oye la frase entera. */
function parejasEnDosLineas(en: HTMLElement) {
  const frase = en.querySelector('.sr-only')?.textContent ?? ''
  expect(frase).toMatch(/^\S+ y \S+ contra \S+ y \S+$/)
  const lineas = [...(en.querySelector('.sr-only + [aria-hidden]')?.children ?? [])] as HTMLElement[]
  expect(lineas.map(l => l.textContent)).toEqual(frase.split(' contra ').map(p => p.replace(' y ', ' · ')))
  // Un nombre largo se corta en lo suyo: nunca se lleva el de su compañero.
  for (const l of lineas) expect([...l.children].map(n => (n as HTMLElement).style.textOverflow)).toEqual(['ellipsis', '', 'ellipsis'])
}

describe('Timba y Skins', () => {
  it('parejas que rotan: con los cuatro se sortean, y cambiar a uno obliga a sortear de nuevo', async () => {
    await alPaso2('Timba')
    await agregar(/^Nico/, /^Pía/)
    expect(hay('Sortear parejas')).toBe(false)
    expect(cta().disabled).toBe(true)
    await agregar(/^Max/)
    tocar('Sortear parejas')
    expect(filas('Parejas').map(t => t.slice(0, 8))).toEqual([expect.stringMatching(/^1 al 6/), expect.stringMatching(/^7 al 12/), expect.stringMatching(/^13 al 1/)])
    for (const tramo of within(screen.getByRole('list', { name: 'Parejas' })).getAllByRole('listitem')) parejasEnDosLineas(tramo)
    expect(cta().disabled).toBe(false)
    expect(hay('Cada uno la suya')).toBe(false)
    await crear()
    expect([...cuerpo().reglas_juego.sorteo].sort()).toEqual([0, 1, 2])
  })

  it('si las parejas no caben con los nombres enteros, van los cortos; el lector sigue oyendo los enteros', async () => {
    red.creador.rondasRecientes![0].jugadores = [
      ...red.creador.rondasRecientes![0].jugadores.slice(0, 1),
      { ...red.creador.rondasRecientes![0].jugadores[1], nombre: 'Maximiliano Undurraga' },
      { ...red.creador.rondasRecientes![0].jugadores[2], nombre: 'Maximiliano Errázuriz' },
    ]
    const ancho = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(200)
    const medida = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(320)
    await alPaso2('Timba')
    await agregar(/^Nico/, /^Maximiliano U/, /^Maximiliano E/)
    tocar('Sortear parejas')
    const tramo = within(screen.getByRole('list', { name: 'Parejas' })).getAllByRole('listitem')[0]
    const aLaVista = tramo.querySelector('.sr-only + [aria-hidden]')?.textContent
    expect(aLaVista).toContain('M. Undurraga')
    expect(aLaVista).toContain('M. Errázuriz')
    expect(aLaVista).not.toContain('Maximiliano')
    expect(tramo.querySelector('.sr-only')?.textContent).toContain('Maximiliano Undurraga')
    ancho.mockRestore(); medida.mockRestore()
  })

  it('una sola regla para todas las parejas: si una línea no cabe, se acortan todas, y ninguna queda con «…»', async () => {
    const [nico, pia, max] = red.creador.rondasRecientes![0].jugadores
    red.creador.rondasRecientes![0].jugadores = [nico, { ...pia, nombre: 'María José Fernández-Larraín' }, { ...max, nombre: 'Tomás Muestra' }]
    // 7 px por letra en la línea más larga: «M. Fernández-Larraín · T. Muestra» no cabe en 212, las demás sí.
    const ancho = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(212)
    const medida = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      .mockImplementation(function (this: HTMLElement) { return 7 * Math.max(...(this.textContent ?? '').split('\n').map(l => l.length)) })
    await alPaso2('Timba')
    await agregar(/^Nico/, /^María/, /^Tomás/)
    tocar('Sortear parejas')
    const lineas = within(screen.getByRole('list', { name: 'Parejas' })).getAllByRole('listitem')
      .flatMap(t => [...t.querySelector('.sr-only + [aria-hidden]')!.children].map(l => l.textContent!))
    expect(lineas).toHaveLength(6)
    expect([...new Set(lineas.flatMap(l => l.split(' · ')))].sort()).toEqual(['Ana', 'M. Fernández', 'Nico', 'T. Muestra'])
    ancho.mockRestore(); medida.mockRestore()
  })

  it('parejas fijas: se elige al compañero y quedan las dos parejas, una por línea', async () => {
    await alPaso2('Timba', 'Neto', () => tocar(/^La Subterránea/))
    await agregar(...CUATRO)
    tocar(/^Nico/, screen.getByRole('group', { name: 'Tu pareja' }))
    parejasEnDosLineas(screen.getByRole('group', { name: 'Tu pareja' }).parentElement as HTMLElement)
    expect(document.body.textContent).toMatch(/Ana y Nico contra \S+ y \S+/)
  })

  it('Skins: el que no tiene índice se dice una vez, en la lista, y al ponerlo se crea', async () => {
    red.creador = creador({ rondasRecientes: [ronda([jugador('Nico'), jugador('Pía', { handicap: null })])] })
    await alPaso2('Skins')
    await agregar(/^Nico/, /^Pía/)
    await waitFor(() => expect(cta().textContent).toBe('Índice requerido'))
    expect(screen.queryByRole('note')).toBeNull()
    expect(document.body.textContent).not.toMatch(/necesita hándicap/)
    tocar(/^Pía/)
    escribir('Índice', '20')
    tocar('Listo', screen.getByRole('dialog'))
    await hojaCerrada()
    await waitFor(() => expect(cta().disabled).toBe(false))
    await crear()
    expect(cuerpo().jugadores[2].handicap).toBe(20)
  })
})

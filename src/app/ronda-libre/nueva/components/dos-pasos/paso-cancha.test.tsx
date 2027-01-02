// @vitest-environment jsdom
// El paso 1 con el formulario de verdad (`useNuevaRonda`) y el historial del navegador; solo la red y el buscador son falsos.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from '../../hooks/useCreadorDeRonda'

const red = vi.hoisted(() => ({
  creador: {} as CreadorDeRonda, permiso: 'si', neto: true, loops: [] as { recorrido: string; holes: number }[],
  error: false, hoyosCargados: true, reintentar: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: (f: string) => red.neto || f !== 'match-play-neto' }) }))
vi.mock('@/components/CourseSelector', () => ({
  default: ({ onSelect, bajoElBuscador }: { onSelect: (c: { id: string; nombre: string }) => void; bajoElBuscador: React.ReactNode }) => (
    <div>
      <button onClick={() => onSelect({ id: 'c2', nombre: 'C.G. La Posada' })}>C.G. La Posada</button>
      {bajoElBuscador}
    </div>
  ),
}))
vi.mock('../../hooks/useCreadorDeRonda', () => ({ useCreadorDeRonda: () => red.creador, recordarUltimaCancha: vi.fn() }))
vi.mock('../../hooks/usePermisoDeJuego', () => ({ useEstadoDelPermisoDeJuegosDeLaRonda: () => red.permiso }))
vi.mock('../../hooks/useEmbudoDeNuevaRonda', () => ({
  useEmbudoDeNuevaRonda: () => ({ marcarCanchaPrecargada: vi.fn(), datosDelEmbudo: () => ({}) }),
}))
vi.mock('../../hooks/useSetupDeCancha', async () => {
  const { useState } = await import('react')
  return {
    useSetupDeCancha: () => {
      const [recorridosElegidos, setRecorridosElegidos] = useState<string[]>([])
      return {
        details: { par_total: 72, has_holes: red.hoyosCargados }, tees: [], loops: red.loops, recorridosElegidos, setRecorridosElegidos,
        cargando: false, error: red.error, reintentar: red.reintentar,
      }
    },
  }
})
vi.mock('../../hooks/useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => i, indiceParaHcp: () => ({ estado: 'listo', indice: 10 }),
    datosParaMostrar: () => null, reintentarCarga: vi.fn(),
  }),
}))

import { conElHistorial } from '../../hooks/historial-de-prueba'
import { useNuevaRonda } from '../../hooks/useNuevaRonda'
import { NuevaRondaDosPasos } from './NuevaRondaDosPasos'
import { PasoCancha } from './PasoCancha'

const ULTIMA: RondaReciente = {
  course_name: 'C.G. Los Leones', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id: 'c1', tees: 'azul', holes: 18,
  hoyo_inicio: 1, recorridos: [], formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', equiposDeClub: null, skins: null,
  jugadores: [{ nombre: 'Nico', handicap: 8, tees: null, esCreador: false, perfilId: null }],
}
const creador = (over: Partial<CreadorDeRonda> = {}): CreadorDeRonda => ({
  userId: 'u1', nombre: 'Ana', indice: 12.4, genero: null, setIndice: vi.fn(), rondasRecientes: [], rondasLeidas: true,
  ultimaCancha: { id: 'c1', nombre: 'C.G. Los Leones' }, yaCreoUnaRonda: true, cargado: true, ...over,
})
const sinCancha = () => creador({ ultimaCancha: null, rondasRecientes: [] })

function Pantalla() { return <NuevaRondaDosPasos nueva={useNuevaRonda()} /> }
const montar = () => render(<Pantalla />)
const boton = (name: string | RegExp, en: HTMLElement = document.body) => within(en).getByRole('button', { name })
const tocar = (name: string | RegExp, en?: HTMLElement) => fireEvent.click(boton(name, en))
const grupo = (name: string) => screen.getAllByRole('group', { name })[0]
const marcada = (name: string | RegExp) => boton(name).getAttribute('aria-pressed') === 'true'
const enVista = (v: string) => waitFor(() => expect(document.querySelector('[data-vista]')?.getAttribute('data-vista')).toBe(v))
const hojaCerrada = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

beforeEach(() => {
  Object.assign(red, { creador: creador(), permiso: 'si', neto: true, loops: [], error: false, hoyosCargados: true })
  red.reintentar.mockReset()
  vi.stubGlobal('scrollTo', vi.fn())
  window.history.replaceState(null, '', '/ronda-libre/nueva')
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('la cancha', () => {
  it('sin cancha: el botón la nombra y no avanza', async () => {
    red.creador = sinCancha()
    montar()
    expect((boton('Elige la cancha') as HTMLButtonElement).disabled).toBe(true)
    tocar('Buscar cancha')
    await enVista('cancha')
    tocar('C.G. La Posada')
    await enVista('paso1')
    expect(boton(/Cambiar la cancha \(.*La Posada/)).toBeTruthy()
    expect((boton('Elegir jugadores') as HTMLButtonElement).disabled).toBe(false)
  })

  it('mientras carga no ofrece nada que la precarga vaya a pisar', () => {
    red.creador = creador({ ultimaCancha: null, rondasRecientes: [], rondasLeidas: false, cargado: false })
    montar()
    expect(screen.getByRole('status', { name: 'Cargando la cancha' })).toBeTruthy()
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('si los tees no cargan, lo dice y se reintenta ahí mismo', () => {
    red.error = true
    montar()
    expect(screen.getByRole('alert').textContent).toContain('No cargaron los tees.')
    tocar(/Reintentar/)
    expect(red.reintentar).toHaveBeenCalledTimes(1)
  })

  it('avisa los datos parciales, con su ícono', () => {
    red.hoyosCargados = false
    montar()
    expect(screen.getByRole('note').textContent).toContain('Datos parciales')
    expect(screen.getByRole('note').querySelector('svg[aria-hidden="true"]')).toBeTruthy()
  })
})

describe('hoyos, fecha y salida', () => {
  it('con 9 hoyos se elige el nueve y desaparece la salida', () => {
    montar()
    expect(boton(/^Hoyo de salida/)).toBeTruthy()
    tocar('9 hoyos')
    tocar('10 al 18')
    expect(marcada('10 al 18')).toBe(true)
    expect(screen.queryByRole('button', { name: /^Hoyo de salida/ })).toBeNull()
  })

  it('en una cancha de recorridos cada nueve muestra su orden y sus hoyos, y la salida los nombra', async () => {
    red.loops = [{ recorrido: 'Norte', holes: 9 }, { recorrido: 'Sur', holes: 9 }, { recorrido: 'Oriente', holes: 9 }]
    montar()
    tocar(/^Sur/); tocar(/^Norte/)
    expect(boton(/^Sur/).textContent).toBe('Sur1 al 91°')
    expect(boton(/^Norte/).textContent).toBe('Norte10 al 182°')
    expect(boton(/^Oriente/).textContent).toBe('Oriente')
    tocar(/^Hoyo de salida/)
    expect(within(screen.getByRole('dialog')).getAllByRole('group').map(g => g.getAttribute('aria-label'))).toEqual(['Sur, 1 al 9', 'Norte, 10 al 18'])
  })

  it('los nueves llevan su rótulo «Recorrido»: «Azul, Blanca, Roja» solos se leen como tees', () => {
    red.loops = [{ recorrido: 'Azul', holes: 9 }, { recorrido: 'Blanca', holes: 9 }, { recorrido: 'Roja', holes: 9 }]
    montar()
    expect(screen.getByRole('heading', { name: 'Recorrido' })).toBeTruthy()
    expect(within(grupo('Recorrido')).getAllByRole('button').map(b => b.textContent)).toEqual(['Azul', 'Blanca', 'Roja'])
  })

  it('en una cancha de 18 no hay rótulo de recorrido', () => {
    montar()
    tocar('9 hoyos')
    expect(screen.queryByRole('heading', { name: 'Recorrido' })).toBeNull()
  })

  it('falta un nueve: el botón lo dice y no avanza', () => {
    red.loops = [{ recorrido: 'Norte', holes: 9 }, { recorrido: 'Sur', holes: 9 }, { recorrido: 'Oriente', holes: 9 }]
    montar()
    const cta = document.querySelector<HTMLButtonElement>('button[disabled]')
    expect(cta?.textContent).toMatch(/recorrido|nueve/i)
    expect(screen.queryByRole('button', { name: 'Elegir jugadores' })).toBeNull()
  })

  it('elegir el hoyo de salida lo deja en la baldosa y cierra la hoja', async () => {
    montar()
    tocar(/^Hoyo de salida/)
    tocar('Hoyo 10', screen.getByRole('dialog'))
    await hojaCerrada()
    expect(boton('Hoyo de salida 10')).toBeTruthy()
  })

  it('elegir la fecha la deja en la baldosa y cierra la hoja', async () => {
    montar()
    expect(boton('Fecha Hoy')).toBeTruthy()
    tocar(/^Fecha/)
    tocar(/^Ayer/, screen.getByRole('dialog'))
    await hojaCerrada()
    expect(boton('Fecha Ayer')).toBeTruthy()
  })
})

describe('formato y score', () => {
  it('la cuarta celda nombra el formato elegido en «Más»', async () => {
    montar()
    expect(marcada('Stroke Play')).toBe(true)
    tocar('Más')
    await enVista('mas')
    tocar(/^Stableford/)
    await enVista('paso1')
    expect(marcada('Stableford')).toBe(true)
    expect(marcada('Stroke Play')).toBe(false)
  })

  it.each([['timba', /^Timba libre/], ['skins', /^Skins/]])('%s: se arma en su vista y «Listo» vuelve al paso 1', async (vista, nombre) => {
    montar()
    tocar('Más')
    await enVista('mas')
    tocar(nombre)
    await enVista(vista)
    tocar('Listo')
    await enVista('paso1')
    expect(marcada(nombre)).toBe(true)
    tocar('Cómo se juega')
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
  })

  it('Timba: «atrás» cierra la hoja de un valor sin salir de la Timba, y «adelante» la reabre con lo elegido', async () => {
    montar()
    tocar('Más')
    await enVista('mas')
    tocar(/^Timba/)
    await enVista('timba')
    const abrirValor = () => tocar(/^Lo que resta el peor del hoyo: /)
    tocar(/^Personalizado/)
    abrirValor()
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Lo que resta el peor del hoyo' })).toBeTruthy())
    window.history.back()
    await hojaCerrada()
    await enVista('timba')
    abrirValor()
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    tocar('Resta 3')
    await hojaCerrada()
    await enVista('timba')
    window.history.forward()
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
    expect(boton('Resta 3').getAttribute('aria-pressed')).toBe('true')
  })

  it('un juego sin abrir dice «Próximamente» y tocarlo solo explica cómo se juega', async () => {
    red.permiso = 'no'
    montar()
    tocar('Más')
    await enVista('mas')
    const skins = boton(/^Skins/)
    expect(skins.textContent).toContain('Próximamente')
    fireEvent.click(skins)
    expect(screen.getByRole('dialog').textContent).toMatch(/skin/i)
    await enVista('mas')
  })

  it('un Neto con plan se marca «Plan Pro» y tocarlo lo explica sin salir de la pantalla', async () => {
    red.neto = false
    montar()
    tocar('Match Play')
    const neto = boton(/^Neto/)
    expect(neto.textContent).toBe('NetoPlan Pro')
    fireEvent.click(neto)
    const hoja = screen.getByRole('dialog')
    expect(within(hoja).getByRole('link', { name: 'Ver planes' }).getAttribute('href')).toContain(encodeURIComponent('/ronda-libre/nueva'))
    tocar('Seguir en Gross', hoja)
    await hojaCerrada()
    expect(marcada('Gross')).toBe(true)
  })

  it('el plan frena el Neto de ese formato y no el de los demás: Stroke Play, con el mismo usuario, no pide nada', () => {
    red.neto = false
    montar()
    tocar('Match Play')
    expect(grupo('Score').textContent).toBe('NetoPlan ProGross')
    tocar('Stroke Play')
    expect(grupo('Score').textContent).toBe('NetoGross')
    tocar('Neto')
    expect(marcada('Neto')).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('con acceso a Neto no aparece «Plan Pro»', () => {
    montar()
    tocar('Match Play')
    expect(grupo('Score').textContent).toBe('NetoGross')
  })
})

describe('navegación y ayudas', () => {
  // Con «adelante» el historial vuelve a una hoja que lo elegido ya no tiene: nada a la vista y ningún botón respondía.
  const ABRIR: Record<string, () => unknown> = {
    salida: () => tocar(/^Hoyo de salida/),
    'la guía del juego': async () => {
      tocar('Más'); await enVista('mas')
      tocar(/^Skins/); await enVista('skins')
      tocar('Listo'); await enVista('paso1')
      tocar('Cómo se juega')
    },
    'el plan Pro': () => { tocar('Match Play'); tocar(/^Neto/) },
  }
  it.each([['salida', '9 hoyos'], ['la guía del juego', 'Stroke Play'], ['el plan Pro', 'Stroke Play']])(
    'volver con «adelante» a %s cuando ya no corresponde no traba la pantalla', async (hoja, cambio) => {
      red.neto = hoja !== 'el plan Pro'
      montar()
      await ABRIR[hoja]()
      await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
      window.history.back()
      await hojaCerrada()
      tocar(cambio)
      // El suyo y el «atrás» que da la pantalla al ver que esa hoja ya no corresponde.
      await conElHistorial(() => window.history.forward(), 2)
      expect(screen.queryByRole('dialog')).toBeNull()
      tocar(/^Fecha/)
      expect(screen.getByRole('dialog', { name: 'Fecha' })).toBeTruthy()
      window.history.back()
      await hojaCerrada()
      tocar('Elegir jugadores')
      await enVista('paso2')
    })

  it('lleva al paso 2 y vuelve con el foco en el título', async () => {
    montar()
    tocar('Scramble')
    tocar('Elegir equipos')
    await enVista('paso2')
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Equipos' }))
    tocar('Volver')
    await enVista('paso1')
    expect(marcada('Scramble')).toBe(true)
  })

  it('las líneas de ayuda están apagadas, y se prenden con `conAyuda`', () => {
    montar()
    expect(screen.queryByText('se gana por hoyos')).toBeNull()
    cleanup()
    const nav = { vista: 'paso1' as const, hoja: null, abrir: vi.fn(), abrirHoja: vi.fn(), puedeAbrir: () => false, cerrar: vi.fn(), volverA: vi.fn() }
    const ConAyuda = () => <PasoCancha nueva={useNuevaRonda()} nav={nav} conAyuda />
    render(<ConAyuda />)
    expect(screen.getByText('se gana por hoyos')).toBeTruthy()
    expect(screen.getByText('con hándicap')).toBeTruthy()
  })
})

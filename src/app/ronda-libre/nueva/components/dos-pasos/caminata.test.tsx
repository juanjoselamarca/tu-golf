// @vitest-environment jsdom
// Caminata al azar por la pantalla de dos pasos, con la página y el formulario de verdad y el historial del navegador (solo la
// red es falsa): toca lo que haya, escribe cualquier cosa, va atrás y adelante. No prueba un caso: prueba lo que nunca puede pasar.
// Con semilla fija es siempre la misma; para otra o más larga: CAMINATA_SEMILLA=7 CAMINATA_SECUENCIAS=2000 npx vitest run <este archivo>.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { CourseTee, RondaReciente, SetupDeCancha } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from '../../hooks/useCreadorDeRonda'

const SEMILLA = Number(process.env.CAMINATA_SEMILLA ?? 20270102)
const SECUENCIAS = Number(process.env.CAMINATA_SECUENCIAS ?? 200)
const PASOS = Number(process.env.CAMINATA_PASOS ?? 15)

const red = vi.hoisted(() => ({
  creador: {} as CreadorDeRonda, variante: 'dos-pasos' as 'dos-pasos' | 'clasica', fetch: vi.fn(),
  canchas: [] as { id: string | null; nombre: string }[], setups: {} as Record<string, SetupDeCancha>,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('@/components/CourseSelector', () => ({
  default: ({ onSelect }: { onSelect: (c: { id: string | null; nombre: string }) => void }) =>
    red.canchas.map(c => <button key={c.nombre} type="button" onClick={() => onSelect(c)}>{c.nombre}</button>),
}))
vi.mock('@/lib/data/ronda-libre-nueva', async original => ({
  ...(await original<object>()),
  fetchSetupDeCancha: async (id: string) => red.setups[id],
}))
vi.mock('../../hooks/usePantallaDeNuevaRonda', () => ({
  usePantallaDeNuevaRonda: () => ({ variante: red.variante, decidida: true, esperando: false }),
}))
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
vi.mock('../../hooks/usePlayerSearch', () => ({ usePlayerSearch: () => ({ results: [], searching: false, open: false, dismiss: vi.fn(), containerRef: { current: null } }) }))
vi.mock('../../hooks/useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => (i == null ? null : Math.round(i) + 1),
    indiceParaHcp: (h: number) => (h > 50 ? { estado: 'fuera-de-rango' } : { estado: 'listo', indice: h - 0.6 }),
    datosParaMostrar: () => ({ slope: 128, courseRating: 71.2, par: 72 }), reintentarCarga: vi.fn(),
  }),
}))
vi.mock('../../hooks/useCanchaDeLosEquipos', () => ({
  useCanchaDeLosEquipos: () => ({ datosDe: () => ({ slope: 128, courseRating: 71.2, par: 72 }), fallo: false, reintentar: vi.fn() }),
}))
vi.mock('@/lib/red/cliente-con-senal', () => ({ clienteConSenal: () => ({}) }))
vi.mock('@/lib/data/skins-ronda-nueva', async original => ({
  ...(await original<object>()),
  contextoSkinsDeRondaNueva: async (_c: unknown, r: { jugadores: { nombre: string; indice: number | null }[] }) => ({
    jugadores: r.jugadores.map(j => ({ nombre: j.nombre, courseHandicap: j.indice == null ? null : Math.round(j.indice) })),
    hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, si: i + 1 })),
  }),
}))

import { isTeamFormat, KNOWN_FORMAT_KEYS } from '@/golf/formats'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { validarNuevaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import type { cuerpoParaCrearRonda } from '../../hooks/useCrearRonda'
import NuevaRondaLibrePage from '../../page'

type Cuerpo = ReturnType<typeof cuerpoParaCrearRonda>

/** Azar con semilla (mulberry32): la misma semilla, la misma caminata. */
function azarDesde(semilla: number) {
  let a = semilla >>> 0
  const siguiente = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { si: (p: number) => siguiente() < p, uno: <T,>(xs: readonly T[]): T => xs[Math.floor(siguiente() * xs.length)] }
}
type Azar = ReturnType<typeof azarDesde>

const tee = (nombre: string) => ({ nombre }) as CourseTee
const setup = (tees: string[], loops: string[] = []): SetupDeCancha => ({
  details: { par_total: 72, course_rating: 71, slope_rating: 128, has_holes: true, ficha: null as never },
  tees: tees.map(tee), loops: loops.map(recorrido => ({ recorrido, holes: 9, par: 36 })),
})
const LEONES = 'C.G. Los Leones'
const NOMBRES = ['Nico', 'Pía', 'Max', 'Tomás', 'Maximiliano Undurraga']
function creadorAlAzar(azar: Azar): CreadorDeRonda {
  const ronda = {
    course_name: LEONES, cancha: { club: LEONES, recorrido: null }, course_id: 'c1', tees: 'azul', holes: azar.uno([9, 18]), hoyo_inicio: 1,
    recorridos: [], formato_juego: azar.uno(KNOWN_FORMAT_KEYS), modo_juego: azar.uno(['neto', 'gross']),
    fecha: '2026-12-20', equiposDeClub: null, skins: null,
    jugadores: NOMBRES.slice(0, azar.uno([1, 3, 5])).map((nombre, i) => ({
      nombre, handicap: azar.uno([null, 8, 20.4]), tees: azar.uno([null, 'azul', 'rojo']), esCreador: false,
      perfilId: i % 2 ? `p${i}` : null, genero: azar.uno([null, 'M', 'F']),
    })),
  } as RondaReciente
  const nuevo = azar.si(0.3)
  return {
    userId: 'u1', nombre: 'Ana', indice: azar.uno([null, 12.4]), genero: azar.uno(['F', 'M', null]), setIndice: vi.fn(), rondasLeidas: true,
    rondasRecientes: nuevo ? [] : [ronda], ultimaCancha: nuevo ? null : { id: 'c1', nombre: LEONES }, yaCreoUnaRonda: !nuevo, cargado: true,
  } as CreadorDeRonda
}

const $ = (s: string) => document.querySelector(s)
const vista = () => $('[data-vista]')?.getAttribute('data-vista') ?? null
const hoja = () => $('[role="dialog"]')
const cta = () => $('#nueva-ronda-cta') as HTMLButtonElement | null
const marca = () => (window.history.state as { nuevaRonda?: { vista: string; hoja: string | null } } | null)?.nuevaRonda
const rotulo = (b: Element) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 50)
const donde = () => `${vista()}${hoja() ? `+${hoja()!.getAttribute('aria-label')}` : ''}`
const conjunto = () => `${marca()?.vista}|${marca()?.hoja ?? ''}`

/** Turnos de reloj que faltan para que llegue lo último que se le pidió al historial: jsdom lo mueve y avisa en dos `setTimeout`. */
let porLlegar = 0
const turno = () => act(() => new Promise<void>(r => {
  if (porLlegar === 0) return void setImmediate(r) // Sin nada en camino no hace falta el reloj, que en Windows tarda 15 ms.
  porLlegar--
  setTimeout(r, 0)
}))

/** Espera a que el historial y la pantalla digan lo mismo; si nunca lo dicen, la pantalla quedó mostrando otra cosa. */
async function quieta() {
  let seguidas = 0
  for (const fin = Date.now() + 2500; Date.now() < fin;) {
    await turno()
    seguidas = porLlegar === 0 && marca()?.vista === vista() && (marca()?.hoja != null) === (hoja() != null) ? seguidas + 1 : 0
    if (seguidas === 2) return
  }
  throw new Error(`el historial dice ${conjunto()} y se ve ${donde()}`)
}
const tocar = (b: Element) => { fireEvent.click(b) }
const botones = (en: ParentNode) => [...en.querySelectorAll('button')].filter(b => !b.disabled)
const boton = (rotulado: RegExp, en: ParentNode = document) => botones(en).find(b => rotulado.test(rotulo(b)))
const TEXTOS = ['', 'Juan', 'María José Soto', '4', '12', '12.5', '+2', 'abc', '99']

/** El cuerpo que se manda al tocar «Ir al hoyo» (el servidor responde que no, así la pantalla sigue abierta). */
async function cuerpoAlCrear(): Promise<Cuerpo> {
  red.fetch.mockClear()
  tocar(cta()!)
  for (let i = 0; i < 3; i++) await turno()
  const llamadas = red.fetch.mock.calls.filter(([u]) => String(u).includes('/create'))
  expect(llamadas, 'un toque en crear, un envío').toHaveLength(1)
  return JSON.parse(llamadas[0][1].body)
}

/** Lo que se manda, leído como lo lee el servidor: sin problemas, y nadie en un tee que no existe para su género. */
function revisarCuerpo(c: Cuerpo) {
  const equiposDeClub = c.equipos_de_club
  expect(validarNuevaRonda({
    cancha: c.course_name, formato: c.formato_juego, modo: c.modo_juego, creadorId: 'u1', equipos: c.equipos ?? [],
    jugadores: c.jugadores.map(j => ({ nombre: j.nombre, indice: j.handicap ?? null, perfilId: j.perfil_sugerido_id })),
    ...(equiposDeClub && { equiposDeClub: {
      equipos: equiposDeClub.equipos, holes: c.holes, quienAnota: equiposDeClub.quien_anota,
      anotarDrives: 'anotar_drives' in equiposDeClub, drivesMinimo: 'drives_minimo' in equiposDeClub ? equiposDeClub.drives_minimo : undefined,
    } }),
  })).toBeNull()
  expect(c.holes === 9 || c.holes === 18).toBe(true)
  for (const j of c.jugadores) expect(j.tees, `el tee de ${j.nombre}`).toBeTruthy()
  expect(teeNoExisteParaElGenero(c.jugadores[0].tees, red.creador.genero), 'un varón en Rojo').toBe(false)
  if (isTeamFormat(c.formato_juego) && !equiposDeClub) {
    const enEquipos = c.equipos!.flatMap(e => e.jugadorIndices).sort((a, b) => a - b)
    expect(enEquipos, 'cada jugador en un solo equipo').toEqual(c.jugadores.map((_, i) => i))
  }
}

const CUENTA = { toques: 0, creadas: 0, comparadas: 0, formatos: new Set<string>() }

async function caminar(azar: Azar, traza: string[]) {
  red.creador = creadorAlAzar(azar)
  red.variante = 'dos-pasos' as typeof red.variante
  const pagina = render(<NuevaRondaLibrePage />)
  const cambiarDePantalla = async (v: typeof red.variante) => {
    red.variante = v
    await act(async () => { pagina.rerender(<NuevaRondaLibrePage />) })
  }
  await quieta()

  for (let paso = 0; paso < PASOS; paso++) {
    const antes = conjunto()
    const enElPrimero = vista() === 'paso1' && !hoja()
    if (azar.si(0.1) && !enElPrimero) {
      traza.push('« atrás')
      window.history.back()
      await quieta()
      expect(conjunto(), 'un «atrás» que no hace nada').not.toBe(antes)
    } else if (azar.si(0.08)) {
      traza.push('adelante »')
      window.history.forward()
      await quieta()
    } else {
      const en: ParentNode = hoja() ?? $('[data-vista]')!
      const campos = [...en.querySelectorAll('input')]
      const tocables = botones(en).filter(b => !(vista() === 'paso2' && b.id === 'nueva-ronda-cta'))
      expect(tocables.length, `sin salida en ${donde()}`).toBeGreaterThan(0)
      if (campos.length && azar.si(0.3)) {
        const campo = azar.uno(campos)
        const texto = azar.uno(TEXTOS)
        traza.push(`${donde()}: escribe «${texto}» en ${campo.id || campo.getAttribute('aria-label')}`)
        fireEvent.change(campo, { target: { value: texto } })
      } else {
        const b = azar.uno(tocables)
        const doble = azar.si(0.06)
        traza.push(`${donde()}: ${rotulo(b)}${doble ? ' (doble)' : ''}`)
        tocar(b)
        if (doble && b.isConnected) tocar(b)
      }
      CUENTA.toques++
      await quieta()
    }

    if (vista() !== 'paso2' || hoja()) continue
    // El pie siempre dice algo: a qué hoyo va o qué falta.
    expect(cta()!.textContent?.trim(), 'pie mudo').toBeTruthy()
    const lista = !cta()!.disabled
    if (!azar.si(lista ? 0.6 : 0.3)) continue
    const mandado = lista ? await cuerpoAlCrear() : null
    if (mandado) { revisarCuerpo(mandado); CUENTA.creadas++; CUENTA.formatos.add(mandado.formato_juego) }
    // El mismo estado, dibujado por la clásica: frena lo mismo y, si crea, manda lo mismo.
    traza.push(`compara con la clásica (${cta()!.textContent})`)
    await cambiarDePantalla('clasica')
    expect(cta()!.disabled, `la clásica dice «${cta()!.textContent}»`).toBe(!lista)
    if (mandado) expect(await cuerpoAlCrear()).toEqual(mandado)
    CUENTA.comparadas++
    await cambiarDePantalla('dos-pasos')
    await quieta()
  }

  // Desde donde haya quedado siempre se llega a una ronda que se puede crear.
  for (let i = 0; !(vista() === 'paso1' && !hoja()); i++) {
    expect(i, `no se vuelve al paso 1 desde ${donde()}`).toBeLessThan(8)
    window.history.back()
    await quieta()
  }
  const ir = async (b: HTMLButtonElement | undefined, que: string) => {
    expect(b, `no está «${que}» en ${donde()}`).toBeTruthy()
    traza.push(`arregla: ${que}`)
    tocar(b!)
    await quieta()
  }
  await ir(boton(/cancha|C\.G\.|C\.C\./i), 'la cancha')
  await ir(boton(/^C\.G\. Los Leones$/), LEONES)
  await ir(boton(/^Stroke Play/), 'Stroke Play')
  await ir(boton(/^Gross/), 'Gross')
  await ir(boton(/^Elegir jugadores/), 'Elegir jugadores')
  expect(vista()).toBe('paso2')
  for (let i = 0; cta()!.disabled; i++) {
    expect(i, `no se puede destrabar: ${cta()!.textContent}`).toBeLessThan(5)
    const filas = [...document.querySelectorAll('ul[aria-label="Jugadores"] > li')]
    const otra = filas.length > 1
    await ir(botones(filas.at(-1)!)[0], `abrir a ${filas.at(-1)!.textContent}`)
    const indice = hoja()!.querySelector('#ficha-indice')
    if (!otra && indice) fireEvent.change(indice, { target: { value: '12' } })
    else await ir(otra ? boton(/^Quitar/, hoja()!) : boton(/^Azul/, hoja()!), otra ? 'Quitar' : 'Azul')
    if (hoja()) await ir(boton(/^Listo/, hoja()!), 'Listo')
  }
  revisarCuerpo(await cuerpoAlCrear())
  CUENTA.creadas++
}

beforeEach(() => {
  red.canchas = [{ id: 'c1', nombre: LEONES }, { id: 'c2', nombre: 'C.G. Rocas de Santo Domingo' }, { id: 'c3', nombre: 'C.C. Las Palmas' }, { id: null, nombre: 'Mi cancha' }]
  red.setups = {
    c1: setup(['Azul', 'Blanco', 'Rojo']), c3: setup(['Blanco']),
    c2: setup(['blanco_roja_azul', 'azul_roja_azul', 'blanco_azul_blanca', 'blanco_roja_blanca'], ['Azul', 'Blanca', 'Roja']),
  }
  red.fetch.mockReset().mockImplementation(async () => ({ ok: false, status: 500, json: async () => ({ ok: false, error: 'no' }) }))
  vi.stubGlobal('fetch', red.fetch)
  vi.stubGlobal('scrollTo', vi.fn())
  for (const mover of ['go', 'back', 'forward'] as const) {
    const real = window.history[mover].bind(window.history)
    vi.spyOn(window.history, mover).mockImplementation(pasos => { porLlegar = 3; real(pasos) })
  }
  window.history.replaceState(null, '', '/ronda-libre/nueva')
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('caminata al azar', () => {
  it(`${SECUENCIAS} secuencias de ${PASOS} acciones, semilla ${SEMILLA}`, async () => {
    for (let n = 0; n < SECUENCIAS; n++) {
      const traza: string[] = []
      try {
        await caminar(azarDesde(SEMILLA + n), traza)
      } catch (e) {
        throw new Error(`Secuencia ${n} (CAMINATA_SEMILLA=${SEMILLA + n} CAMINATA_SECUENCIAS=1)\n${traza.join('\n')}\n→ ${(e as Error).message}`, { cause: e })
      }
      cleanup()
      window.history.replaceState(null, '', '/ronda-libre/nueva')
    }
    // Que de verdad haya caminado: si la pantalla cambia y los toques ya no llegan a crear, esto lo dice.
    if (SECUENCIAS >= 100) {
      expect(CUENTA.creadas).toBeGreaterThan(SECUENCIAS)
      expect(CUENTA.comparadas).toBeGreaterThan(SECUENCIAS / 2)
      expect(CUENTA.formatos.size).toBeGreaterThanOrEqual(KNOWN_FORMAT_KEYS.length - 1)
    }
  }, 3_600_000)
})

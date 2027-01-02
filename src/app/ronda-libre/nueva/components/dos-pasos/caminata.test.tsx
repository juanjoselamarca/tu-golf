// @vitest-environment jsdom
// Caminata al azar por la pantalla de dos pasos, con la página y el formulario de verdad y el historial del navegador (solo la
// red es falsa): toca lo que haya, escribe cualquier cosa, va atrás y adelante. No prueba un caso: prueba lo que nunca puede pasar.
// Con semilla fija es siempre la misma y corta (va en cada `verify`); larga: CAMINATA_SEMILLA=7 CAMINATA_SECUENCIAS=2000 npx vitest run <este archivo>.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import type { CourseTee, RondaReciente, SetupDeCancha } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from '../../hooks/useCreadorDeRonda'

const SEMILLA = Number(process.env.CAMINATA_SEMILLA ?? 20270102)
const SECUENCIAS = Number(process.env.CAMINATA_SECUENCIAS ?? 24)
/** Las que además calculan cada HCP con el motor y los datos de cancha de la base de pruebas. */
const CON_MOTOR = Number(process.env.CAMINATA_CON_MOTOR ?? Math.ceil(SECUENCIAS / 3))
const PASOS = Number(process.env.CAMINATA_PASOS ?? 15)

const red = vi.hoisted(() => ({
  creador: {} as CreadorDeRonda, variante: 'dos-pasos' as 'dos-pasos' | 'clasica', conMotor: false, enSoloRojo: false, formatoDePartida: null as string | null, cliente: (): unknown => ({}), fetch: vi.fn(),
  canchas: [] as { id: string | null; nombre: string }[], setups: {} as Record<string, SetupDeCancha>,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
// Un piso más abajo que `@/lib/supabase`: el motor la importa en diferido y ese `import()` se salta el mock.
vi.mock('@supabase/ssr', () => ({ createBrowserClient: () => red.cliente() }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('@/components/CourseSelector', () => ({
  default: ({ onSelect, bajoElBuscador }: { onSelect: (c: { id: string | null; nombre: string }) => void; bajoElBuscador?: ReactNode }) => (
    <>
      {red.canchas.map(c => <button key={c.nombre} type="button" onClick={() => onSelect(c)}>{c.nombre}</button>)}
      {bajoElBuscador}
    </>
  ),
}))
vi.mock('@/lib/data/ronda-libre-nueva', async original => {
  const real = await original<typeof import('@/lib/data/ronda-libre-nueva')>()
  return { ...real, fetchSetupDeCancha: async (id: string) => (red.conMotor ? real.fetchSetupDeCancha(id) : red.setups[id]) }
})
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
vi.mock('../../hooks/useHandicapDeCancha', async original => {
  const { useHandicapDeCancha } = await original<typeof import('../../hooks/useHandicapDeCancha')>()
  const falso = {
    golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => (i == null ? null : Math.round(i) + 1),
    indiceParaHcp: (h: number) => (h > 50 ? { estado: 'fuera-de-rango' } : { estado: 'listo', indice: h - 0.6 }),
    datosParaMostrar: () => ({ slope: 128, courseRating: 71.2, par: 72 }), reintentarCarga: vi.fn(),
  }
  return { useHandicapDeCancha: (a: Parameters<typeof useHandicapDeCancha>[0]) => { const real = useHandicapDeCancha(a); return red.conMotor ? real : falso } }
})
vi.mock('../../hooks/useCanchaDeLosEquipos', async original => {
  const { useCanchaDeLosEquipos } = await original<typeof import('../../hooks/useCanchaDeLosEquipos')>()
  const falso = { datosDe: () => ({ slope: 128, courseRating: 71.2, par: 72 }), fallo: false, reintentar: vi.fn() }
  return {
    useCanchaDeLosEquipos: (a: Parameters<typeof useCanchaDeLosEquipos>[0]) => {
      const real = useCanchaDeLosEquipos({ ...a, activo: a.activo && red.conMotor })
      return red.conMotor ? real : falso
    },
  }
})
vi.mock('@/lib/red/cliente-con-senal', () => ({ clienteConSenal: () => ({}) }))
vi.mock('@/lib/data/skins-ronda-nueva', async original => ({
  ...(await original<object>()),
  contextoSkinsDeRondaNueva: async (_c: unknown, r: { jugadores: { nombre: string; indice: number | null }[] }) => ({
    jugadores: r.jugadores.map(j => ({ nombre: j.nombre, courseHandicap: j.indice == null ? null : Math.round(j.indice) })),
    hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, si: i + 1 })),
  }),
}))

import { cargarCourseData, resolverCourseHandicapDisplay, cargarCourseDataParaMostrar } from '@/golf/core/course-handicap'
import { isMatchPlayFormat, isSharedBallFormat, isTeamFormat, KNOWN_FORMAT_KEYS } from '@/golf/formats'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { sinHcpPorTee } from '@/golf/ronda-libre/neto-sin-tee'
import { validarNuevaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { canchaDeLosEquipos, handicapsDeEquipoDeRondaNueva } from '@/lib/data/ronda-libre-equipos'
import { clienteDeLaSemilla, semilla } from '../../__fixtures__/cliente-de-la-semilla'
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
/** La carta que solo publica el Rojo de damas: un varón no tiene tee ni, en neto, hándicap. */
const SOLO_ROJO = 'C.C. Solo Rojo (DAMAS)'
const ROCAS = 'C.G. Rocas de Santo Domingo'
/** Canchas de la base de pruebas: 18 con todos los tees, 27 por recorridos y una carta que solo publica el Rojo de damas. */
const DE_LA_BASE = [
  { id: 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26', nombre: LEONES }, { id: '23ed9c8c-76ee-497a-839c-5843dc5a88d4', nombre: ROCAS },
  { id: '348ce623-f548-4605-b050-5f8d1e02981b', nombre: 'C.G. Los Leones (DAMAS)' },
]
const NOMBRES = ['Nico', 'Pía', 'Max', 'Tomás', 'Maximiliano Undurraga']
function creadorAlAzar(azar: Azar): CreadorDeRonda {
  const cancha = red.conMotor ? azar.uno(DE_LA_BASE) : red.enSoloRojo ? red.canchas.at(-1)! : red.canchas[0]
  const holes = azar.uno([9, 18])
  const recorridos = cancha.nombre === ROCAS ? (holes === 9 ? [azar.uno(['Azul', 'Blanca', 'Roja'])] : ['Blanca', 'Azul']) : []
  const ronda = {
    course_name: cancha.nombre, cancha: { club: cancha.nombre, recorrido: null }, course_id: cancha.id, tees: 'azul', holes, hoyo_inicio: 1,
    recorridos, formato_juego: azar.uno(red.conMotor && azar.si(0.5) ? ['scramble', 'foursome'] : KNOWN_FORMAT_KEYS), modo_juego: red.conMotor ? 'neto' : azar.uno(['neto', 'gross']),
    fecha: '2026-12-20', equiposDeClub: null, skins: null,
    jugadores: NOMBRES.slice(0, azar.uno(red.conMotor ? [1, 3] : [1, 3, 5])).map((nombre, i) => ({
      nombre, handicap: azar.uno(red.conMotor ? [0, 8, 20.4, 36] : [null, 8, 20.4]), tees: azar.uno([null, 'azul', 'rojo']), esCreador: false,
      perfilId: i % 2 ? `p${i}` : null, genero: azar.uno([null, 'M', 'F']),
    })),
  } as RondaReciente
  if (red.enSoloRojo) Object.assign(ronda, {
    formato_juego: 'stroke_play', modo_juego: 'neto', jugadores: [{ nombre: 'Nico', handicap: 8, tees: null, esCreador: false, perfilId: 'p1', genero: 'M' }],
  })
  if (red.formatoDePartida) Object.assign(ronda, {
    formato_juego: red.formatoDePartida, jugadores: ronda.jugadores.concat(ronda.jugadores, ronda.jugadores).slice(0, isMatchPlayFormat(red.formatoDePartida) ? 1 : 3)
      .map((j, i) => ({ ...j, nombre: NOMBRES[i], handicap: 8 + i, tees: 'azul', perfilId: null })),
  })
  const nuevo = !red.conMotor && !red.enSoloRojo && !red.formatoDePartida && azar.si(0.3)
  return {
    userId: 'u1', nombre: 'Ana', indice: azar.uno(red.conMotor ? [-1.5, 12.4] : [null, 12.4]), genero: azar.uno(['F', 'M', null]), setIndice: vi.fn(), rondasLeidas: true,
    rondasRecientes: nuevo ? [] : [ronda], ultimaCancha: nuevo ? null : { id: cancha.id, nombre: cancha.nombre }, yaCreoUnaRonda: !nuevo, cargado: true,
    ...(red.enSoloRojo && { genero: 'F', indice: 12.4 }),
    ...(red.formatoDePartida && { indice: 12.4 }),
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
/** El botón crea; si nombra una falta también se toca, pero abre dónde arreglarla. */
const seCrea = () => !cta()!.disabled && /^Ir al hoyo/.test(cta()!.textContent ?? '')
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
  const conocidos = red.creador.rondasRecientes[0]?.jugadores ?? []
  for (const [i, j] of c.jugadores.entries()) {
    const genero = i === 0 ? red.creador.genero : conocidos.find(k => k.perfilId && k.perfilId === j.perfil_sugerido_id)?.genero
    expect(teeNoExisteParaElGenero(j.tees, genero ?? null), `${j.nombre}, varón en Rojo`).toBe(false)
    const solo = c.course_name === SOLO_ROJO || c.course_id === DE_LA_BASE[2].id
    // En la base, esa carta tiene su ficha de varones: con un varón conocido la ronda se crea con esa.
    if (c.course_id === DE_LA_BASE[2].id) expect(genero, `${j.nombre}, varón en la carta de damas`).not.toBe('M')
    if (red.conMotor && genero === 'M' && red.creador.rondasRecientes[0]?.course_id === DE_LA_BASE[2].id && c.course_id === DE_LA_BASE[0].id) CUENTA.varonesConSuFicha++
    if (solo) {
      const sinSuHcp = sinHcpPorTee([{ nombre: 'rojo' }], { genero: genero ?? null, tees: j.tees })
      if (genero === 'M') CUENTA.varonesEnSoloRojo++
      if (genero === 'F') { CUENTA.damasEnSoloRojo++; expect(j.tees, `${j.nombre}, dama`).toBe('rojo') }
      expect(sinSuHcp && c.modo_juego === 'neto' && !equiposDeClub && j.handicap != null, `${j.nombre}, varón en neto sin tee suyo`).toBe(false)
    }
  }
  if (isTeamFormat(c.formato_juego) && !equiposDeClub) {
    const enEquipos = c.equipos!.flatMap(e => e.jugadorIndices).sort((a, b) => a - b)
    expect(enEquipos, 'cada jugador en un solo equipo').toEqual(c.jugadores.map((_, i) => i))
  }
}

const textoDe = (e: Element | null | undefined) => e?.textContent?.trim() ?? ''

/** «Nombre: HCP» de cada fila del paso 2; en gross, ninguna. */
const cajas = () => [...document.querySelectorAll('[data-vista="paso2"] ul > li')].flatMap(li => {
  const partes = li.firstElementChild!.children
  // Los equipos sin jugadores («Solo equipos») son otra fila: no llevan HCP de nadie.
  return partes.length < 3 || !partes[0].firstElementChild?.firstElementChild ? [] : [`${textoDe(partes[0].firstElementChild!.firstElementChild)}: ${textoDe(partes[1].firstElementChild)}`]
}).sort()

/** Los HCP de la pantalla contra el motor: el de cada jugador (a 18, entero) y el de cada equipo, que es el que grabaría el servidor. */
async function revisarHcps(c: Cuerpo) {
  if (c.modo_juego !== 'neto' || c.equipos_de_club) return
  const entero = (hcp: number | null) => { expect(Number.isInteger(hcp), `HCP ${hcp}`).toBe(true); return formatearHandicap(hcp!) }
  if (!red.conMotor) return

  const recorridos = c.recorridos ?? null
  const par = semilla.tablas.courses.find(f => f.id === c.course_id)?.par_total as number | undefined
  const deBolaCompartida = isSharedBallFormat(c.formato_juego)
  const delEquipo = canchaDeLosEquipos(clienteDeLaSemilla(), { courseId: c.course_id, holes: c.holes, hoyoInicio: c.hoyo_inicio, recorridos })
  const esperadas = await Promise.all(c.jugadores.map(async j => {
    if (j.handicap == null) return `${j.nombre}: Índice` // En individual basta el índice de uno; su fila lo pide.
    // Con una bola por equipo, el HCP de la fila es el que entra en la cuenta que graba el servidor.
    const datos = deBolaCompartida ? await delEquipo(j.tees!, Math.max(18, c.holes)) : await cargarCourseData(c.course_id, j.tees!, c.holes, par, recorridos, c.hoyo_inicio)
    const a18 = deBolaCompartida ? datos : await cargarCourseDataParaMostrar(datos, { courseId: c.course_id, tee: j.tees!, finalParTotal: par, tieneRecorridos: !!recorridos }, new Map())
    const delMotor = resolverCourseHandicapDisplay(j.handicap, datos, a18)
    if (j.hcp_a_mano != null) expect(delMotor, `${j.nombre}, escrito a mano`).toBe(j.hcp_a_mano)
    return `${j.nombre}: ${entero(delMotor)}`
  }))
  await waitFor(() => expect(cajas()).toEqual(esperadas.sort()))
  CUENTA.hcps += esperadas.length

  if (!deBolaCompartida) return
  const delServidor = await handicapsDeEquipoDeRondaNueva(
    clienteDeLaSemilla(), { formato: c.formato_juego, courseId: c.course_id, holes: c.holes, hoyoInicio: c.hoyo_inicio, recorridos },
    c.equipos!.map(e => e.jugadorIndices.map(i => ({ indice: c.jugadores[i].handicap ?? null, tee: c.jugadores[i].tees! }))),
  )
  const deEquipo = () => botones(document).filter(b => /^HCP del equipo/.test(rotulo(b))).map(b => textoDe(b.querySelector('b')))
  await waitFor(() => expect(deEquipo()).toEqual(delServidor.map(h => entero(h.completo))))
  CUENTA.equipos += delServidor.length
}

const CUENTA = { hcps: 0, equipos: 0, toques: 0, creadas: 0, comparadas: 0, varonesEnSoloRojo: 0, damasEnSoloRojo: 0, varonesConSuFicha: 0, formatos: new Set<string>() }

async function caminar(azar: Azar, traza: string[]) {
  red.creador = creadorAlAzar(azar)
  red.variante = 'dos-pasos' as typeof red.variante
  const pagina = render(<NuevaRondaLibrePage />)
  const cambiarDePantalla = async (v: typeof red.variante) => {
    red.variante = v
    await act(async () => { pagina.rerender(<NuevaRondaLibrePage />) })
  }
  await quieta()
  const ir = async (b: HTMLButtonElement | undefined, que: string) => {
    expect(b, `no está «${que}» en ${donde()}`).toBeTruthy()
    traza.push(`va a: ${que}`)
    tocar(b!)
    await quieta()
  }
  const crearYRevisar = async () => {
    const mandado = await cuerpoAlCrear()
    revisarCuerpo(mandado)
    await revisarHcps(mandado)
    CUENTA.creadas++
    CUENTA.formatos.add(mandado.formato_juego)
    return mandado
  }
  if (red.conMotor || red.enSoloRojo || red.formatoDePartida) {
    // Con el motor se parte de la ronda repetida, ya con todos: a azar casi ninguna llega en neto, con índices y completa.
    if (vista() === 'paso2') { window.history.back(); await quieta() }
    await ir(boton(/^Cambiar la cancha/), 'la cancha')
    await ir(boton(/20 dic/), 'repetir la ronda')
    await ir(boton(/^Elegir (jugadores|equipos)/), 'Elegir jugadores')
    if (red.formatoDePartida) expect(seCrea(), cta()!.textContent ?? '').toBe(true)
    if (seCrea()) await crearYRevisar()
  }
  if (red.enSoloRojo) {
    // Una dama y un varón en la carta que solo publica el Rojo: en neto se dice qué falta, y gross lo destraba.
    expect(cta()!.textContent).toBe('Carta de damas')
    window.history.back()
    await quieta()
    await ir(boton(/^Gross/), 'Gross')
    await ir(boton(/^Elegir jugadores/), 'Elegir jugadores')
    expect((await crearYRevisar()).jugadores.map(j => j.tees)).toEqual(['rojo', 'blanco'])
  }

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
    // Entero siempre; «—» solo mientras falta el dato y «Índice» si no lo tiene.
    for (const caja of cajas()) expect(caja).toMatch(/: (\+?\d+|—|Índice)$/)
    // El pie siempre dice algo: a qué hoyo va o qué falta.
    expect(cta()!.textContent?.trim(), 'pie mudo').toBeTruthy()
    const lista = seCrea()
    if (!azar.si(lista ? (red.conMotor ? 1 : 0.6) : 0.3)) continue
    const mandado = lista ? await crearYRevisar() : null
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
  await ir(boton(/cancha|C\.G\.|C\.C\./i), 'la cancha')
  await ir(boton(/^C\.G\. Los Leones$/), LEONES)
  await ir(boton(/^Stroke Play/), 'Stroke Play')
  await ir(boton(/^Gross/), 'Gross')
  await ir(boton(/^Elegir jugadores/), 'Elegir jugadores')
  expect(vista()).toBe('paso2')
  for (let i = 0; !seCrea(); i++) {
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
  red.canchas = [{ id: 'c1', nombre: LEONES }, { id: 'c2', nombre: ROCAS }, { id: 'c3', nombre: 'C.C. Las Palmas' }, { id: null, nombre: 'Mi cancha' }, { id: 'c4', nombre: SOLO_ROJO }]
  red.setups = {
    c1: setup(['Azul', 'Blanco', 'Rojo']), c3: setup(['Blanco']), c4: setup(['Rojo']),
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
  it.each([['', SECUENCIAS], [' con el motor', CON_MOTOR]])(`secuencias de ${PASOS} acciones, semilla ${SEMILLA}%s: %i`, async (cual, secuencias) => {
    red.conMotor = cual !== ''
    red.cliente = clienteDeLaSemilla
    if (red.conMotor) red.canchas = DE_LA_BASE
    Object.assign(CUENTA, { hcps: 0, equipos: 0, toques: 0, creadas: 0, comparadas: 0, varonesEnSoloRojo: 0, damasEnSoloRojo: 0, varonesConSuFicha: 0, formatos: new Set<string>() })
    for (let n = 0; n < secuencias; n++) {
      // Según la semilla de la secuencia y no su número: la que falla se repite sola con la suya.
      const semilla = SEMILLA + n
      red.enSoloRojo = !red.conMotor && semilla % 8 === 1
      // Una de cada dos parte creando una ronda en el formato que le toca: así se pasa por todos, también en la corrida corta.
      red.formatoDePartida = !red.conMotor && semilla % 2 === 0 ? KNOWN_FORMAT_KEYS[(semilla / 2) % KNOWN_FORMAT_KEYS.length] : null
      const traza: string[] = []
      try {
        await caminar(azarDesde(semilla), traza)
      } catch (e) {
        throw new Error(`Secuencia ${n}${cual} (CAMINATA_SEMILLA=${semilla} CAMINATA_SECUENCIAS=1)\n${traza.join('\n')}\n→ ${(e as Error).message}`, { cause: e })
      }
      cleanup()
      window.history.replaceState(null, '', '/ronda-libre/nueva')
    }
    if (process.env.CAMINATA_VER) process.stdout.write(`CUENTA ${JSON.stringify({ ...CUENTA, formatos: [...CUENTA.formatos] })}\n`)
    // Que de verdad haya caminado: si la pantalla cambia y los toques ya no llegan a crear, esto lo dice.
    expect(CUENTA.creadas).toBeGreaterThan(secuencias)
    expect(CUENTA.comparadas).toBeGreaterThan(secuencias / 4)
    if (!red.conMotor && secuencias >= 2 * KNOWN_FORMAT_KEYS.length) {
      expect([...CUENTA.formatos].sort()).toEqual([...KNOWN_FORMAT_KEYS].sort())
      expect(CUENTA.varonesEnSoloRojo).toBeGreaterThan(0)
      expect(CUENTA.damasEnSoloRojo).toBeGreaterThan(0)
    }
    if (red.conMotor) {
      expect(CUENTA.hcps).toBeGreaterThan(secuencias * 3)
      expect(CUENTA.equipos).toBeGreaterThan(secuencias / 2)
      if (secuencias >= 40) expect(CUENTA.varonesConSuFicha).toBeGreaterThan(0)
    }
    // Medido: 0,5 s por secuencia y 0,9 s con el motor; el tope es el triple.
  }, Math.max(SECUENCIAS, CON_MOTOR, 25) * 2_600)
})

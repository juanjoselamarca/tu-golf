// @vitest-environment jsdom
// El cableado de «Nueva ronda»: qué aviso gana, qué arrastra cada juego y con qué abre la pantalla.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { CourseLoop, RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { CONFIG_SKINS_POR_DEFECTO } from '@/golf/formats/skins/config'
import { sinIndiceEnLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { sortear } from './timba-del-formulario'
import type { CreadorDeRonda } from './useCreadorDeRonda'
import type { EstadoDelPermiso } from './usePermisoDeJuego'
import type { IndiceParaHcp } from './useHandicapDeCancha'

// Lo que llega por red lo pone cada test; el formulario, los juegos, el validador y «Repetir» son los de verdad.
const red = vi.hoisted(() => ({
  creador: {} as CreadorDeRonda,
  permiso: 'si' as EstadoDelPermiso,
  loops: [] as CourseLoop[],
  recorridosElegidos: [] as string[],
  indiceParaHcp: { estado: 'listo', indice: 10 } as IndiceParaHcp,
  tees: [] as { nombre: string }[],
  /** Ficha de varones de la cancha elegida, y sus tees. */
  deVarones: null as { id: string; tees: { nombre: string }[] } | null,
  errorDeTees: false,
  cargandoLaCancha: false,
  conHoyos: true,
  rojoSinLeer: undefined as true | undefined,
  releyendo: false,
}))
const m = vi.hoisted(() => ({
  push: vi.fn(), replace: vi.fn(), recordarUltimaCancha: vi.fn(), marcarCanchaPrecargada: vi.fn(),
  setRecorridosElegidos: vi.fn(), reintentarCarga: vi.fn(), reintentarTees: vi.fn(), contextoSkins: vi.fn(), embudo: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push, replace: m.replace }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('@/lib/auth/skins-libre-abierto', () => ({ SKINS_LIBRE_ABIERTO: true }))
vi.mock('@/lib/auth/timba-libre-abierta', () => ({ TIMBA_LIBRE_ABIERTA: true }))
vi.mock('@/lib/data/skins-ronda-nueva', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/data/skins-ronda-nueva')>()),
  contextoSkinsDeRondaNueva: m.contextoSkins,
}))
vi.mock('./useCreadorDeRonda', () => ({ useCreadorDeRonda: () => red.creador, recordarUltimaCancha: m.recordarUltimaCancha }))
vi.mock('./usePermisoDeJuego', () => ({ useEstadoDelPermisoDeJuegosDeLaRonda: () => red.permiso }))
vi.mock('./useEmbudoDeNuevaRonda', () => ({
  useEmbudoDeNuevaRonda: (foto: unknown) => {
    m.embudo(foto)
    return { marcarCanchaPrecargada: m.marcarCanchaPrecargada, datosDelEmbudo: () => ({}) }
  },
}))
vi.mock('@/lib/data/ronda-libre-nueva', async original => ({
  ...(await original<typeof import('@/lib/data/ronda-libre-nueva')>()), fetchCartaDeVarones: async () => red.deVarones?.id ?? null,
}))
vi.mock('./useSetupDeCancha', () => ({
  PLAZO_DE_LA_CANCHA_MS: 12_000,
  useSetupDeCancha: ({ courseId }: { courseId: string | null }) => ({
    details: { par_total: 72, has_holes: red.conHoyos }, tees: courseId === red.deVarones?.id ? red.deVarones!.tees : red.tees, loops: red.loops, recorridosElegidos: red.recorridosElegidos,
    setRecorridosElegidos: m.setRecorridosElegidos, cargando: courseId !== null && red.cargandoLaCancha, error: red.errorDeTees, reintentar: m.reintentarTees,
    rojoSinLeer: red.rojoSinLeer, releyendo: red.releyendo,
  }),
}))
vi.mock('./useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    // Números distintos a propósito: golpes del match (×10) y HCP que se muestra (+1) no se pueden cruzar sin que se note.
    golpesDe: (i: number | null) => (i == null ? null : i * 10), hcpVisibleDe: (i: number | null) => (i == null ? null : i + 1), indiceParaHcp: () => red.indiceParaHcp,
    datosParaMostrar: () => null, reintentarCarga: m.reintentarCarga,
  }),
}))

import { ID_DEL_CREADOR } from './useFormularioDeRonda'
import { useNuevaRonda, type NuevaRonda } from './useNuevaRonda'

const CANCHA = { id: 'c1', nombre: 'C.G. Los Leones' }
const TRES_NUEVES = ['Norte', 'Sur', 'Este'].map(recorrido => ({ recorrido, holes: 9 })) as CourseLoop[]
const SKINS = { ...CONFIG_SKINS_POR_DEFECTO, pozoPorJugador: 7000 }

const ronda = (over: Partial<RondaReciente> = {}): RondaReciente => ({
  course_name: CANCHA.nombre, cancha: { club: CANCHA.nombre, recorrido: null }, course_id: CANCHA.id, tees: 'azul', holes: 18,
  hoyo_inicio: 1, recorridos: [], formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', jugadores: [],
  equiposDeClub: null, skins: null, ...over,
})

function montar() {
  const { result, rerender } = renderHook(() => useNuevaRonda())
  return { v: () => result.current, rerender }
}
type Montado = ReturnType<typeof montar>
/** Cada toque en su propio render, como en la pantalla. */
const toques = ({ v }: Montado, ...pasos: ((n: ReturnType<Montado['v']>) => void)[]) => {
  for (const paso of pasos) act(() => paso(v()))
}

beforeEach(() => {
  red.creador = {
    userId: 'u1', nombre: 'Ana', indice: 12.4, genero: null, setIndice: vi.fn(), rondasRecientes: [], rondasLeidas: true,
    ultimaCancha: null, yaCreoUnaRonda: null, cargado: true,
  }
  red.permiso = 'si'
  red.tees = []
  red.deVarones = null
  red.loops = []
  red.recorridosElegidos = []
  red.errorDeTees = false
  red.cargandoLaCancha = false
  red.conHoyos = true
  red.rojoSinLeer = undefined
  red.releyendo = false
  red.indiceParaHcp = { estado: 'listo', indice: 10 }
  for (const f of Object.values(m)) f.mockReset()
  // La lectura del Skins no llega nunca: lo que se prueba acá frena antes.
  m.contextoSkins.mockReturnValue(new Promise(() => {}))
})
afterEach(() => vi.unstubAllGlobals())

describe('useNuevaRonda — un varón en una cancha que solo publica el Rojo de damas', () => {
  const conNico = (over: Partial<RondaReciente> = {}) => ronda({ tees: 'rojo', jugadores: [
    { nombre: 'Nico', handicap: 10, tees: null, esCreador: false, perfilId: 'p1', genero: 'M' },
  ], ...over })
  /** La ficha de varones se busca al saber qué carta es: los toques, y lo que llega con ellos. */
  const conLaCarta = async (...args: Parameters<typeof toques>) => { toques(...args); await act(async () => {}) }
  const asentada = async () => { const p = montar(); await act(async () => {}); return p }
  const hcps = (p: Montado) => p.v().jugadores.map(j => p.v().hcpMostrado(j))
  const SIN_TEE = { titulo: 'Carta de damas', detalle: 'Nico no tiene tee en esta carta. Vuelve a elegir la cancha o juega Gross.' }
  beforeEach(() => { red.tees = [{ nombre: 'rojo' }]; red.creador = { ...red.creador, genero: 'F' } })

  it('en neto frena antes de crear y no le muestra un HCP que no es suyo; la dama sigue con el suyo', async () => {
    const p = montar()
    await conLaCarta(p, n => n.repetir.repetir(conNico()))
    expect(p.v().jugadores.map(j => j.tees)).toEqual(['rojo', 'blanco'])
    expect(p.v().cta.problema).toEqual(SIN_TEE)
    expect(hcps(p)).toEqual([13.4, null])
  })
  it('gross lo destraba, y cambiar a una cancha con su tee también', async () => {
    const p = montar()
    await conLaCarta(p, n => n.repetir.repetir(conNico()), n => n.club.elegirModo('gross'))
    expect(p.v().cta).toMatchObject({ habilitado: true, problema: null })
    await conLaCarta(p, n => n.club.elegirModo('neto'))
    expect(p.v().cta.problema).toEqual(SIN_TEE)
    red.tees = [{ nombre: 'blanco' }, { nombre: 'rojo' }]
    p.rerender()
    expect(p.v().cta.problema).toBeNull()
    expect(hcps(p)).toEqual([13.4, 11])
  })
  it('con HCP a mano también frena, y le gana a «no cargó la cancha»: el HCP escrito tampoco tiene tee', async () => {
    red.indiceParaHcp = { estado: 'sin-dato' }
    const p = montar()
    await conLaCarta(p, n => n.repetir.repetir(conNico()), n => n.form.ponerHcpManual(n.jugadores[1].id, 14))
    expect(p.v().cta.problema).toEqual(SIN_TEE)
  })
  it('el creador varón: se le habla de tú; sin índice juega gross y su aviso es otro', async () => {
    red.creador = { ...red.creador, genero: 'M' }
    const p = montar()
    await conLaCarta(p, n => n.repetir.repetir(ronda({ tees: 'blanco' })))
    expect(p.v().cta.problema?.detalle).toBe('Vuelve a elegir la cancha o juega Gross.')
    expect(hcps(p)).toEqual([null])
  })
  it('el creador varón solo y sin índice ve ese freno de inmediato, no «Índice requerido»', async () => {
    red.creador = { ...red.creador, genero: 'M', indice: null }
    const p = montar()
    await conLaCarta(p, n => n.repetir.repetir(ronda({ tees: 'blanco' })))
    expect(p.v().cta.problema?.titulo).toBe('Carta de damas')
    expect(p.v().jugadores.map(j => p.v().sinHcp(j))).toEqual([true])
  })
  it('sin índice y en un juego que lo exige, el freno sale antes que «Falta el índice»: escribirlo no lo destraba', async () => {
    const p = montar()
    await conLaCarta(p, n => n.repetir.repetir(conNico({ jugadores: [{ nombre: 'Nico', handicap: null, tees: null, esCreador: false, perfilId: 'p1', genero: 'M' }] })))
    expect(p.v().cta.problema).toBeNull()
    await conLaCarta(p, n => n.elegirFormato('match_play'))
    expect(p.v().cta.problema).toEqual(SIN_TEE)
    await conLaCarta(p, n => n.elegirSkins())
    expect(p.v().cta.problema).toEqual(SIN_TEE)
    await conLaCarta(p, n => n.elegirFormato('stroke_play'))
    expect(p.v().cta.problema).toBeNull()
  })

  describe('con la ficha de varones de la misma cancha', () => {
    beforeEach(() => { red.deVarones = { id: 'c1-v', tees: [{ nombre: 'azul' }, { nombre: 'blanco' }, { nombre: 'rojo' }] } })
    const carta = (p: Montado) => [p.v().form.courseId, p.v().jugadores.map(j => j.tees)]

    it('repetir con un varón usa esa ficha: sin freno, él con su tee y la dama con su Rojo', async () => {
      const p = montar()
      await conLaCarta(p, n => n.repetir.repetir(conNico({ course_name: 'C.G. Los Leones (DAMAS)' })), n => n.form.actualizarRival(0, 'tees', 'azul'))
      expect(carta(p)).toEqual(['c1-v', ['rojo', 'azul']])
      expect(p.v().form.cancha).toBe('C.G. Los Leones')
      expect(p.v().cta).toMatchObject({ habilitado: true, problema: null })
      expect(hcps(p)).toEqual([13.4, 11])
    })
    it('el tee que el varón traía se respeta: la carta de damas no alcanza a cambiárselo', async () => {
      const p = montar()
      await conLaCarta(p, n => n.repetir.repetir(conNico({ jugadores: [{ nombre: 'Nico', handicap: 10, tees: 'azul', esCreador: false, perfilId: 'p1', genero: 'M' }] })))
      expect(carta(p)).toEqual(['c1-v', ['rojo', 'azul']])
    })
    it('el creador varón, al precargar la última ronda o la última cancha', async () => {
      red.creador = { ...red.creador, genero: 'M', rondasRecientes: [ronda({ tees: 'blanco' })] }
      expect(carta(await asentada())).toEqual(['c1-v', ['blanco']])
      red.creador = { ...red.creador, rondasRecientes: [], ultimaCancha: CANCHA }
      expect(carta(await asentada())).toEqual(['c1-v', ['blanco']])
    })
    it('solo damas o sin género conocido: la carta elegida; con el varón que se suma después cambia, y al quitarlo vuelve', async () => {
      const p = montar()
      await conLaCarta(p, n => n.repetir.repetir(ronda({ tees: 'rojo' })), n => n.form.agregarRival({ nombre: 'Pía', handicap: 9, genero: 'F', profileId: 'p2' }), n => n.form.agregarRival({ nombre: 'Max', handicap: 9 }))
      expect(carta(p)).toEqual(['c1', ['rojo', 'rojo', 'rojo']])
      await conLaCarta(p, n => n.form.agregarRival({ nombre: 'Nico', handicap: 10, genero: 'M', profileId: 'p1' }))
      expect(p.v().form.courseId).toBe('c1-v')
      expect(p.v().jugadores.slice(0, 3).map(j => j.tees)).toEqual(['rojo', 'rojo', 'rojo'])
      expect(p.v().cta.problema?.titulo).toBe('Falta un tee')
      await conLaCarta(p, n => n.form.quitarRival(2))
      expect(carta(p)).toEqual(['c1', ['rojo', 'rojo', 'rojo']])
    })
  })
})

describe('useNuevaRonda — qué aviso gana', () => {
  it('con todo mal, los avisos salen de a uno y en este orden', () => {
    red.permiso = 'cargando'
    red.loops = TRES_NUEVES
    red.recorridosElegidos = ['Norte']
    red.indiceParaHcp = { estado: 'cargando' }
    red.creador = { ...red.creador, indice: null }
    const p = montar()
    expect(p.v().cta).toEqual({ texto: 'Elige la cancha', habilitado: false, problema: null })

    // Un Skins repetido que espera el permiso, con un jugador sin índice y el creador con HCP a mano.
    toques(p,
      n => n.repetir.repetir(ronda({ formato_juego: 'skins', skins: SKINS, jugadores: [
        { nombre: 'Nico', handicap: null, tees: null, esCreador: false, perfilId: null },
      ] })),
      n => n.form.ponerHcpManual(ID_DEL_CREADOR, 14),
      n => n.cambiarTeeDelCreador(''),
    )
    expect(p.v().cta.texto).toBe('Confirmando el Skins')

    red.permiso = 'si'
    p.rerender()
    expect(p.v().juego).toBe('skins')
    expect(p.v().cta.texto).toBe('Falta un nueve')

    red.recorridosElegidos = ['Norte', 'Sur']
    p.rerender()
    expect(p.v().cta.texto).toBe('Falta un tee')

    toques(p, n => n.cambiarTeeDelCreador('azul'))
    expect(p.v().cta.texto).toBe('Cargando la cancha…')

    red.indiceParaHcp = { estado: 'listo', indice: 10 }
    p.rerender()
    expect(p.v().cta.texto).toBe('Calculando golpes')

    // Sin el juego queda el validador de la ronda, y con el índice, nada.
    toques(p, n => n.elegirFormato('match_play'))
    expect(p.v().cta.texto).toBe('Índice requerido')
    toques(p, n => n.form.actualizarRival(0, 'handicap', 8))
    expect(p.v().cta).toEqual({ texto: 'Ir al hoyo 1', habilitado: true, problema: null })
  })

  it.each(['neto', 'gross'] as const)('sin los tees de la cancha no se crea (%s), aunque no falte nada más: dice «Reintentar»', modo => {
    red.errorDeTees = true
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda()), n => n.club.elegirModo(modo))
    expect(p.v().cta).toMatchObject({ texto: 'No cargaron los tees', habilitado: false })
    act(() => p.v().reintentar?.())
    expect(m.reintentarTees).toHaveBeenCalledTimes(1)
    // Mientras vuelve a leer sigue frenado: un segundo toque no puede crearla sin tees.
    red.errorDeTees = false
    red.cargandoLaCancha = true
    p.rerender()
    expect(p.v().cta).toMatchObject({ texto: 'Cargando la cancha…', habilitado: false })
    expect(p.v().cta.problema?.esError).toBeUndefined()
    expect(p.v().reintentar).toBeUndefined()
    red.cargandoLaCancha = false
    p.rerender()
    expect(p.v().cta).toMatchObject({ texto: 'Ir al hoyo 1', habilitado: true })
    expect(p.v().reintentar).toBeUndefined()
  })

  it('el rojo de damas sin leer frena solo si alguien juega desde el Rojo, con «Reintentar»', () => {
    red.rojoSinLeer = true
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda()))
    expect(p.v().cta).toMatchObject({ texto: 'Ir al hoyo 1', habilitado: true })
    toques(p, n => n.cambiarTeeDelCreador('rojo'))
    expect(p.v().cta).toMatchObject({ texto: 'No cargó el tee Rojo', habilitado: false })
    act(() => p.v().reintentar?.())
    expect(m.reintentarTees).toHaveBeenCalledTimes(1)
    red.releyendo = true
    p.rerender()
    expect(p.v().cta).toMatchObject({ texto: 'Cargando la cancha…', habilitado: false })
    expect(p.v().reintentar).toBeUndefined()
    toques(p, n => n.cambiarTeeDelCreador('azul'))
    expect(p.v().cta.habilitado).toBe(true)
  })

  it('en «Solo equipos» con el HCP del club, el rojo sin leer no frena: su rating no se usa', () => {
    red.rojoSinLeer = true
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda()), n => n.elegirFormato('scramble'), n => n.cambiarTeeDelCreador('rojo'))
    expect(p.v().cta.texto).toBe('No cargó el tee Rojo')
    toques(p, n => n.club.elegirSoloEquipos(true))
    expect(p.v().cta.texto).not.toBe('No cargó el tee Rojo')
    expect(p.v().reintentar).toBeUndefined()
  })

  it('sin tees y sin índice, primero los tees: el índice se arregla escribiendo, los tees no', () => {
    red.errorDeTees = true
    red.creador = { ...red.creador, indice: null }
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda()))
    expect(p.v().cta.texto).toBe('No cargaron los tees')
  })

  it.each([['carga', 'cargandoLaCancha'], ['no cargó', 'errorDeTees']] as const)('mientras la cancha %s, crear no hace nada aunque el toque llegue igual', async (_, estado) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    red[estado] = true
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda({ modo_juego: 'gross' })))
    await act(async () => p.v().crear())
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    ['cancha escrita a mano (no hay nada que leer)', { id: null, nombre: 'Mi cancha' }, () => { red.cargandoLaCancha = true }],
    ['cancha sin tees publicados', CANCHA, () => {}],
    ['«Datos parciales»', CANCHA, () => { red.conHoyos = false }],
  ])('sigue pudiéndose crear: %s', (_, cancha, preparar) => {
    preparar()
    const p = montar()
    toques(p, n => n.elegirCancha(cancha))
    expect(p.v().cta).toEqual({ texto: 'Ir al hoyo 1', habilitado: true, problema: null })
  })

  it('el HCP a mano le gana a la Timba, y la Timba al validador', () => {
    red.indiceParaHcp = { estado: 'cargando' }
    red.creador = { ...red.creador, indice: null }
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.club.elegirModo('neto'), n => n.elegirTimba(), n => n.form.ponerHcpManual(ID_DEL_CREADOR, 14))
    expect(p.v().cta.texto).toBe('Cargando la cancha…')
    toques(p, n => n.form.ponerHcpManual(ID_DEL_CREADOR, null))
    // El creador solo y sin índice: el validador también frena, pero habla la Timba.
    expect(p.v().cta.texto).toBe('Revisa el juego')
    expect(p.v().reintentar).toBeUndefined()
  })

  it('sin nueves elegidos dice que faltan los dos', () => {
    red.loops = TRES_NUEVES
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA))
    expect(p.v().cta.texto).toBe('Faltan los nueves')
  })

  it('«Reintentar» sale solo cuando el aviso que se ve es el del dato que no llegó', () => {
    red.indiceParaHcp = { estado: 'sin-dato' }
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.club.elegirModo('neto'), n => n.form.ponerHcpManual(ID_DEL_CREADOR, 14))
    expect(p.v().cta.texto).toBe('No pudimos cargar la cancha')
    p.v().reintentar?.()
    expect(m.reintentarCarga).toHaveBeenCalledTimes(1)

    toques(p, n => n.cambiarTeeDelCreador(''))
    expect(p.v().cta.texto).toBe('Falta un tee')
    expect(p.v().reintentar).toBeUndefined()
  })

  it('«Solo equipos»: las filas sin nombre no frenan una ronda que no las lleva', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirFormato('scramble'))
    expect(p.v().cta.texto).toBe('Falta un nombre')
    toques(p, n => n.club.elegirSoloEquipos(true))
    expect(p.v().cta.texto).not.toBe('Falta un nombre')
  })
})

describe('useNuevaRonda — el botón del paso 1', () => {
  const ELEGIR: [string, (n: NuevaRonda) => void, string][] = [
    ['Stroke Play', n => n.elegirFormato('stroke_play'), 'Elegir jugadores'],
    ['Match Play', n => n.elegirFormato('match_play'), 'Elegir jugadores'],
    ['Stableford', n => n.elegirFormato('stableford'), 'Elegir jugadores'],
    ['Scramble', n => n.elegirFormato('scramble'), 'Elegir equipos'],
    ['Best Ball', n => n.elegirFormato('best_ball'), 'Elegir equipos'],
    ['Foursome', n => n.elegirFormato('foursome'), 'Elegir equipos'],
    ['Timba', n => n.elegirTimba(), 'Elegir jugadores'],
    ['Skins', n => n.elegirSkins(), 'Elegir jugadores'],
  ]
  it.each(ELEGIR)('%s: con la cancha puesta deja avanzar, aunque falten jugadores, tees e índices', (_, elegir, texto) => {
    red.creador = { ...red.creador, indice: null }
    const p = montar()
    expect(p.v().ctaDelPaso1).toEqual({ texto: 'Elige la cancha', habilitado: false, problema: null })
    toques(p, n => n.elegirCancha(CANCHA), elegir, n => n.cambiarTeeDelCreador(''))
    expect(p.v().cta.habilitado).toBe(false)
    expect(p.v().ctaDelPaso1).toEqual({ texto, habilitado: true, problema: null })
  })

  it('un nueve sin elegir frena en los dos pasos; un Skins que espera el permiso, solo al crear', () => {
    red.loops = TRES_NUEVES
    red.recorridosElegidos = ['Norte']
    red.permiso = 'cargando'
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda({ formato_juego: 'skins', skins: SKINS })))
    expect(p.v().ctaDelPaso1.texto).toBe('Falta un nueve')
    red.recorridosElegidos = ['Norte', 'Sur']
    p.rerender()
    expect(p.v().cta.texto).toBe('Confirmando el Skins')
    expect(p.v().ctaDelPaso1.habilitado).toBe(true)
  })

  it.each([
    ['Timba', (n: NuevaRonda) => n.elegirTimba(), 'Revisa el juego', /Timba libre necesita una cancha del catálogo/],
    ['Skins', (n: NuevaRonda) => n.elegirSkins(), 'Revisa el skins', /Skins necesita una cancha del catálogo/],
  ])('%s en una cancha escrita a mano frena acá: la cancha se cambia en este paso', (_, elegir, titulo, detalle) => {
    const p = montar()
    toques(p, n => n.elegirCancha({ id: null, nombre: 'Mi cancha' }), elegir)
    expect(p.v().ctaDelPaso1.texto).toBe(titulo)
    expect(p.v().ctaDelPaso1.problema?.detalle).toMatch(detalle)
    toques(p, n => n.elegirFormato('stroke_play'))
    expect(p.v().ctaDelPaso1.habilitado).toBe(true)
  })

  it('Skins en una cancha de 27 con nueves que no suman 18 ni 9 lo dice acá', () => {
    red.loops = ['A', 'B'].map(recorrido => ({ recorrido, holes: 6 })) as CourseLoop[]
    red.recorridosElegidos = ['A', 'B']
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirSkins())
    expect(p.v().ctaDelPaso1.problema?.detalle).toBe('Skins se juega en 18 o 9 hoyos.')
  })
})

describe('useNuevaRonda — elegir el juego', () => {
  const conNico = () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.form.agregarRival({ nombre: 'Nico', handicap: 8 }), n => n.form.elegirQuienAnota(false))
    expect(p.v().form.anotaPorTodos).toBe(false)
    return p
  }

  it('Skins sobre Match Play Gross con Timba previa: individual, Neto, anota por todos y Timba suelta', () => {
    const p = conNico()
    toques(p, n => n.elegirTimba(), n => n.elegirFormato('match_play'), n => n.elegirTimba(), n => n.form.elegirQuienAnota(false))
    expect([p.v().juego, p.v().form.modo]).toEqual(['timba', 'gross'])
    toques(p, n => n.elegirSkins())
    expect(p.v().juego).toBe('skins')
    expect(p.v().timba.timba).toBeNull()
    expect(p.v().form.formato).toBe('stroke_play')
    expect(p.v().form.modo).toBe('neto')
    expect(p.v().form.anotaPorTodos).toBe(true)
  })

  it('tocar Skins cuando ya está elegido no deshace nada', () => {
    const p = conNico()
    toques(p, n => n.elegirSkins(), n => n.club.elegirModo('gross'), n => n.form.elegirQuienAnota(false))
    const antes = p.v().skins.skins
    toques(p, n => n.elegirSkins())
    expect(p.v().form.modo).toBe('gross')
    expect(p.v().form.anotaPorTodos).toBe(false)
    expect(p.v().skins.skins).toBe(antes)
  })

  it('Timba sobre Skins: lo suelta, anota por todos y deja el modo como estaba', () => {
    const p = conNico()
    toques(p, n => n.elegirSkins(), n => n.club.elegirModo('gross'), n => n.form.elegirQuienAnota(false), n => n.elegirTimba())
    expect(p.v().juego).toBe('timba')
    expect(p.v().skins.skins).toBeNull()
    expect(p.v().form.formato).toBe('stroke_play')
    expect(p.v().form.modo).toBe('gross')
    expect(p.v().form.anotaPorTodos).toBe(true)
  })

  it('Timba sobre Match Play vuelve a la ronda individual', () => {
    const p = conNico()
    toques(p, n => n.elegirFormato('match_play'), n => n.elegirTimba())
    expect([p.v().juego, p.v().form.formato]).toEqual(['timba', 'stroke_play'])
  })

  it('un formato suelta la Timba y el Skins, y deja el modo y quién anota', () => {
    const p = conNico()
    toques(p, n => n.elegirSkins(), n => n.elegirFormato('stroke_play'))
    expect(p.v().juego).toBeNull()
    expect(p.v().skins.skins).toBeNull()
    expect(p.v().form.modo).toBe('neto')
    expect(p.v().form.anotaPorTodos).toBe(true)

    toques(p, n => n.elegirTimba(), n => n.elegirFormato('match_play'))
    expect(p.v().juego).toBeNull()
    expect(p.v().timba.timba).toBeNull()
    expect(p.v().form.formato).toBe('match_play')
  })

  it.each([
    ['un formato', (n: NuevaRonda) => n.elegirFormato('stroke_play'), null],
    ['la Timba', (n: NuevaRonda) => n.elegirTimba(), 'timba'],
  ])('elegir %s olvida el Skins repetido que esperaba el permiso', (_, elegir, juego) => {
    red.permiso = 'cargando'
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda({ formato_juego: 'skins', skins: SKINS })))
    expect(p.v().repetir.esperandoPermiso).toBe(true)
    toques(p, elegir)
    expect(p.v().repetir.esperandoPermiso).toBe(false)
    red.permiso = 'si'
    p.rerender()
    expect(p.v().juego).toBe(juego)
  })

  it('repetir un Skins lo arma como al elegirlo, con sus reglas y al 100 % del hándicap', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirTimba(),
      n => n.repetir.repetir(ronda({ formato_juego: 'skins', modo_juego: 'gross', skins: { ...SKINS, hcpPct: 85 } })))
    expect(p.v().skins.skins).toMatchObject({ pozoPorJugador: 7000, hcpPct: 100 })
    expect(p.v().timba.timba).toBeNull()
    expect(p.v().form.modo).toBe('neto')
  })
})

describe('useNuevaRonda — precarga', () => {
  it('espera a que llegue todo lo del creador y pone la última ronda una sola vez', () => {
    red.creador = { ...red.creador, cargado: false }
    const p = montar()
    red.creador = { ...red.creador, ultimaCancha: CANCHA }
    p.rerender()
    expect(p.v().form.cancha).toBe('')

    red.creador = { ...red.creador, rondasRecientes: [ronda()], cargado: true }
    p.rerender()
    expect(p.v().form).toMatchObject({ cancha: CANCHA.nombre, tees: 'azul', modo: 'neto' })
    expect(m.marcarCanchaPrecargada).toHaveBeenCalledTimes(1)

    // Lo que el usuario cambia después no se pisa, aunque el creador vuelva a cargar.
    toques(p, n => n.elegirCancha({ id: 'c2', nombre: 'Otra' }), n => n.elegirCancha({ id: null, nombre: '' }))
    red.creador = { ...red.creador, cargado: false }
    p.rerender()
    red.creador = { ...red.creador, cargado: true }
    p.rerender()
    expect(p.v().form.cancha).toBe('')
    expect(m.marcarCanchaPrecargada).toHaveBeenCalledTimes(1)
  })

  it('no toca nada si el usuario ya eligió cancha', () => {
    red.creador = { ...red.creador, cargado: false }
    const p = montar()
    toques(p, n => n.elegirCancha({ id: 'c2', nombre: 'Otra' }))
    red.creador = { ...red.creador, rondasRecientes: [ronda()], ultimaCancha: CANCHA, cargado: true }
    p.rerender()
    expect(p.v().form).toMatchObject({ cancha: 'Otra', courseId: 'c2', tees: 'blanco' })
    expect(m.marcarCanchaPrecargada).not.toHaveBeenCalled()
  })

  it('si la cancha recordada es otra que la de la última ronda, abre solo con la cancha', () => {
    red.creador = { ...red.creador, rondasRecientes: [ronda()], ultimaCancha: { id: 'c2', nombre: 'Otra' } }
    expect(montar().v().form).toMatchObject({ cancha: 'Otra', tees: 'blanco', modo: 'gross' })
    expect(m.marcarCanchaPrecargada).toHaveBeenCalledTimes(1)
  })
})

describe('useNuevaRonda — otros arrastres', () => {
  it('cambiar el tee del creador deja a los demás con el que heredaban', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.form.agregarRival({ nombre: 'Nico' }), n => n.cambiarTeeDelCreador('azul'))
    expect([p.v().form.tees, p.v().form.rivales[0].tees]).toEqual(['azul', 'blanco'])
  })

  it('de 9 a 18 en una cancha de recorridos suma el siguiente nueve', () => {
    red.loops = TRES_NUEVES
    red.recorridosElegidos = ['Sur']
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirHoyos(9))
    expect(m.setRecorridosElegidos).not.toHaveBeenCalled()
    toques(p, n => n.elegirHoyos(18))
    expect(m.setRecorridosElegidos).toHaveBeenCalledWith(['Sur', 'Norte'])
  })

  it.each([
    ['agregar un equipo', (n: NuevaRonda) => n.agregarEquipo()],
    ['quitar un equipo', (n: NuevaRonda) => n.quitarEquipo(1)],
    ['mover a un jugador de equipo', (n: NuevaRonda) => n.moverAlEquipo(ID_DEL_CREADOR)],
  ])('%s olvida el Skins repetido que esperaba el permiso', (_, tocar) => {
    red.permiso = 'cargando'
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda({ formato_juego: 'skins', skins: SKINS })))
    expect(p.v().repetir.esperandoPermiso).toBe(true)
    toques(p, tocar)
    expect(p.v().repetir.esperandoPermiso).toBe(false)
  })

  it('agregar, mover y quitar un equipo cambian los equipos del formulario', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirFormato('scramble'), n => n.agregarEquipo())
    expect(p.v().form.equipos).toHaveLength(2)
    toques(p, n => n.moverAlEquipo(ID_DEL_CREADOR))
    expect(p.v().form.equipos[1].miembros).toContain(ID_DEL_CREADOR)
    toques(p, n => n.quitarEquipo(1))
    expect(p.v().form.equipos).toHaveLength(1)
    expect(p.v().form.equipos[0].miembros).toContain(ID_DEL_CREADOR)
  })

  it.each([
    ['sin leer las rondas no se sabe', false, [], null],
    ['leídas y vacías, no tiene', true, [], false],
    ['leídas y con rondas, tiene', true, [ronda()], true],
  ])('el embudo recibe si tiene rondas recientes: %s', (_, rondasLeidas, rondasRecientes, esperado) => {
    red.creador = { ...red.creador, rondasLeidas, rondasRecientes }
    montar()
    expect(m.embudo.mock.lastCall?.[0]).toMatchObject({ userId: 'u1', lista: true, tieneRecientes: esperado })
  })
})

describe('useNuevaRonda — la precarga no pisa lo elegido', () => {
  it.each([
    ['del catálogo', { id: 'c9', nombre: 'Otra cancha' }],
    ['escrita a mano, sin id', { id: null, nombre: 'Cancha del tío' }],
  ])('una cancha %s elegida antes de que llegue la última ronda se queda', (_, elegida) => {
    red.creador = { ...red.creador, cargado: false, rondasLeidas: false }
    const p = montar()
    toques(p, n => n.elegirCancha(elegida))
    red.creador = { ...red.creador, cargado: true, rondasLeidas: true, rondasRecientes: [ronda({ formato_juego: 'stableford' })] }
    p.rerender()
    expect(p.v().form.cancha).toBe(elegida.nombre)
    expect(p.v().form.formato).toBe('stroke_play')
    expect(m.marcarCanchaPrecargada).not.toHaveBeenCalled()
  })
})

describe('useNuevaRonda — la ventaja del Match Play Neto', () => {
  it('lleva los golpes del motor y el HCP que se muestra, sin cruzarlos, y el HCP a mano manda en el que se muestra', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirFormato('match_play'), n => n.club.elegirModo('neto'),
      n => n.form.agregarRival({ nombre: 'Nico', handicap: 8 }))
    expect(p.v().diferenciaDelMatch).toEqual({
      jugadorA: { nombre: 'Ana', golpes: 124, hcp: 13.4 }, jugadorB: { nombre: 'Nico', golpes: 80, hcp: 9 },
    })
    // HCP 14 a mano: con el índice que lo da (10) se reparten los golpes; en pantalla sigue el 14 escrito.
    toques(p, n => n.form.ponerHcpManual(n.form.rivales[0].id, 14))
    expect(p.v().diferenciaDelMatch?.jugadorB).toEqual({ nombre: 'Nico', golpes: 100, hcp: 14 })
    expect(p.v().jugadores[1]).toMatchObject({ nombre: 'Nico', indice: 10, hcpManual: 14, indicePropio: 8 })
  })

  it('no existe en Gross ni con un jugador solo', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirFormato('match_play'), n => n.club.elegirModo('neto'))
    expect(p.v().diferenciaDelMatch).toBeNull()
    toques(p, n => n.form.agregarRival({ nombre: 'Nico', handicap: 8 }), n => n.club.elegirModo('gross'))
    expect(p.v().diferenciaDelMatch).toBeNull()
  })
})

describe('useNuevaRonda — «Has jugado con»', () => {
  const con = (nombre: string, extra = {}) => ({ nombre, handicap: 8, tees: null, esCreador: false, perfilId: null, ...extra })

  it('expone a los frecuentes en su orden, y a los recordados en el suyo', () => {
    red.creador = { ...red.creador, rondasRecientes: [ronda({ jugadores: [con('Nueva')] }), ronda({ jugadores: [con('Pedro')] }), ronda({ jugadores: [con('Pedro')] })] }
    const p = montar()
    expect(p.v().frecuentes.map(x => x.nombre)).toEqual(['Pedro', 'Nueva'])
    expect(p.v().recordados.map(x => x.nombre)).toEqual(['Nueva', 'Pedro'])
  })

  it('una dama en Rojo que suma a un varón recordado: a él le falta el tee, no hereda el Rojo', () => {
    const DIEGO = con('Diego', { perfilId: 'p1', genero: 'M', tees: 'rojo' })
    red.creador = { ...red.creador, genero: 'F', rondasRecientes: [ronda({ jugadores: [DIEGO] })] }
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.cambiarTeeDelCreador('rojo'),
      n => n.form.agregarRivales(n.frecuentes.map(f => ({ nombre: f.nombre, handicap: f.indice, tees: f.tee, profileId: f.perfilId, genero: f.genero }))))
    expect(p.v().jugadores).toHaveLength(2)
    expect(p.v().cta.problema).toMatchObject({ titulo: 'Falta un tee', detalle: 'Elige el tee de Diego.' })
  })

  it('con HCP a mano y el tee por elegir, el botón pide el tee: no se queda en «Cargando la cancha»', () => {
    // Los datos de un jugador sin tee no llegan nunca: esperar por ellos sería para siempre.
    red.indiceParaHcp = { estado: 'cargando' }
    const DIEGO = con('Diego', { perfilId: 'p1', genero: 'M', tees: 'rojo' })
    red.creador = { ...red.creador, genero: 'F', rondasRecientes: [ronda({ jugadores: [DIEGO] })] }
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirFormato('scramble'), n => n.cambiarTeeDelCreador('rojo'),
      n => n.form.agregarRivales(n.frecuentes.map(f => ({ nombre: f.nombre, handicap: f.indice, tees: f.tee, profileId: f.perfilId, genero: f.genero }))),
      n => n.form.ponerHcpManual(n.form.rivales[0].id, 11))
    expect(p.v().jugadores[1]).toMatchObject({ tees: null, hcpManual: 11 })
    expect(p.v().cta.texto).toBe('Falta un tee')
    expect(p.v().reintentar).toBeUndefined()
    toques(p, n => n.form.actualizarRival(0, 'tees', 'blanco'))
    expect(p.v().cta.texto).toBe('Cargando la cancha…')
  })
})

describe('useNuevaRonda — ¿ya creó una ronda?', () => {
  it.each([null, true, false])('pasa tal cual lo que se leyó (%s)', yaCreoUnaRonda => {
    red.creador = { ...red.creador, yaCreoUnaRonda }
    expect(montar().v().yaCreoUnaRonda).toBe(yaCreoUnaRonda)
  })
})

describe('useNuevaRonda — quién va sin índice', () => {
  it('se pregunta con el formato que viaja: en Skins falta su índice; con el individual de base diría que juega en gross', async () => {
    m.contextoSkins.mockResolvedValue({
      jugadores: [{ nombre: '', courseHandicap: 12 }, { nombre: '', courseHandicap: null }],
      hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, si: i + 1 })),
    })
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.form.agregarRival({ nombre: 'Nico' }), n => n.elegirSkins())
    const { formatoQueViaja, form, jugadores } = p.v()
    expect(sinIndiceEnLaRonda({ formato: formatoQueViaja, modo: form.modo, jugadores })).toMatchObject({ jugadores: [{ nombre: 'Nico' }], consecuencia: 'faltan-todos' })
    expect(sinIndiceEnLaRonda({ formato: form.formato, modo: form.modo, jugadores })?.consecuencia).toBe('juegan-gross')
    // La ronda no sale: el Skins lo dice primero, con su propio texto (el motor lo necesita antes que el validador).
    await waitFor(() => expect(p.v().cta).toMatchObject({ habilitado: false, problema: { detalle: expect.stringMatching(/^Nico no tiene hándicap/) } }))
  })
})

describe('useNuevaRonda — lo que puede tocar la vista', () => {
  it('las acciones que arrastran otra cosa no están en el tipo: solo sus manejadores', () => {
    // Lo comprueba tsc: si una vuelve al tipo, su `@ts-expect-error` sobra y no compila.
    const saltarse = (n: NuevaRonda) => [
      // @ts-expect-error acoplada
      n.form.elegirFormato,
      // @ts-expect-error acoplada
      n.form.setModo,
      // @ts-expect-error acoplada
      n.form.elegirCancha,
      // @ts-expect-error acoplada
      n.form.limpiarCancha,
      // @ts-expect-error acoplada
      n.form.elegirHoyos,
      // @ts-expect-error acoplada
      n.form.setTees,
      // @ts-expect-error acoplada
      n.form.agregarEquipoRival,
      // @ts-expect-error acoplada
      n.form.quitarEquipo,
      // @ts-expect-error acoplada
      n.form.moverAlEquipo,
      // @ts-expect-error acoplada
      n.form.repetirRonda,
      // @ts-expect-error acoplada
      n.form.precargarUltimaRonda,
      // @ts-expect-error acoplada
      n.club.restaurar,
      // @ts-expect-error acoplada
      n.timba.elegir,
      // @ts-expect-error acoplada
      n.timba.soltar,
      // @ts-expect-error acoplada
      n.skins.elegir,
      // @ts-expect-error acoplada
      n.skins.soltar,
    ]
    expect(saltarse).toBeTypeOf('function')
  })

  it('el formato que viaja es el del juego, no el individual de base', () => {
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA))
    expect(p.v().formatoQueViaja).toBe('stroke_play')
    toques(p, n => n.elegirSkins())
    expect([p.v().form.formato, p.v().formatoQueViaja]).toEqual(['stroke_play', 'skins'])
    toques(p, n => n.elegirTimba())
    expect([p.v().form.formato, p.v().formatoQueViaja]).toEqual(['stroke_play', 'personalizado'])
  })
})

describe('useNuevaRonda — crear', () => {
  const conServidor = () => {
    const fetch = vi.fn(async (_url: string, _init: { body: string }) => ({ ok: true, json: async () => ({ ok: true, codigo: 'ABC123' }) }))
    vi.stubGlobal('fetch', fetch)
    return { fetch, cuerpo: () => JSON.parse(fetch.mock.calls[0][1].body) as Record<string, unknown> }
  }
  const crearCuandoSePueda = async (p: Montado, { fetch }: ReturnType<typeof conServidor>) => {
    await waitFor(() => expect(p.v().cta).toMatchObject({ habilitado: true, problema: null }))
    await act(async () => p.v().crear())
    expect(fetch).toHaveBeenCalledTimes(1)
  }

  it('con Skins viaja como skins, con sus reglas y un solo anotador', async () => {
    m.contextoSkins.mockResolvedValue({
      jugadores: [12, 8].map(courseHandicap => ({ nombre: '', courseHandicap })),
      hoyos: Array.from({ length: 18 }, (_, i) => ({ numero: i + 1, par: 4, si: i + 1 })),
    })
    const servidor = conServidor()
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.form.agregarRival({ nombre: 'Nico', handicap: 8 }), n => n.elegirSkins(),
      n => n.skins.setSkins(s => s && { ...s, pozoPorJugador: 7000 }))
    await crearCuandoSePueda(p, servidor)
    expect(servidor.cuerpo()).toMatchObject({
      formato_juego: 'skins', modo_juego: 'neto', admin_mode: true, reglas_juego: { modo: 'neto', hcpPct: 100, pozoPorJugador: 7000 },
    })
  })

  it('con Timba viaja como personalizado, con sus reglas y un solo anotador', async () => {
    const servidor = conServidor()
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), ...['Nico', 'Pedro', 'Tomás'].map(nombre => (n: NuevaRonda) => n.form.agregarRival({ nombre, handicap: 8 })),
      n => n.elegirTimba(), n => n.timba.setTimba(t => t && sortear(t, n.jugadoresDeLaTimba.map(j => j.id), () => 0)))
    await crearCuandoSePueda(p, servidor)
    const cuerpo = servidor.cuerpo()
    expect(cuerpo).toMatchObject({ formato_juego: 'personalizado', modo_juego: 'gross', admin_mode: true })
    expect(cuerpo.reglas_juego).toMatchObject({ plantilla: 'colombiana', modo: 'gross', sorteo: expect.any(Array) })
    expect(cuerpo.jugadores).toHaveLength(4)
  })

  it('con «Solo equipos» viajan los equipos de club y no los de jugadores', async () => {
    const servidor = conServidor()
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.elegirFormato('scramble'), n => n.club.elegirSoloEquipos(true), n => n.club.escribirHandicap(0, '8'))
    await crearCuandoSePueda(p, servidor)
    expect(servidor.cuerpo()).toMatchObject({
      formato_juego: 'scramble', equipos_de_club: { equipos: [{ nombre: 'Equipo 1', handicap: 8 }], quien_anota: null }, jugadores: [{ nombre: 'Ana' }],
    })
    expect(servidor.cuerpo()).not.toHaveProperty('equipos')
  })

  it('no crea mientras un Skins repetido espera el permiso; cancelarlo la libera', async () => {
    red.permiso = 'cargando'
    const { fetch } = conServidor()
    const p = montar()
    toques(p, n => n.repetir.repetir(ronda({ formato_juego: 'skins', skins: SKINS })))
    await act(async () => p.v().crear())
    expect(fetch).not.toHaveBeenCalled()
    toques(p, n => n.repetir.cancelarSkins())
    await act(async () => p.v().crear())
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['cada uno en su celular: a su propia tarjeta', '/ronda-libre/ABC123/score', [
      (n: NuevaRonda) => n.form.agregarRival({ nombre: 'Nico', handicap: 8 }), (n: NuevaRonda) => n.form.elegirQuienAnota(false),
    ]],
    ['un celular por equipo: a la del grupo', '/ronda-libre/ABC123/score-grupo', [
      (n: NuevaRonda) => n.elegirFormato('scramble'), (n: NuevaRonda) => n.club.elegirSoloEquipos(true),
      (n: NuevaRonda) => n.club.agregar(), (n: NuevaRonda) => n.club.elegirQuienAnota('cada_equipo'),
    ]],
  ])('si otros anotan queda en «Ronda creada», desde arriba; empezar lleva a anotar (%s)', async (_, ruta, pasos) => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const servidor = conServidor()
    const p = montar()
    act(() => p.v().empezar())
    expect(m.push).not.toHaveBeenCalled()
    toques(p, n => n.elegirCancha(CANCHA), ...pasos)
    await crearCuandoSePueda(p, servidor)
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith({ top: 0 }))
    expect(p.v().destino).toBeNull()
    expect(m.replace).not.toHaveBeenCalled()
    act(() => p.v().empezar())
    expect(m.push.mock.calls).toEqual([[ruta]])
    scrollTo.mockRestore()
  })

  it('al crear recuerda la cancha y va directo al anotador, sin dejar el formulario atrás', async () => {
    const { fetch } = conServidor()
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA))
    m.recordarUltimaCancha.mockClear()
    act(() => p.v().crear())
    await waitFor(() => expect(m.replace).toHaveBeenCalledWith('/ronda-libre/ABC123/score'))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(m.replace).toHaveBeenCalledTimes(1)
    expect(m.recordarUltimaCancha).toHaveBeenCalledWith(CANCHA)
  })
})

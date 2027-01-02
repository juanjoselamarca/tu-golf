// @vitest-environment jsdom
// El cableado de «Nueva ronda»: qué aviso gana, qué arrastra cada juego y con qué abre la pantalla.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { CourseLoop, RondaReciente } from '@/lib/data/ronda-libre-nueva'
import { CONFIG_SKINS_POR_DEFECTO } from '@/golf/formats/skins/config'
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
  sinTees: [] as never[],
}))
const m = vi.hoisted(() => ({
  push: vi.fn(), replace: vi.fn(), recordarUltimaCancha: vi.fn(), marcarCanchaPrecargada: vi.fn(),
  setRecorridosElegidos: vi.fn(), reintentarCarga: vi.fn(), contextoSkins: vi.fn(),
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
  useEmbudoDeNuevaRonda: () => ({ marcarCanchaPrecargada: m.marcarCanchaPrecargada, datosDelEmbudo: () => ({}) }),
}))
vi.mock('./useSetupDeCancha', () => ({
  useSetupDeCancha: () => ({
    details: { par_total: 72 }, tees: red.sinTees, loops: red.loops, recorridosElegidos: red.recorridosElegidos,
    setRecorridosElegidos: m.setRecorridosElegidos, cargando: false, error: false, reintentar: vi.fn(),
  }),
}))
vi.mock('./useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => i, indiceParaHcp: () => red.indiceParaHcp,
    datosParaMostrar: () => null, reintentarCarga: m.reintentarCarga,
  }),
}))

import { ID_DEL_CREADOR } from './useFormularioDeRonda'
import { useNuevaRonda } from './useNuevaRonda'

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
    ultimaCancha: null, cargado: true,
  }
  red.permiso = 'si'
  red.loops = []
  red.recorridosElegidos = []
  red.indiceParaHcp = { estado: 'listo', indice: 10 }
  for (const f of Object.values(m)) f.mockReset()
  // La lectura del Skins no llega nunca: lo que se prueba acá frena antes.
  m.contextoSkins.mockReturnValue(new Promise(() => {}))
})
afterEach(() => vi.unstubAllGlobals())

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

  it('el HCP a mano le gana a la Timba, y la Timba al validador', () => {
    red.indiceParaHcp = { estado: 'cargando' }
    red.creador = { ...red.creador, indice: null }
    const p = montar()
    toques(p, n => n.elegirCancha(CANCHA), n => n.form.setModo('neto'), n => n.elegirTimba(), n => n.form.ponerHcpManual(ID_DEL_CREADOR, 14))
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
    toques(p, n => n.elegirCancha(CANCHA), n => n.form.setModo('neto'), n => n.form.ponerHcpManual(ID_DEL_CREADOR, 14))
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
    ['un formato', (n: ReturnType<typeof useNuevaRonda>) => n.elegirFormato('stroke_play'), null],
    ['la Timba', (n: ReturnType<typeof useNuevaRonda>) => n.elegirTimba(), 'timba'],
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
    toques(p, n => n.elegirCancha({ id: 'c2', nombre: 'Otra' }), n => n.form.limpiarCancha())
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

  it('al crear recuerda la cancha y va directo al anotador, sin dejar el formulario atrás', async () => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, codigo: 'ABC123' }) }))
    vi.stubGlobal('fetch', fetch)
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

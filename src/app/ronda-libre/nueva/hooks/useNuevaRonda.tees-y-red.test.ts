// @vitest-environment jsdom
// Regla: ningún tee de un jugador cambia sin un gesto del usuario por efecto de la red (lenta, caída o tardía). La cancha, la carta y
// la corrección de los tees son las de verdad; solo la red es falsa. Corre igual en las dos pantallas: comparten `useNuevaRonda`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { RondaReciente, SetupDeCancha } from '@/lib/data/ronda-libre-nueva'
import type { CreadorDeRonda } from './useCreadorDeRonda'

const red = vi.hoisted(() => ({ setup: vi.fn(), carta: vi.fn(), creador: {} as CreadorDeRonda }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('./useCreadorDeRonda', () => ({ useCreadorDeRonda: () => red.creador, recordarUltimaCancha: vi.fn() }))
vi.mock('./usePermisoDeJuego', () => ({ useEstadoDelPermisoDeJuegosDeLaRonda: () => 'si' }))
vi.mock('./useEmbudoDeNuevaRonda', () => ({ useEmbudoDeNuevaRonda: () => ({ marcarCanchaPrecargada: vi.fn(), datosDelEmbudo: () => ({}) }) }))
vi.mock('@/lib/data/ronda-libre-nueva', async original => ({
  ...(await original<typeof import('@/lib/data/ronda-libre-nueva')>()), fetchSetupDeCancha: red.setup, fetchCartaDeVarones: red.carta,
}))
vi.mock('./useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    golpesDe: () => null, hcpVisibleDe: (i: number | null) => i, indiceParaHcp: () => ({ estado: 'listo', indice: 10 }), datosParaMostrar: () => null, reintentarCarga: vi.fn(),
  }),
}))

import { CARGANDO_LA_CANCHA, TEES_SIN_CARGAR } from './bloqueo-de-nueva-ronda'
import { PLAZO_DE_LA_CANCHA_MS } from './useSetupDeCancha'
import { useNuevaRonda, type NuevaRonda } from './useNuevaRonda'

const setupCon = (...tees: string[]): SetupDeCancha => ({
  details: null, loops: [], tees: tees.map(nombre => ({ nombre, yardaje_total: null, rating: 70, slope: 120 })),
})
const FICHAS: Record<string, SetupDeCancha> = { damas: setupCon('rojo'), varones: setupCon('azul', 'blanco', 'rojo'), otra: setupCon('azul', 'blanco', 'rojo') }
const nunca = () => new Promise<never>(() => {})
const sinSenal = async () => { throw new Error('Failed to fetch') }
const conSenal = () => {
  red.setup.mockReset().mockImplementation(async (id: string) => FICHAS[id])
  red.carta.mockReset().mockResolvedValue('varones')
}

const ronda = (tees: string, jugadores: RondaReciente['jugadores'] = []): RondaReciente => ({
  course_name: 'C.G. Los Leones (DAMAS)', cancha: { club: 'C.G. Los Leones', recorrido: null }, course_id: 'damas', tees, holes: 18, hoyo_inicio: 1,
  recorridos: [], formato_juego: 'stroke_play', modo_juego: 'neto', fecha: '2026-12-20', jugadores, equiposDeClub: null, skins: null,
})
const nico = (tees: string | null) => ({ nombre: 'Nico', handicap: 10, tees, esCreador: false, perfilId: 'p1', genero: 'M' })

const esperar = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
async function montar(variante: 'clasica' | 'dos-pasos') {
  /** Los tees de cada jugador en cada render, sin repetir el anterior. */
  const tees: string[] = []
  const { result } = renderHook(() => {
    const n = useNuevaRonda(variante)
    const ahora = n.jugadores.map(j => j.tees ?? 'elige').join()
    if (tees.at(-1) !== ahora) tees.push(ahora)
    return n
  })
  await esperar()
  return {
    v: () => result.current, tees,
    /** Un gesto: desde acá, lo que cambie solo es de la red. */
    tocar: async (toque: (n: NuevaRonda) => void) => { act(() => toque(result.current)); tees.splice(0, tees.length - 1); await esperar() },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  conSenal()
  red.creador = {
    userId: 'u1', nombre: 'Ana', indice: 12.4, genero: 'F', setIndice: vi.fn(), rondasRecientes: [], rondasLeidas: true,
    ultimaCancha: null, yaCreoUnaRonda: null, cargado: true,
  }
})
afterEach(() => vi.useRealTimers())

describe.each(['clasica', 'dos-pasos'] as const)('ningún tee cambia por la red (%s)', variante => {
  it('el varón en Azul sigue en Azul al volver a la carta de damas después del plazo', async () => {
    red.creador = { ...red.creador, genero: 'M', rondasRecientes: [ronda('azul')] }
    const p = await montar(variante)
    expect([p.v().form.courseId, p.tees.at(-1)]).toEqual(['varones', 'azul'])
    await esperar(PLAZO_DE_LA_CANCHA_MS)
    await p.tocar(n => n.elegirCancha({ id: 'otra', nombre: 'Otra' }))
    await p.tocar(n => n.repetir.repetir(ronda('azul')))
    expect([p.v().form.courseId, p.tees]).toEqual(['varones', ['azul']])
  })

  const fichaDeVarones = (como: (id: string) => Promise<SetupDeCancha>) => () => red.setup.mockImplementation((id: string) => (id === 'varones' ? como(id) : Promise.resolve(FICHAS[id])))
  describe.each([
    ['la búsqueda falla', () => red.carta.mockImplementation(sinSenal)],
    ['la búsqueda no contesta', () => red.carta.mockImplementation(nunca)],
    ['sus tees fallan', fichaDeVarones(sinSenal)],
    ['sus tees no contestan', fichaDeVarones(nunca)],
  ])('%s', (_, cae) => {
    it.each([
      ['el rival varón sin tee sigue en «Elige tee»', 'rojo,elige', () => ronda('rojo', [nico(null)]), 'F'],
      ['el rival varón con el suyo lo conserva', 'rojo,azul', () => ronda('rojo', [nico('azul')]), 'F'],
      ['el creador varón conserva el suyo', 'azul', () => ronda('azul'), 'M'],
    ] as const)('%s', async (_caso, tees, laRonda, genero) => {
      red.creador = { ...red.creador, genero }
      cae()
      const p = await montar(variante)
      await p.tocar(n => n.repetir.repetir(laRonda()))
      await esperar(PLAZO_DE_LA_CANCHA_MS * 2)
      expect([p.v().form.courseId, p.v().setup.cargando, p.tees]).toEqual(['damas', false, [tees]])
    })
  })
  it.each([
    ['la búsqueda', () => red.carta.mockImplementation(sinSenal)],
    ['sus tees', fichaDeVarones(sinSenal)],
  ])('no se pudo leer la ficha de varones (%s): «Reintentar», no «Carta de damas»', async (_, cae) => {
    cae()
    const p = await montar(variante)
    await p.tocar(n => n.repetir.repetir(ronda('rojo', [nico('azul')])))
    expect(p.v().cta.problema).toBe(TEES_SIN_CARGAR)
    // Cada toque vuelve a leer, y mientras lee no se crea.
    red.carta.mockImplementation(nunca)
    red.setup.mockImplementation(nunca)
    act(() => p.v().reintentar?.())
    expect(p.v().cta.problema).toBe(CARGANDO_LA_CANCHA)
    await esperar(PLAZO_DE_LA_CANCHA_MS)
    expect(p.v().cta.problema).toBe(TEES_SIN_CARGAR)
    conSenal()
    await p.tocar(n => n.reintentar?.())
    expect([p.v().form.courseId, p.v().cta.habilitado, p.tees]).toEqual(['varones', true, ['rojo,azul']])
  })
  it('sin poder leerla, el gross con los tees puestos no depende de ella; si un varón no tiene tee, sí', async () => {
    red.carta.mockImplementation(sinSenal)
    const p = await montar(variante)
    await p.tocar(n => n.repetir.repetir({ ...ronda('rojo', [nico('azul')]), modo_juego: 'gross' }))
    expect(p.v().cta.habilitado).toBe(true)
    await p.tocar(n => n.repetir.repetir({ ...ronda('rojo', [nico(null)]), modo_juego: 'gross' }))
    expect(p.v().cta.problema).toBe(TEES_SIN_CARGAR)
  })
  it('la que llega tarde tampoco cambia ninguno', async () => {
    let llega: (id: string) => void = () => {}
    red.carta.mockImplementation(() => new Promise<string>(r => { llega = r }))
    const p = await montar(variante)
    await p.tocar(n => n.repetir.repetir(ronda('rojo', [nico(null), { ...nico('azul'), nombre: 'Max', perfilId: 'p2' }])))
    await esperar(PLAZO_DE_LA_CANCHA_MS)
    await act(async () => llega('varones'))
    await esperar()
    expect([p.v().form.courseId, p.tees]).toEqual(['varones', ['rojo,elige,azul']])
  })
})

// @vitest-environment jsdom
/**
 * AUDIT F2 — Creación de ronda libre, de punta a punta en el cliente.
 * Objetivo: src/app/ronda-libre/nueva/hooks/useNuevaRonda.ts (page.tsx solo dibuja). Se monta el hook REAL (formulario,
 * validador y body del POST); solo lo que llega por red está simulado. El detalle fino vive en los tests de cada pieza.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { FormatoJuego } from '@/golf/core/rules'

const red = vi.hoisted(() => ({ indice: 12 as number | null }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError: vi.fn() }) }))
vi.mock('@/hooks/useAccesoNeto', () => ({ useAccesoNeto: () => ({ loading: false, puedeUsar: () => true }) }))
vi.mock('@/app/ronda-libre/nueva/hooks/useCreadorDeRonda', () => {
  const fijo = { userId: 'u1', nombre: 'Ana', genero: null, setIndice: vi.fn(), rondasRecientes: [], rondasLeidas: true, ultimaCancha: null, cargado: true }
  return { useCreadorDeRonda: () => ({ ...fijo, indice: red.indice }), recordarUltimaCancha: vi.fn() }
})
vi.mock('@/app/ronda-libre/nueva/hooks/usePermisoDeJuego', () => ({ useEstadoDelPermisoDeJuegosDeLaRonda: () => 'no' }))
vi.mock('@/app/ronda-libre/nueva/hooks/useSetupDeCancha', () => {
  const setup = { details: { par_total: 72 }, tees: [], loops: [], recorridosElegidos: [], setRecorridosElegidos: vi.fn(), cargando: false, error: false, reintentar: vi.fn() }
  return { useSetupDeCancha: () => setup }
})
vi.mock('@/app/ronda-libre/nueva/hooks/useHandicapDeCancha', () => ({
  useHandicapDeCancha: () => ({
    golpesDe: (i: number | null) => i, hcpVisibleDe: (i: number | null) => i, indiceParaHcp: () => ({ estado: 'listo', indice: 10 }),
    datosParaMostrar: () => null, reintentarCarga: vi.fn(),
  }),
}))

import { useNuevaRonda, type NuevaRonda } from '@/app/ronda-libre/nueva/hooks/useNuevaRonda'

let fetch: ReturnType<typeof vi.fn<(url: string, init: { body: string }) => Promise<unknown>>>
beforeEach(() => {
  red.indice = 12
  fetch = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true, codigo: 'ABC123' }) }))
  vi.stubGlobal('fetch', fetch)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const CANCHA = { id: 'c1', nombre: 'C.G. Los Leones' }
type Paso = (n: NuevaRonda) => void
/** Arma la ronda, toca «Empezar ronda» y devuelve lo que pasó: el problema que frena o el body que viajó. */
async function armarYCrear(...pasos: Paso[]) {
  const { result } = renderHook(() => useNuevaRonda())
  for (const paso of pasos) act(() => paso(result.current))
  const { cta } = result.current
  await act(async () => result.current.crear())
  return { cta, body: fetch.mock.calls[0] ? JSON.parse(fetch.mock.calls[0][1].body) as Record<string, unknown> : null }
}
const jugar = (formato: FormatoJuego, modo: 'gross' | 'neto', rivales: (number | null)[]): Paso[] => [
  n => n.elegirCancha(CANCHA), n => n.elegirFormato(formato), n => n.club.elegirModo(modo),
  ...rivales.map((handicap, i): Paso => n => n.form.agregarRival({ nombre: `Rival ${i + 1}`, handicap })),
]

describe('F2 — formato × modo × jugadores: qué se puede crear', () => {
  it.each<[string, FormatoJuego, 'gross' | 'neto', number | null, (number | null)[]]>([
    ['Stroke Play Gross, solo y sin índice', 'stroke_play', 'gross', null, []],
    ['Stroke Play Neto, solo', 'stroke_play', 'neto', 12, []],
    ['Stroke Play Neto, uno sin índice juega gross', 'stroke_play', 'neto', 12, [null]],
    ['Stableford Gross sin índices', 'stableford', 'gross', null, [null]],
    ['Stableford Neto', 'stableford', 'neto', 12, [8]],
    ['Match Play Gross sin índices', 'match_play', 'gross', null, [null]],
    ['Match Play Neto', 'match_play', 'neto', 12, [8]],
  ])('%s: se crea y viaja tal cual', async (_, formato, modo, indice, rivales) => {
    red.indice = indice
    const { cta, body } = await armarYCrear(...jugar(formato, modo, rivales))
    expect(cta).toMatchObject({ habilitado: true, problema: null })
    expect(body).toMatchObject({ formato_juego: formato, modo_juego: modo, course_id: 'c1', holes: 18 })
    expect(body?.jugadores).toHaveLength(1 + rivales.length)
  })

  it.each<[string, Paso[], number | null]>([
    ['sin cancha', [], 12],
    ['Stroke Play Neto sin ningún índice', jugar('stroke_play', 'neto', []), null],
    ['Stableford Neto sin ningún índice', jugar('stableford', 'neto', [null]), null],
    ['Match Play sin rival', jugar('match_play', 'neto', []), 12],
    ['Match Play Neto con un índice de menos', jugar('match_play', 'neto', [null]), 12],
    ['un índice sin el punto (124)', jugar('stroke_play', 'gross', [124]), 12],
  ])('%s: no se crea', async (_, pasos, indice) => {
    red.indice = indice
    const { cta, body } = await armarYCrear(...pasos)
    expect(cta.habilitado && !cta.problema).toBe(false)
    expect(body).toBeNull()
  })
})

describe('F2 — lo que se guarda', () => {
  it('sin tocar nada: Stroke Play Gross a 18 desde el hoyo 1', async () => {
    const { body } = await armarYCrear(n => n.elegirCancha(CANCHA))
    expect(body).toMatchObject({ formato_juego: 'stroke_play', modo_juego: 'gross', holes: 18, hoyo_inicio: 1 })
  })

  it('a 9 hoyos viaja a 9', async () => {
    const { body } = await armarYCrear(n => n.elegirCancha(CANCHA), n => n.elegirHoyos(9))
    expect(body).toMatchObject({ holes: 9, hoyo_inicio: 1 })
  })

  it('una cancha escrita a mano viaja con su nombre y sin id', async () => {
    const { body } = await armarYCrear(n => n.elegirCancha({ id: null, nombre: 'Cancha del tío' }))
    expect(body).toMatchObject({ course_id: null, course_name: 'Cancha del tío' })
  })

  it('admin_mode sigue a quién anota', async () => {
    const todos = await armarYCrear(...jugar('stroke_play', 'gross', [8]), n => n.form.elegirQuienAnota(true))
    expect(todos.body?.admin_mode).toBe(true)
    fetch.mockClear()
    const cadaUno = await armarYCrear(...jugar('stroke_play', 'gross', [8]), n => n.form.elegirQuienAnota(false))
    expect(cadaUno.body?.admin_mode).toBe(false)
  })
})

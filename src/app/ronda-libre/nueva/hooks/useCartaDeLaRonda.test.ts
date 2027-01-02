// @vitest-environment jsdom
// Sumar o quitar al varón en la cancha, con mala señal: la lectura de la cancha y la carta son las de verdad; solo la red es falsa.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { SetupDeCancha } from '@/lib/data/ronda-libre-nueva'

const red = vi.hoisted(() => ({ setup: vi.fn(), carta: vi.fn() }))
vi.mock('@/lib/data/ronda-libre-nueva', async original => ({
  ...(await original<typeof import('@/lib/data/ronda-libre-nueva')>()), fetchSetupDeCancha: red.setup, fetchCartaDeVarones: red.carta,
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { useCartaDeLaRonda } from './useCartaDeLaRonda'
import type { FormularioDeRonda } from './useFormularioDeRonda'
import { PLAZO_DE_LA_CANCHA_MS } from './useSetupDeCancha'

const setupCon = (tees: string[], loops: string[] = []): SetupDeCancha => ({
  details: null, tees: tees.map(nombre => ({ nombre, yardaje_total: null, rating: 70, slope: 120 })), loops: loops.map(recorrido => ({ recorrido, holes: 9 })) as SetupDeCancha['loops'],
})
const FICHAS: Record<string, SetupDeCancha> = { damas: setupCon(['rojo']), varones: setupCon(['azul', 'blanco', 'rojo']), normal: setupCon(['blanco', 'rojo']) }
const nunca = () => new Promise<never>(() => {})
const sinSenal = async () => { throw new Error('Failed to fetch') }

const formDe = (courseId: string, over: Partial<FormularioDeRonda> = {}) =>
  ({ courseId, cancha: 'C.G. Los Leones (DAMAS)', nuevesRepetidos: null, hoyosElegidos: 18, ...over }) as FormularioDeRonda
const DAMAS = formDe('damas')
async function montar(hayVaron: boolean, form = DAMAS) {
  const vistos: string[] = []
  const { result, rerender } = renderHook((p: { form: FormularioDeRonda; hayVaron: boolean }) => {
    const r = useCartaDeLaRonda(p.form, p.hayVaron)
    vistos.push(`${r.form.courseId}:${r.setup.cargando ? 'cargando' : r.setup.error ? 'error' : r.setup.tees.map(t => t.nombre).join()}`)
    return r
  }, { initialProps: { form, hayVaron } })
  const esperar = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  await esperar()
  return {
    esperar, vistos, result, ahora: () => vistos.at(-1),
    poner: (hay: boolean, f = form) => { vistos.length = 0; rerender({ form: f, hayVaron: hay }) },
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  red.setup.mockReset().mockImplementation(async (id: string) => FICHAS[id])
  red.carta.mockReset().mockResolvedValue('varones')
})
afterEach(() => vi.useRealTimers())

const DE_DAMAS = 'damas:rojo'
const DE_VARONES = 'varones:azul,blanco,rojo'

describe('useCartaDeLaRonda', () => {
  it('sumar y quitar al varón con la red caída: cambia al instante, sin pasar por «cargando» ni leer nada', async () => {
    const p = await montar(false)
    expect(p.ahora()).toBe(DE_DAMAS)
    red.setup.mockClear().mockImplementation(sinSenal)
    red.carta.mockClear().mockImplementation(sinSenal)
    for (const [hay, visto] of [[true, DE_VARONES], [false, DE_DAMAS], [true, DE_VARONES], [false, DE_DAMAS]] as const) {
      p.poner(hay)
      await p.esperar(PLAZO_DE_LA_CANCHA_MS * 2)
      expect([...new Set(p.vistos)]).toEqual([visto])
    }
    expect(red.setup).not.toHaveBeenCalled()
    expect(red.carta).not.toHaveBeenCalled()
  })

  it('la ronda que abre con un varón nunca entrega la carta de damas como lista: pasa de «cargando» a la suya', async () => {
    const p = await montar(true)
    expect(p.ahora()).toBe(DE_VARONES)
    expect([...new Set(p.vistos)]).toEqual(['damas:cargando', DE_VARONES])
    expect(p.result.current.form.cancha).toBe('C.G. Los Leones')
  })

  it.each([
    ['la búsqueda', () => red.carta.mockImplementation(sinSenal)],
    ['sus tees', () => red.setup.mockImplementation(async (id: string) => (id === 'varones' ? sinSenal() : FICHAS[id]))],
  ])('si falla %s queda la carta elegida, sin error de cancha; quitarlo no lee y volver a sumarlo intenta de nuevo', async (_, falla) => {
    falla()
    const p = await montar(true)
    expect(p.ahora()).toBe(DE_DAMAS)
    expect(p.vistos.some(v => v.endsWith(':error'))).toBe(false)
    const lecturas = () => red.carta.mock.calls.length + red.setup.mock.calls.length
    const antes = lecturas()
    p.poner(false)
    await p.esperar()
    expect([p.ahora(), lecturas()]).toEqual([DE_DAMAS, antes])
    red.carta.mockResolvedValue('varones')
    red.setup.mockImplementation(async (id: string) => FICHAS[id])
    p.poner(true)
    await p.esperar()
    expect(p.ahora()).toBe(DE_VARONES)
  })

  it.each([
    ['la búsqueda', () => red.carta.mockImplementation(nunca)],
    ['sus tees', () => red.setup.mockImplementation((id: string) => (id === 'varones' ? nunca() : Promise.resolve(FICHAS[id])))],
  ])('si no contesta %s: a la dama no la frena, el varón espera un solo plazo y quitarlo lo destraba al tiro', async (_, cuelga) => {
    cuelga()
    const p = await montar(false)
    expect(p.ahora()).toBe(DE_DAMAS)
    p.poner(true)
    expect(p.ahora()).toBe('damas:cargando')
    expect(p.result.current.setup.tees.map(t => t.nombre)).toEqual(['rojo'])
    p.poner(false)
    expect(p.ahora()).toBe(DE_DAMAS)
    p.poner(true)
    await p.esperar(PLAZO_DE_LA_CANCHA_MS)
    expect(p.ahora()).toBe(DE_DAMAS)
    // Con la señal de vuelta, sacarlo y sumarlo la trae.
    p.poner(false)
    red.carta.mockResolvedValue('varones')
    red.setup.mockImplementation(async (id: string) => FICHAS[id])
    p.poner(true)
    expect(p.ahora()).toBe('damas:cargando')
    await p.esperar()
    expect(p.ahora()).toBe(DE_VARONES)
  })

  it('los nueves son los mismos en las dos fichas: los de la ronda repetida, y los que se eligen después', async () => {
    const nueves = ['Norte', 'Sur', 'Este']
    red.setup.mockImplementation(async (id: string) => ({ ...FICHAS[id], loops: setupCon([], nueves).loops }))
    const p = await montar(true, formDe('damas', { hoyosElegidos: 9, nuevesRepetidos: { courseId: 'damas', recorridos: ['Sur'] } }))
    const elegidos = () => [p.result.current.form.courseId, p.result.current.setup.recorridosElegidos]
    expect(elegidos()).toEqual(['varones', ['Sur']])
    expect(p.result.current.form.nuevesRepetidos).toEqual({ courseId: 'varones', recorridos: ['Sur'] })
    // El usuario cambia de nueve y después saca al varón: no vuelve al de antes, ni al sumarlo otra vez.
    act(() => p.result.current.setup.setRecorridosElegidos(['Este']))
    expect(elegidos()).toEqual(['varones', ['Este']])
    p.poner(false)
    expect(elegidos()).toEqual(['damas', ['Este']])
    act(() => p.result.current.setup.setRecorridosElegidos(['Norte']))
    p.poner(true)
    expect(elegidos()).toEqual(['varones', ['Norte']])
  })

  it('la que llega pasado el plazo sirve igual', async () => {
    let llega: (id: string) => void = () => {}
    red.carta.mockImplementation(() => new Promise<string>(r => { llega = r }))
    const p = await montar(true)
    await p.esperar(PLAZO_DE_LA_CANCHA_MS)
    expect(p.ahora()).toBe(DE_DAMAS)
    await act(async () => llega('varones'))
    expect(p.ahora()).toBe(DE_VARONES)
  })

  it('sin ficha de varones que sirva (El Alba) queda la elegida, y no se vuelve a buscar', async () => {
    red.carta.mockResolvedValue(null)
    const p = await montar(true)
    expect(p.ahora()).toBe(DE_DAMAS)
    p.poner(false)
    p.poner(true)
    await p.esperar()
    expect([p.ahora(), red.carta.mock.calls.length]).toEqual([DE_DAMAS, 1])
  })

  it('una cancha normal no lee nada de más; cambiar de cancha suelta la ficha de la anterior', async () => {
    const p = await montar(true, formDe('normal'))
    expect(p.ahora()).toBe('normal:blanco,rojo')
    expect(red.carta).not.toHaveBeenCalled()
    expect(red.setup).toHaveBeenCalledTimes(1)
    p.poner(true, DAMAS)
    await p.esperar()
    expect(p.ahora()).toBe(DE_VARONES)
    // Cargada, el plazo ya no corre: pasado, no la da por perdida.
    await p.esperar(PLAZO_DE_LA_CANCHA_MS)
    expect(p.ahora()).toBe(DE_VARONES)
    p.poner(true, formDe('normal'))
    await p.esperar()
    expect([...new Set(p.vistos)]).toEqual(['normal:cargando', 'normal:blanco,rojo'])
    red.carta.mockClear()
    red.setup.mockClear()
    p.poner(true, DAMAS)
    await p.esperar()
    expect(p.vistos).not.toContain(DE_DAMAS)
    expect(p.ahora()).toBe(DE_VARONES)
    // Una lectura de cada ficha, no dos de la hermana.
    expect([red.carta.mock.calls.length, red.setup.mock.calls.map(c => c[0])]).toEqual([1, ['damas', 'varones']])
  })
  it('el «no» tardío de una búsqueda soltada no le gana a la que está en curso', async () => {
    let falla: (e: Error) => void = () => {}
    red.carta.mockImplementationOnce(() => new Promise<string>((_, no) => { falla = no })).mockImplementation(nunca)
    const p = await montar(true)
    p.poner(true, formDe('normal'))
    await p.esperar()
    p.poner(true, DAMAS)
    await p.esperar()
    await act(async () => falla(new Error('Failed to fetch')))
    expect(p.ahora()).toBe('damas:cargando')
  })
})

// @vitest-environment jsdom
// El HCP de equipo que se muestra contra el que se graba, con las canchas de verdad de la base de pruebas: la pantalla lee con este
// hook y la API con `handicapsDeEquipoDeRondaNueva`. Solo es falso el cliente (filtra los mismos JSON con que se siembra esa base).
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'

type Fila = Record<string, unknown>
const red = vi.hoisted(() => ({ cae: 0, tablas: {} as Record<string, Fila[]>, consultas: 0 }))
const sembrada = (tabla: string): Fila[] => JSON.parse(readFileSync(`scripts/test-db/seed-data/${tabla}.json`, 'utf8'))
for (const t of ['courses', 'course_tees', 'course_holes']) red.tablas[t] = sembrada(t)
const fichaPorId = new Map(red.tablas.courses.map(c => [c.id, c]))
for (const t of red.tablas.course_tees) t.courses = fichaPorId.get(t.course_id)
const campo = (f: Fila, c: string) => c.split('.').reduce<unknown>((v, k) => (v as Fila | null)?.[k], f)

/** Lo que usan estas lecturas de PostgREST: filtros, orden y una fila o muchas. */
function cliente() {
  const desde = (tabla: string) => {
    let filas = red.tablas[tabla]
    const respuesta = () => {
      red.consultas++
      return red.cae-- > 0 ? { data: null, error: { message: 'Failed to fetch', code: '' } } : { data: filas, error: null }
    }
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { filas = filas.filter(f => campo(f, c) === v); return q },
      neq: (c: string, v: unknown) => { filas = filas.filter(f => f[c] != null && f[c] !== v); return q },
      is: (c: string, v: unknown) => { filas = filas.filter(f => (f[c] ?? null) === v); return q },
      in: (c: string, vs: unknown[]) => { filas = filas.filter(f => vs.includes(f[c])); return q },
      ilike: (c: string, p: string) => { filas = filas.filter(f => String(f[c]).toLowerCase().startsWith(p.replace('%', ''))); return q },
      order: (c: string) => { filas = [...filas].sort((a, b) => (Number(a[c]) - Number(b[c])) || String(a[c]).localeCompare(String(b[c]))); return q },
      limit: () => q,
      maybeSingle: async () => { const r = respuesta(); return { ...r, data: r.data?.[0] ?? null } },
      then: (ok: (r: unknown) => unknown, mal?: (e: unknown) => unknown) => Promise.resolve(respuesta()).then(ok, mal),
    }
    return q
  }
  return { from: desde } as unknown as SupabaseClient
}
vi.mock('@/lib/supabase', () => ({ createClient: () => cliente() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { hcpDelEquipoParaMostrar } from '@/golf/ronda-libre/hcp-del-equipo'
import { handicapsDeEquipoDeRondaNueva } from '@/lib/data/ronda-libre-equipos'
import { inversaParaElEquipo } from './hcp-a-mano'
import { useCanchaDeLosEquipos } from './useCanchaDeLosEquipos'
import { useHandicapDeCancha } from './useHandicapDeCancha'

const ROCAS = '23ed9c8c-76ee-497a-839c-5843dc5a88d4'
const cancha = (id: string) => red.tablas.courses.find(c => c.id === id) as Fila
const teesDe = (id: unknown) => red.tablas.course_tees.filter(t => t.course_id === id).map(t => String(t.nombre).toLowerCase())
/** Canchas de 18 con tee azul en la carta de varones y un Rojo de damas (propio o de la carta hermana). */
const deVarones = red.tablas.courses.filter(c => /\(VARONES\)$/.test(String(c.nombre)) && teesDe(c.id).includes('azul')
  && red.tablas.course_holes.filter(h => h.course_id === c.id).length === 18).slice(0, 6)

const PAREJA = [{ indice: 24.3, tee: 'rojo' }, { indice: 8.1, tee: 'azul' }]
const TRIO = [{ indice: 20, tee: 'azul' }, { indice: 8.1, tee: 'rojo' }, { indice: 12.4, tee: 'azul' }]
const CUARTETO = [...TRIO, { indice: 12.4, tee: 'rojo' }]

afterEach(() => { cleanup(); red.cae = 0; vi.useRealTimers() })

async function losDos(ronda: { courseId: string; holes: number; hoyoInicio: number; recorridos: string[] }, equipo: { indice: number; tee: string }[], formato = 'scramble') {
  const { result } = renderHook(() => useCanchaDeLosEquipos({ activo: true, ...ronda, tees: equipo.map(m => m.tee) }))
  await waitFor(() => expect(equipo.every(m => result.current.datosDe(m.tee))).toBe(true))
  const mostrado = hcpDelEquipoParaMostrar(formato, equipo.map(m => ({ indice: m.indice, datos: result.current.datosDe(m.tee) ?? null })), ronda.holes)
  // Como el `POST`: sin recorridos no viaja la lista.
  const [guardado] = await handicapsDeEquipoDeRondaNueva(cliente(), { formato, ...ronda, recorridos: ronda.recorridos.length > 0 ? ronda.recorridos : null }, [equipo])
  cleanup()
  return { mostrado: mostrado?.hcp, guardado: guardado.completo }
}

describe('el HCP de equipo que se muestra es el que se graba', () => {
  it('hay canchas con qué probar', () => expect(deVarones.length).toBeGreaterThan(3))

  it.each(deVarones.map(c => [c.nombre, c.id]))('%s: 18 y 9 hoyos, por el 1 y por el 10; dama en Rojo y varón en Azul; 2, 3 y 4', async (_n, id) => {
    for (const [holes, hoyoInicio] of [[18, 1], [9, 1], [9, 10]]) {
      for (const equipo of [PAREJA, TRIO, CUARTETO]) {
        const r = await losDos({ courseId: String(id), holes, hoyoInicio, recorridos: [] }, equipo)
        expect(r.mostrado).toBeTypeOf('number')
        expect(r.mostrado).toBe(r.guardado)
      }
    }
    const foursome = await losDos({ courseId: String(id), holes: 9, hoyoInicio: 1, recorridos: [] }, PAREJA, 'foursome')
    expect(foursome.mostrado).toBe(foursome.guardado)
  })

  it.each([['Blanca'], ['Azul'], ['Blanca', 'Azul'], ['Azul', 'Roja']])('%s %s de Rocas: un nueve elegido y dos', async (...nueves: string[]) => {
    expect(cancha(ROCAS).nombre).toContain('Rocas')
    for (const indices of [[12.4, 20], [20, 8.1, 12.4], [20, 8.1, 12.4, 15.5]]) {
      const r = await losDos({ courseId: ROCAS, holes: nueves.length * 9, hoyoInicio: 1, recorridos: nueves }, indices.map(indice => ({ indice, tee: 'blanco_azul_blanca' })))
      expect(r.mostrado).toBeTypeOf('number')
      expect(r.mostrado).toBe(r.guardado)
    }
  })
})

describe('el HCP de cada uno en la hoja del equipo', () => {
  // Con un solo nueve de una cancha de recorridos el motor individual no tiene un 18 confiable y la lista muestra el índice; el
  // equipo se graba con los ratings de su tee. La hoja muestra los de la cuenta: con ellos el total se puede comprobar.
  it.each([[['Blanca'], false], [['Azul'], false], [['Blanca', 'Azul'], true]] as const)('en %s de Rocas es entero, nunca «—», y da el total (el mismo de la lista: %s)', async (elegidos, igualQueLaLista) => {
    const nueves = [...elegidos]
    const ronda = { courseId: ROCAS, holes: nueves.length * 9, hoyoInicio: 1, recorridos: nueves }
    const tee = 'blanco_azul_blanca'
    const equipo = renderHook(() => useCanchaDeLosEquipos({ activo: true, ...ronda, tees: [tee] }))
    const lista = renderHook(() => useHandicapDeCancha({ ...ronda, parTotal: Number(cancha(ROCAS).par_total), teesEnJuego: [tee] }))
    await waitFor(() => expect(equipo.result.current.datosDe(tee) && lista.result.current.hcpVisibleDe(20, tee) != null).toBe(true))
    const datos = equipo.result.current.datosDe(tee) ?? null
    for (const par of [[12.4, 20], [3.1, 28.7]]) {
      const r = hcpDelEquipoParaMostrar('scramble', par.map(indice => ({ indice, datos })), ronda.holes)
      expect(r?.hcps.every(Number.isInteger)).toBe(true)
      const cuenta = r!.hcps.reduce((n, h, i) => n + h * r!.porcentajes[i] / 100, 0)
      expect(Math.abs(cuenta - r!.hcp)).toBeLessThanOrEqual(0.5 + 0.25)
      if (igualQueLaLista) expect(r?.hcps).toEqual(par.map(i => lista.result.current.hcpVisibleDe(i, tee)))
    }
  })
})

describe('HCP a mano en un equipo', () => {
  it.each([['Blanca', 1], ['Blanca', 10], ['Azul', 1], ['Roja', 10]])('en un solo nueve de Rocas (%s, por el %i) la hoja dice lo escrito y el total es el que se graba', async (nueve, hoyoInicio) => {
    const ronda = { courseId: ROCAS, holes: 9, hoyoInicio, recorridos: [nueve] }
    const tee = 'blanco_azul_blanca'
    const equipo = renderHook(() => useCanchaDeLosEquipos({ activo: true, ...ronda, tees: [tee] }))
    const lista = renderHook(() => useHandicapDeCancha({ ...ronda, parTotal: Number(cancha(ROCAS).par_total), teesEnJuego: [tee] }))
    await waitFor(() => expect(equipo.result.current.datosDe(tee) && lista.result.current.hcpVisibleDe(20, tee) != null).toBe(true))
    const inversa = inversaParaElEquipo(lista.result.current.indiceParaHcp, equipo.result.current)
    const datos = equipo.result.current.datosDe(tee) ?? null
    for (let hcp = 0; hcp <= 36; hcp++) {
      const r = inversa(hcp, tee)
      if (r.estado !== 'listo') throw new Error(`HCP ${hcp}: ${r.estado}`)
      const companero = 12.4
      const mostrado = hcpDelEquipoParaMostrar('scramble', [{ indice: r.indice, datos }, { indice: companero, datos }], 9)
      expect(mostrado?.hcps[0], `escrito ${hcp}`).toBe(hcp)
      const [guardado] = await handicapsDeEquipoDeRondaNueva(cliente(), { formato: 'scramble', ...ronda }, [[{ indice: r.indice, tee }, { indice: companero, tee }]])
      expect(mostrado?.hcp).toBe(guardado.completo)
    }
  })

  it('sin los datos del equipo espera, y si la lectura se cayó ofrece reintentar', () => {
    const individual = () => ({ estado: 'listo', indice: 9 }) as const
    expect(inversaParaElEquipo(individual, { datosDe: () => undefined, fallo: false })(10, 'azul')).toEqual({ estado: 'cargando' })
    expect(inversaParaElEquipo(individual, { datosDe: () => undefined, fallo: true })(10, 'azul')).toEqual({ estado: 'sin-dato' })
  })
})

describe('una sola fuente', () => {
  it('si el par de la ficha no calza con el de sus hoyos, los dos usan el de los hoyos', async () => {
    const ficha = deVarones[0]
    const par = ficha.par_total
    ficha.par_total = Number(par) + 3
    const torcida = await losDos({ courseId: String(ficha.id), holes: 9, hoyoInicio: 1, recorridos: [] }, TRIO)
    ficha.par_total = par
    const derecha = await losDos({ courseId: String(ficha.id), holes: 9, hoyoInicio: 1, recorridos: [] }, TRIO)
    expect(torcida).toEqual(derecha)
    expect(torcida.mostrado).toBe(torcida.guardado)
  })
})

describe('sin señal', () => {
  it('no muestra un número con datos a medias: reintenta y llega el bueno', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    red.cae = 1
    const { result } = renderHook(() => useCanchaDeLosEquipos({ activo: true, courseId: String(deVarones[0].id), holes: 18, hoyoInicio: 1, recorridos: [], tees: ['azul'] }))
    await vi.advanceTimersByTimeAsync(500)
    expect(result.current.datosDe('azul')).toBeUndefined()
    await vi.advanceTimersByTimeAsync(3000)
    await waitFor(() => expect(result.current.datosDe('azul')).toBeTruthy())
  })

  it('agotados los reintentos no se rinde: lee al volver la señal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    red.cae = Infinity
    const { result } = renderHook(() => useCanchaDeLosEquipos({ activo: true, courseId: String(deVarones[0].id), holes: 18, hoyoInicio: 1, recorridos: [], tees: ['azul'] }))
    await vi.advanceTimersByTimeAsync(20_000)
    const consultas = red.consultas
    await vi.advanceTimersByTimeAsync(60_000)
    expect([result.current.datosDe('azul'), red.consultas]).toEqual([undefined, consultas])
    await waitFor(() => expect(result.current.fallo).toBe(true))
    red.cae = 0
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(result.current.datosDe('azul')).toBeTruthy())
  })

  it('en gross o en un formato sin HCP de equipo no lee nada', async () => {
    red.consultas = 0
    const { result } = renderHook(() => useCanchaDeLosEquipos({ activo: false, courseId: ROCAS, holes: 18, hoyoInicio: 1, recorridos: [], tees: ['azul'] }))
    expect(result.current.datosDe('azul')).toBeUndefined()
    expect(red.consultas).toBe(0)
  })
})

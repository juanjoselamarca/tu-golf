import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FormatoJuego } from '@/golf/core/rules'

const red = vi.hoisted(() => ({ fallanTees: 0, fallanGeneros: 0, lecturas: 0, tees: ['rojo'] }))
vi.mock('./perfiles-existentes', () => ({
  generosDePerfiles: async () => { if (red.fallanGeneros-- > 0) throw new Error('timeout'); return new Map([['yo', 'M'], ['nico', 'M']]) }, perfilesQueExisten: vi.fn(),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { ESPERA_DEL_REINTENTO_MS, verificarNetoConTee, type JugadorDeRonda } from './ronda-libre-jugadores-filas'

const soloRojo = { from: () => ({ select: () => ({ eq: async () => {
  red.lecturas++
  return red.fallanTees-- > 0 ? { data: null, error: { message: 'timeout' } } : { data: red.tees.map(nombre => ({ nombre })), error: null }
} }) }) } as unknown as SupabaseClient
beforeEach(() => { vi.useFakeTimers(); Object.assign(red, { fallanTees: 0, fallanGeneros: 0, lecturas: 0, tees: ['rojo'] }) })
afterEach(() => vi.useRealTimers())
/** Corre la espera de los reintentos. */
async function conEsperas<T>(p: Promise<T>): Promise<T> { await vi.runAllTimersAsync(); return p }
const conVaron = (formato: string, j: Partial<JugadorDeRonda>) => conEsperas(verificarNetoConTee(
  soloRojo, [{ nombre: 'Juan', user_id: 'yo', handicap: null, tees: 'blanco', ...j }],
  { creadorId: 'yo', perfilesValidos: new Set(), teesDeLaRonda: 'blanco', courseId: 'c', recorridos: null, context: 't', formato: formato as FormatoJuego },
))

describe('verificarNetoConTee: el servidor frena a los mismos que la pantalla', () => {
  it('sin índice: pasa si juega solo en gross, y frena donde el juego exige el de cada uno', async () => {
    expect(await conVaron('stroke_play', {})).toBeNull()
    expect(await conVaron('match_play', {})).toMatchObject({ titulo: 'Carta de damas' })
    expect(await conVaron('skins', {})).toMatchObject({ titulo: 'Carta de damas' })
  })
  it('con HCP a mano y sin índice también frena: juega con ese HCP', async () => {
    expect(await conVaron('stroke_play', { hcp_a_mano: 14 })).toMatchObject({ titulo: 'Carta de damas' })
  })
  const CON_INDICE = { handicap: 10 }
  it.each(['fallanTees', 'fallanGeneros'] as const)('%s: se lee otra vez, y si tampoco se puede no deja pasar el neto', async falla => {
    red[falla] = 1
    expect(await conVaron('stroke_play', CON_INDICE)).toMatchObject({ titulo: 'Carta de damas', status: 400 })
    red[falla] = 2
    expect(await conVaron('stroke_play', CON_INDICE)).toMatchObject({ detalle: 'No pudimos leer la cancha. Intenta de nuevo.', status: 503 })
  })
  it('el reintento espera un momento: uno inmediato cae en el mismo hipo', async () => {
    red.fallanTees = 1
    const p = verificarNetoConTee(soloRojo, [{ nombre: 'Juan', user_id: 'yo', handicap: 10, tees: 'blanco' }], {
      creadorId: 'yo', perfilesValidos: new Set(), teesDeLaRonda: 'blanco', courseId: 'c', recorridos: null, context: 't', formato: 'stroke_play' as FormatoJuego,
    })
    await vi.advanceTimersByTimeAsync(ESPERA_DEL_REINTENTO_MS - 1)
    expect(red.lecturas).toBe(1)
    expect(await conEsperas(p)).toMatchObject({ status: 400 })
    expect(red.lecturas).toBe(2)
  })

  const conRival = (ctx: { perfilesValidos?: null; cuentasSinLeer?: ReadonlySet<number> }, rival: Partial<JugadorDeRonda>) => conEsperas(verificarNetoConTee(
    soloRojo, [{ nombre: 'Ana', user_id: 'ana', handicap: 10, tees: 'rojo' }, { nombre: 'Nico', user_id: null, handicap: 10, tees: 'blanco', ...rival }],
    { creadorId: 'ana', perfilesValidos: new Set(), teesDeLaRonda: 'rojo', courseId: 'c', recorridos: null, context: 't', formato: 'stroke_play' as FormatoJuego, ...ctx },
  ))
  it('si no se pudo verificar qué cuentas existen, el género del rival se lee igual', async () => {
    expect(await conRival({ perfilesValidos: null }, { perfil_sugerido_id: 'nico' })).toMatchObject({ titulo: 'Carta de damas', status: 400 })
  })
  it('una cuenta guardada que no se pudo leer no pasa por invitado: 503, salvo que juegue del rojo o solo en gross', async () => {
    const sinLeer = { cuentasSinLeer: new Set([1]) }
    expect(await conRival(sinLeer, {})).toMatchObject({ status: 503 })
    expect(await conRival(sinLeer, { tees: 'rojo' })).toBeNull()
    expect(await conRival(sinLeer, { handicap: null })).toBeNull()
    red.tees = ['blanco', 'rojo']
    expect(await conRival(sinLeer, {})).toBeNull()
  })

  it('un hipo en una cancha normal no frena a nadie, y sin nadie que frenar ni se lee', async () => {
    Object.assign(red, { tees: ['blanco', 'rojo'], fallanTees: 1, fallanGeneros: 9 })
    expect(await conVaron('stroke_play', CON_INDICE)).toBeNull()
    red.lecturas = 0
    Object.assign(red, { fallanTees: 9 })
    expect(await conVaron('stroke_play', {})).toBeNull()
    expect(await conVaron('stroke_play', { ...CON_INDICE, tees: 'rojo' })).toBeNull()
    expect(red.lecturas).toBe(0)
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FormatoJuego } from '@/golf/core/rules'

const red = vi.hoisted(() => ({ fallanTees: 0, fallanGeneros: 0, lecturas: 0, tees: ['rojo'] }))
vi.mock('./perfiles-existentes', () => ({
  generosDePerfiles: async () => { if (red.fallanGeneros-- > 0) throw new Error('timeout'); return new Map([['yo', 'M']]) }, perfilesQueExisten: vi.fn(),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { verificarNetoConTee, type JugadorDeRonda } from './ronda-libre-jugadores-filas'

const soloRojo = { from: () => ({ select: () => ({ eq: async () => {
  red.lecturas++
  return red.fallanTees-- > 0 ? { data: null, error: { message: 'timeout' } } : { data: red.tees.map(nombre => ({ nombre })), error: null }
} }) }) } as unknown as SupabaseClient
beforeEach(() => Object.assign(red, { fallanTees: 0, fallanGeneros: 0, lecturas: 0, tees: ['rojo'] }))
const conVaron = (formato: string, j: Partial<JugadorDeRonda>) => verificarNetoConTee(
  soloRojo, [{ nombre: 'Juan', user_id: 'yo', handicap: null, tees: 'blanco', ...j }],
  { creadorId: 'yo', perfilesValidos: new Set(), teesDeLaRonda: 'blanco', courseId: 'c', recorridos: null, context: 't', formato: formato as FormatoJuego },
)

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

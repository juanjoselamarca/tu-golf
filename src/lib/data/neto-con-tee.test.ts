import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { FormatoJuego } from '@/golf/core/rules'

vi.mock('./perfiles-existentes', () => ({ generosDePerfiles: async () => new Map([['yo', 'M']]), perfilesQueExisten: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { verificarNetoConTee, type JugadorDeRonda } from './ronda-libre-jugadores-filas'

const soloRojo = { from: () => ({ select: () => ({ eq: async () => ({ data: [{ nombre: 'rojo' }], error: null }) }) }) } as unknown as SupabaseClient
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
})

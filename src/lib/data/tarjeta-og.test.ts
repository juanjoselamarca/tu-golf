import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadTarjetaOgData } from './tarjeta-og'

const ronda = { total_gross: 82, course_name: 'Azul - Roja', holes_played: 18, user_id: 'u1', par_per_hole: null, scores: null }

const cliente = (fila: object) => ({
  from: (tabla: string) => {
    const b = { select: () => b, eq: () => b, single: () => Promise.resolve({ data: tabla === 'historical_rounds' ? fila : null }) }
    return b
  },
}) as unknown as SupabaseClient

describe('loadTarjetaOgData: el club del preview', () => {
  it('dice el nombre oficial de la cancha enlazada', async () => {
    const ficha = { nombre: 'C.G. Los Leones - Los Leones (VARONES)', fedegolf_club_id: null }
    expect((await loadTarjetaOgData('r1', cliente({ ...ronda, ficha })))?.courseName).toBe('C.G. Los Leones')
  })
  it('sin cancha enlazada, el nombre guardado', async () => {
    expect((await loadTarjetaOgData('r1', cliente({ ...ronda, ficha: null })))?.courseName).toBe('Azul - Roja')
  })
})

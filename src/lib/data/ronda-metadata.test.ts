import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { loadRondaMetadata } from './ronda-metadata'

const conRonda = (extra: object) => ({
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: {
    id: 'r1', course_name: 'Azul - Roja', course_id: null, estado: 'en_curso', holes: 18, hoyo_inicio: 1,
    formato_juego: 'stroke_play', modo_juego: 'gross', recorridos: null, ronda_libre_jugadores: [], ...extra,
  } }) }) }) }),
}) as unknown as SupabaseClient

describe('loadRondaMetadata', () => {
  it('la vista previa del link dice el club oficial, el mismo del mensaje', async () => {
    const ficha = { nombre: 'C.G. Rocas De Santo Domingo - Azul - Roja (VARONES)', fedegolf_club_id: 17 }
    expect((await loadRondaMetadata('X', conRonda({ ficha })))?.ronda.course_name).toBe('C.G. Rocas De Santo Domingo (Azul - Roja)')
  })
  it('sin ficha: el nombre de la ronda', async () => {
    expect((await loadRondaMetadata('X', conRonda({ ficha: null })))?.ronda.course_name).toBe('Azul - Roja')
  })
})

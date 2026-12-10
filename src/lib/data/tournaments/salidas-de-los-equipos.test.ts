import { describe, it, expect } from 'vitest'
import { salidasDeLosEquipos } from './teamLeaderboard'

describe('salidasDeLosEquipos', () => {
  it('cada equipo toma la hora del grupo de su ronda; sin grupo u hora, null', () => {
    const grupos = [
      { ronda_libre_id: 'r1', tee_time: '2026-12-12T11:10:00Z' },
      { ronda_libre_id: 'r2', tee_time: null },
      { ronda_libre_id: null, tee_time: '2026-12-12T12:00:00Z' },
    ]
    const equipos = [{ id: 'e1', ronda_id: 'r1' }, { id: 'e2', ronda_id: 'r2' }, { id: 'e3', ronda_id: 'r9' }]
    expect(salidasDeLosEquipos(equipos, grupos)).toEqual({ e1: '2026-12-12T11:10:00Z', e2: null, e3: null })
  })
})

import { torneoPorJugarOEnJuego } from '@/golf/tournament-live-status'

describe('torneoPorJugarOEnJuego (la hora de salida solo mientras se juega)', () => {
  it('por empezar y en juego: sí; cerrado, publicado, borrador o sin status: no', () => {
    expect(['open', 'active', 'in_progress'].map(torneoPorJugarOEnJuego)).toEqual([true, true, true])
    expect(['closed', 'published', 'draft', null, undefined].map(torneoPorJugarOEnJuego)).toEqual([false, false, false, false, false])
  })
})

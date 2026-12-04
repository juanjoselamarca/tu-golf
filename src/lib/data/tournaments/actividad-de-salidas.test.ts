import { describe, expect, it } from 'vitest'
import { actividadDeLaTarjeta } from './actividad-de-salidas'

describe('actividadDeLaTarjeta', () => {
  it('grupo sin tarjeta: nada jugado y sin hora', () => {
    expect(actividadDeLaTarjeta({ id: 'g', rondas_libres: null })).toEqual({ grupoId: 'g', hoyosJugados: 0, totalHoyos: 0, ultimaAnotacion: null, equipoIds: [] })
  })
  it('match de 9 por el 10: cuenta los hoyos de la ronda (10-18) y toma lo último guardado de cualquier fila', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: {
        hoyo_inicio: 10, holes: 9,
        ronda_libre_jugadores: [
          { scores: { 10: 4, 11: -1, 12: 5, 3: 4 }, updated_at: '2026-12-10T13:40:00Z' },
          { scores: { 10: 5, 11: 4 }, updated_at: '2026-12-10T13:45:00Z' },
        ],
        ronda_equipos: [],
      },
    })
    // El CONCEDE (-1) del hoyo 11 cuenta como jugado; el hoyo 3 no es de la ronda.
    expect(a).toMatchObject({ hoyosJugados: 3, totalHoyos: 9, ultimaAnotacion: '2026-12-10T13:45:00.000Z' })
  })
  it('bola compartida: los golpes viven en el equipo; trae los ids de los equipos', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: {
        hoyo_inicio: 10, holes: 9,
        ronda_libre_jugadores: [{ scores: {}, updated_at: '2026-12-10T12:00:00Z' }],
        ronda_equipos: [{ id: 'e1', scores: { 10: 4, 11: 5 }, updated_at: '2026-12-10T13:00:00Z' }, { id: 'e2', scores: null, updated_at: null }],
      },
    })
    expect(a).toMatchObject({ hoyosJugados: 2, ultimaAnotacion: '2026-12-10T13:00:00.000Z', equipoIds: ['e1', 'e2'] })
  })
})

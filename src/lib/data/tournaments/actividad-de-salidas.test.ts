import { describe, expect, it } from 'vitest'
import { actividadDeLaTarjeta } from './actividad-de-salidas'

type Ronda = NonNullable<Parameters<typeof actividadDeLaTarjeta>[0]['rondas_libres']>
const ronda = (r: Partial<Ronda>): Ronda => ({
  hoyo_inicio: 10, holes: 9, formato_juego: 'stroke_play', ronda_libre_jugadores: [], ronda_equipos: [], ...r,
})

describe('actividadDeLaTarjeta', () => {
  it('grupo sin tarjeta: nada jugado y sin hora', () => {
    expect(actividadDeLaTarjeta({ id: 'g', rondas_libres: null })).toEqual({ grupoId: 'g', hoyosJugados: 0, partio: false, totalHoyos: 0, ultimaAnotacion: null, equipoIds: [] })
  })
  it('match de 9 por el 10: cuenta los hoyos de la ronda (10-18) de la fila que más lleva y toma lo último guardado', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({
        formato_juego: 'match_play',
        ronda_libre_jugadores: [
          { id: 'j1', scores: { 10: 4, 11: -1, 12: 5, 3: 4 }, updated_at: '2026-12-10T13:40:00Z' },
          { id: 'j2', scores: { 10: 5, 11: 4 }, updated_at: '2026-12-10T13:45:00Z' },
        ],
      }),
    })
    // El CONCEDE (-1) del hoyo 11 cuenta como jugado; el hoyo 3 no es de la ronda.
    expect(a).toMatchObject({ hoyosJugados: 3, totalHoyos: 9, ultimaAnotacion: '2026-12-10T13:45:00.000Z' })
  })
  it('bola compartida: los golpes viven en el equipo; trae los ids de los equipos', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({
        formato_juego: 'scramble',
        ronda_libre_jugadores: [{ id: 'j1', scores: {}, updated_at: '2026-12-10T12:00:00Z' }],
        ronda_equipos: [{ id: 'e1', scores: { 10: 4, 11: 5 }, updated_at: '2026-12-10T13:00:00Z' }, { id: 'e2', scores: null, updated_at: null }],
      }),
    })
    expect(a).toMatchObject({ hoyosJugados: 2, ultimaAnotacion: '2026-12-10T13:00:00.000Z', equipoIds: ['e1', 'e2'] })
  })
  it('individual: la tarjeta va por el jugador que menos lleva (no termina cuando termina el primero)', () => {
    const nueve = { 10: 4, 11: 4, 12: 4, 13: 4, 14: 4, 15: 4, 16: 4, 17: 4, 18: 4 }
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({
        ronda_libre_jugadores: [
          { id: 'j1', scores: nueve, updated_at: '2026-12-10T13:40:00Z' },
          { id: 'j2', scores: { 10: 5, 11: 4, 12: 6 }, updated_at: '2026-12-10T13:10:00Z' },
        ],
      }),
    })
    expect(a.hoyosJugados).toBe(3)
  })
  // El retiro de TORNEO es el status de la inscripción (WD/DQ), no `ronda_libre_retiros` (Timba/Skins).
  const inscritos = (status: Record<string, string>) =>
    Object.entries(status).map(([jugador_ronda_id, st]) => ({ jugador_ronda_id, players: { status: st } }))
  const nueve = { 10: 4, 11: 4, 12: 4, 13: 4, 14: 4, 15: 4, 16: 4, 17: 4, 18: 4 }

  it('individual: un retirado del torneo (WD) con 0 hoyos no deja la tarjeta sin partir ni congela «tras N»', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({
        ronda_libre_jugadores: [
          { id: 'j1', scores: { 10: 4, 11: 4, 12: 4, 13: 4, 14: 4 }, updated_at: null },
          { id: 'j2', scores: {}, updated_at: null },
        ],
      }),
      tournament_group_players: inscritos({ j1: 'approved', j2: 'withdrawn' }),
    })
    expect(a).toMatchObject({ hoyosJugados: 5, partio: true })
  })
  it('individual: un descalificado (DQ) en el hoyo 5 no impide «Terminada»', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({
        ronda_libre_jugadores: [
          { id: 'j1', scores: nueve, updated_at: null },
          { id: 'j2', scores: { 10: 5, 11: 5, 12: 5, 13: 5, 14: 5 }, updated_at: null },
        ],
      }),
      tournament_group_players: inscritos({ j1: 'approved', j2: 'disqualified' }),
    })
    expect(a.hoyosJugados).toBe(9)
  })
  it('individual: todos fuera del torneo, nada por jugar', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({ ronda_libre_jugadores: [{ id: 'j1', scores: { 10: 4 }, updated_at: null }] }),
      tournament_group_players: inscritos({ j1: 'withdrawn' }),
    })
    expect(a.hoyosJugados).toBe(9)
  })
  it('partió = algún hoyo en cualquier fila: el más atrasado con 0 no la deja «sin partir»', () => {
    const a = actividadDeLaTarjeta({
      id: 'g',
      rondas_libres: ronda({
        ronda_libre_jugadores: [{ id: 'j1', scores: { 10: 4 }, updated_at: null }, { id: 'j2', scores: {}, updated_at: null }],
      }),
      tournament_group_players: inscritos({ j1: 'approved', j2: 'approved' }),
    })
    expect(a).toMatchObject({ hoyosJugados: 0, partio: true })
    expect(actividadDeLaTarjeta({ id: 'g', rondas_libres: ronda({ ronda_libre_jugadores: [{ id: 'j1', scores: {}, updated_at: null }] }) }).partio).toBe(false)
  })
})

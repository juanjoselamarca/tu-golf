// src/lib/data/tabla-si-del-match.golden.test.ts
//
// GOLDEN LB-22 / LB-24 con las tablas de SI REALES de Los Leones (lectura de prod 01-dic-2026):
//  - VARONES b1b6ba60 y DAMAS 348ce623 (FedeGolf publica dos cartas; mismo tee «rojo», 74.8/131 en ambas).
//  - En 1-9 difieren los hoyos 1 y 5 (V 13/11, D 11/13); en 10-18, 10/11/14/15/16/17/18.
// Camino completo: tee del inscrito → carta → canchaDeLaTablaDeSi (escritura) → fetchHoyosDeLaRondaLibre (lectura)
// → matchDeLaRonda (motor) → golpes por hoyo. Una dama que recibe golpes los recibe en SUS hoyos difíciles.

import { describe, it, expect } from 'vitest'
import { fetchHoyosDeLaRondaLibre } from './course-holes'
import { matchDeLaRonda, golpesDelMatchEnHoyo } from '@/golf/ronda-libre/match-de-la-ronda'
import { canchaDeLaTablaDeSi } from '@/golf/ronda-libre/tabla-si-del-match'
import { teeDeLaTarjetaDeTorneo, type ContextoTeesDelTorneo } from '@/golf/ronda-libre/tee-de-la-tarjeta-de-torneo'

const VARONES = 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26'
const DAMAS = '348ce623-f548-4605-b050-5f8d1e02981b'
const SI_VARONES = [13, 7, 15, 1, 11, 17, 3, 9, 5, 12, 16, 6, 2, 18, 10, 4, 8, 14]
const SI_DAMAS = [11, 7, 15, 1, 13, 17, 3, 9, 5, 14, 18, 6, 2, 16, 4, 8, 10, 12]

const hoyosDe = (courseId: string, si: number[]) =>
  si.map((s, i) => ({ course_id: courseId, numero: i + 1, par: 4, stroke_index: s, recorrido: null }))

type Fila = Record<string, unknown>
/** Fake de supabase-js: `.eq/.in` filtran; registra las tablas leídas; `rondas_libres` puede responder un error. */
function fakeSupabase(rondaLibre: Fila | null, errorRonda: { code: string; message: string } | null = null) {
  const leidas: string[] = []
  const filas: Record<string, Fila[]> = {
    courses: [{ id: VARONES, parent_id: null }, { id: DAMAS, parent_id: null }],
    course_holes: [...hoyosDe(VARONES, SI_VARONES), ...hoyosDe(DAMAS, SI_DAMAS)],
    rondas_libres: rondaLibre ? [rondaLibre] : [],
  }
  const svc = {
    from(tabla: string) {
      leidas.push(tabla)
      let r = (filas[tabla] ?? []).slice()
      const error = tabla === 'rondas_libres' ? errorRonda : null
      const b = {
        select: () => b,
        eq: (c: string, v: unknown) => { r = r.filter((f) => f[c] === v); return b },
        in: (c: string, v: unknown[]) => { r = r.filter((f) => v.includes(f[c])); return b },
        order: () => b,
        maybeSingle: () => Promise.resolve(error ? { data: null, error } : { data: r[0] ?? null, error: null }),
        then: (res: (x: { data: unknown; error: unknown }) => unknown) => res(error ? { data: null, error } : { data: r, error: null }),
      }
      return b as never
    },
  }
  return { svc, leidas }
}

const MARIA = { id: 'maria', nombre: 'María Paz' }
const PEDRO = { id: 'pedro', nombre: 'Pedro' }

/** Hoyos en que `jugadorId` recibe golpe en el match, en orden de SI (del que reparte). */
async function hoyosConGolpe(opts: {
  formato?: 'match_play' | 'stroke_play'
  holes: 9 | 18
  ch: Record<string, number>
  siCourseId: string | null
  errorRonda?: { code: string; message: string } | null
  jugadorId: string
}) {
  const formato = opts.formato ?? 'match_play'
  const ronda = { id: 'r1', course_id: VARONES, recorridos: null, formato_juego: formato, modo_juego: 'neto' }
  const { svc, leidas } = fakeSupabase({ id: 'r1', si_course_id: opts.siCourseId }, opts.errorRonda ?? null)
  const todos = await fetchHoyosDeLaRondaLibre(svc as never, ronda)
  const hoyos = todos
    .filter((h) => h.numero <= opts.holes)
    .map((h) => ({ numero: h.numero, par: h.par, stroke_index: h.stroke_index as number }))
  const jugadores = [MARIA, PEDRO]
  const match = matchDeLaRonda({
    ronda: { formato_juego: 'match_play', holes: opts.holes, modo_juego: 'neto', hoyo_inicio: 1, ronda_libre_jugadores: jugadores },
    scoresPorJugador: {},
    hoyos,
    courseHcpPorJugador: opts.ch,
  })
  const conGolpe = hoyos
    .filter((h) => (golpesDelMatchEnHoyo(match, jugadores, opts.jugadorId, h.numero) ?? 0) > 0)
    .map((h) => h.numero)
  return { conGolpe: new Set(conGolpe), leidas, hoyos }
}

describe('GOLDEN LB-22 — Los Leones, la tabla de SI del match es la del que recibe', () => {
  it('9 hoyos (1-9), dama 16 vs varón 10 (dif. 6), carta DAMAS fijada → golpes en 4, 7, 9, 2, 8 y 1', async () => {
    const { conGolpe } = await hoyosConGolpe({ holes: 9, ch: { maria: 16, pedro: 10 }, siCourseId: DAMAS, jugadorId: 'maria' })
    expect(conGolpe).toEqual(new Set([4, 7, 9, 2, 8, 1]))
  })

  it('el mismo match SIN tabla fijada → carta VARONES: golpes en 4, 7, 9, 2, 8 y 5 (el bug que se corrige)', async () => {
    const { conGolpe } = await hoyosConGolpe({ holes: 9, ch: { maria: 16, pedro: 10 }, siCourseId: null, jugadorId: 'maria' })
    expect(conGolpe).toEqual(new Set([4, 7, 9, 2, 8, 5]))
  })

  it('migración sin aplicar (42703) → rige la carta de la ronda, no explota', async () => {
    const { conGolpe } = await hoyosConGolpe({
      holes: 9, ch: { maria: 16, pedro: 10 }, siCourseId: DAMAS, jugadorId: 'maria',
      errorRonda: { code: '42703', message: 'column rondas_libres.si_course_id does not exist' },
    })
    expect(conGolpe).toEqual(new Set([4, 7, 9, 2, 8, 5]))
  })

  it('Fable #950 P2-b: otro error leyendo si_course_id (red) LANZA; no cae callado a la carta VARONES', async () => {
    await expect(hoyosConGolpe({
      holes: 9, ch: { maria: 16, pedro: 10 }, siCourseId: DAMAS, jugadorId: 'maria',
      errorRonda: { code: '08006', message: 'connection failure' },
    // Lanza `LecturaFallidaError` con su código (Fable #1037 v3): la vista distingue señal (503) de falla permanente.
    })).rejects.toMatchObject({ name: 'LecturaFallidaError', codigo: '08006', deSenal: true })
  })

  it('18 hoyos, dif. 6 con carta DAMAS → SI 1-6 de damas: hoyos 4, 13, 7, 15, 9 y 12', async () => {
    const { conGolpe } = await hoyosConGolpe({ holes: 18, ch: { maria: 22, pedro: 16 }, siCourseId: DAMAS, jugadorId: 'maria' })
    expect(conGolpe).toEqual(new Set([4, 13, 7, 15, 9, 12]))
  })

  it('CH iguales → nadie recibe golpes (con cualquier carta)', async () => {
    for (const jugadorId of ['maria', 'pedro']) {
      const { conGolpe } = await hoyosConGolpe({ holes: 9, ch: { maria: 12, pedro: 12 }, siCourseId: null, jugadorId })
      expect(conGolpe.size).toBe(0)
    }
  })

  it('el varón no recibe ningún golpe', async () => {
    const { conGolpe } = await hoyosConGolpe({ holes: 9, ch: { maria: 16, pedro: 10 }, siCourseId: DAMAS, jugadorId: 'pedro' })
    expect(conGolpe.size).toBe(0)
  })

  it('stroke play: ni siquiera lee rondas_libres y quedan los SI de VARONES', async () => {
    const { leidas, hoyos } = await hoyosConGolpe({ formato: 'stroke_play', holes: 9, ch: { maria: 16, pedro: 10 }, siCourseId: DAMAS, jugadorId: 'maria' })
    expect(leidas).not.toContain('rondas_libres')
    expect(hoyos.map((h) => h.stroke_index)).toEqual(SI_VARONES.slice(0, 9))
  })
})

describe('GOLDEN LB-22/LB-24 — escritura: qué carta se fija', () => {
  const tee = (id: string, nombre: string, genero: 'M' | 'F') => ({ id, nombre, rating: 74.8, slope: 131, yardaje_total: null, genero })
  // El torneo juega blanco; a María el panel le asigna «rojo · Damas». (Ya no hay rojo de VARONES: tee-solo-damas.ts.)
  const ctx: ContextoTeesDelTorneo = {
    teesDelTorneo: 'blanco',
    courseTees: [tee('v-blanco', 'blanco', 'M'), tee('d-rojo', 'rojo', 'F')],
    cartaPorTee: new Map([['v-blanco', VARONES], ['d-rojo', DAMAS]]),
  }
  const maria = { tee_id: 'd-rojo', genero: null, categories: null }
  const pedro = { tee_id: null, genero: null, categories: null }
  const fijar = (chMaria: number, chPedro: number, formato = 'match_play') => canchaDeLaTablaDeSi({
    formato_juego: formato,
    modo_juego: 'neto',
    course_id: VARONES,
    jugadores: [
      { courseHandicap: chMaria, cartaDelTee: teeDeLaTarjetaDeTorneo(maria, ctx)?.carta },
      { courseHandicap: chPedro, cartaDelTee: teeDeLaTarjetaDeTorneo(pedro, ctx)?.carta },
    ],
  })

  it('«rojo · Damas» asignado en el panel, sin preguntar género → la fila nace «rojo» con carta DAMAS', () => {
    expect(teeDeLaTarjetaDeTorneo(maria, ctx)).toEqual({ nombre: 'rojo', carta: DAMAS })
    expect(teeDeLaTarjetaDeTorneo(pedro, ctx)).toEqual({ nombre: 'blanco', carta: VARONES })
  })

  it('la dama recibe (dif. 6) → se fija DAMAS', () => expect(fijar(16, 10)).toBe(DAMAS))
  it('el varón recibe → rige la de la ronda (null)', () => expect(fijar(10, 16)).toBeNull())
  it('CH iguales → nadie recibe, null', () => expect(fijar(12, 12)).toBeNull())
  it('stroke play → null', () => expect(fijar(16, 10, 'stroke_play')).toBeNull())
})

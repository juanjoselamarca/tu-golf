// Fable #950 — orquestación de la tabla de SI del match (la regla de golf vive en src/golf y en el golden):
// P1-2 el cambio de tee en juego alinea la fila de la tarjeta ANTES de re-fijar; P2-a un fallo se informa;
// P2-c el inicio fija todas las tarjetas con un límite de paralelismo.
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

import {
  alinearTeeYRefijarDelInscrito,
  avisoDeTablaDeSi,
  fijarTablasDeSiDeLosMatches,
  refijarTablaDeSiDelInscrito,
  tablaDeSiDelMatchAlDia,
} from './tabla-si-del-match'

type Res = { data: unknown; error: unknown }
interface Op { tabla: string; op: 'select' | 'update'; cols?: string; vals?: unknown; filtros: Array<[string, unknown]> }

/** Fake de PostgREST: cada lectura/escritura queda en `ops`, en orden; `responder` decide qué devuelve. */
function fakeSvc(responder: (op: Op) => Res) {
  const ops: Op[] = []
  const from = (tabla: string) => {
    const op: Op = { tabla, op: 'select', filtros: [] }
    const b: Record<string, unknown> = {}
    const chain = (fn: (...a: unknown[]) => void) => (...a: unknown[]) => { fn(...a); return b }
    Object.assign(b, {
      select: chain((cols) => { op.cols = cols as string }),
      update: chain((vals) => { op.op = 'update'; op.vals = vals }),
      eq: chain((c, v) => op.filtros.push([c as string, v])),
      in: chain((c, v) => op.filtros.push([c as string, v])),
      order: chain(() => {}),
      maybeSingle: () => { ops.push(op); return Promise.resolve(responder(op)) },
      then: (ok: (r: Res) => unknown, ko?: (e: unknown) => unknown) => { ops.push(op); return Promise.resolve(responder(op)).then(ok, ko) },
    })
    return b
  }
  return { svc: { from } as never, ops }
}

const FILA_DEL_INSCRITO = {
  jugador_ronda_id: 'f1',
  players: { tee_id: 'd-rojo', genero: null, categories: null },
  tournament_groups: { ronda_libre_id: 'r1', tournaments: { tees: 'blanco' } },
}
const TEES = [
  { id: 'v-blanco', nombre: 'blanco', rating: 71.6, slope: 129, yardaje_total: null, genero: 'M' },
  { id: 'd-rojo', nombre: 'rojo', rating: 74.8, slope: 131, yardaje_total: null, genero: 'F' },
]

/** Base de una tarjeta stroke play (la tabla de SI no aplica: fijar termina en 'ok' sin escribir). */
function base(op: Op, extra: Partial<Record<string, Res>> = {}): Res {
  if (extra[op.tabla]) return extra[op.tabla]!
  if (op.tabla === 'tournament_group_players') return { data: [FILA_DEL_INSCRITO], error: null }
  if (op.tabla === 'courses') return { data: { id: 'leones', nombre: 'Los Leones', fedegolf_club_id: null }, error: null }
  if (op.tabla === 'course_tees') return { data: TEES, error: null }
  if (op.tabla === 'ronda_libre_jugadores') return { data: null, error: null }
  if (op.tabla === 'rondas_libres' && op.cols === 'course_id, tees') return { data: { course_id: 'leones', tees: 'blanco' }, error: null }
  if (op.tabla === 'rondas_libres' && op.cols === 'si_course_id') return { data: { si_course_id: null }, error: null }
  if (op.tabla === 'rondas_libres') {
    return { data: { id: 'r1', course_id: 'leones', formato_juego: 'stroke_play', modo_juego: 'neto', ronda_libre_jugadores: [] }, error: null }
  }
  if (op.tabla === 'tournament_groups') return { data: { tournaments: { tees: 'blanco' }, tournament_group_players: [] }, error: null }
  return { data: null, error: null }
}

describe('alinearTeeYRefijarDelInscrito (P1-2)', () => {
  it('«rojo · Damas» asignado en juego → la fila de su tarjeta pasa a «rojo» ANTES de re-fijar', async () => {
    const { svc, ops } = fakeSvc((op) => base(op))
    expect(await alinearTeeYRefijarDelInscrito(svc, 'p1')).toBe('ok')
    const i = ops.findIndex((o) => o.tabla === 'ronda_libre_jugadores' && o.op === 'update')
    expect(ops[i]).toMatchObject({ vals: { tees: 'rojo' }, filtros: [['id', 'f1']] })
    const primeraLecturaDelFijar = ops.findIndex((o) => o.tabla === 'rondas_libres' && o.cols !== 'course_id, tees')
    expect(primeraLecturaDelFijar).toBeGreaterThan(i)
  })

  it('si la fila no se pudo actualizar → pendiente (y re-fija igual)', async () => {
    const { svc, ops } = fakeSvc((op) => base(op, { ronda_libre_jugadores: { data: null, error: { message: 'x' } } }))
    expect(await alinearTeeYRefijarDelInscrito(svc, 'p1')).toBe('pendiente')
    expect(ops.some((o) => o.tabla === 'rondas_libres' && o.cols === 'si_course_id')).toBe(true)
  })
})

describe('refijarTablaDeSiDelInscrito (P2-a)', () => {
  it('ok cuando la tarjeta se fija', async () => {
    const { svc } = fakeSvc((op) => base(op))
    expect(await refijarTablaDeSiDelInscrito(svc, 'p1')).toBe('ok')
  })
  it('la lectura de sus tarjetas falla → pendiente, no se calla', async () => {
    const { svc } = fakeSvc((op) => base(op, { tournament_group_players: { data: null, error: { message: 'red' } } }))
    expect(await refijarTablaDeSiDelInscrito(svc, 'p1')).toBe('pendiente')
  })
  it('avisoDeTablaDeSi: solo agrega el campo si quedó pendiente', () => {
    expect(avisoDeTablaDeSi('ok')).toEqual({})
    expect(avisoDeTablaDeSi('pendiente')).toEqual({ tablaDeSi: 'pendiente' })
  })
})

describe('fijarTablasDeSiDeLosMatches (P2-c)', () => {
  const ctx = { teesDelTorneo: null, courseTees: [], cartaPorTee: new Map<string, string>() }

  it('fija todas las tarjetas, de a 4 a la vez como máximo', async () => {
    let enVuelo = 0, maximo = 0
    const fijadas: string[] = []
    const { svc } = fakeSvc((op) => {
      if (op.tabla === 'rondas_libres' && op.cols !== 'si_course_id') fijadas.push(op.filtros[0][1] as string)
      return base(op)
    })
    const lento = { from: (t: string) => {
      const b = (svc as unknown as { from: (t: string) => Record<string, unknown> }).from(t)
      const ms = b.maybeSingle as () => Promise<Res>
      b.maybeSingle = async () => { enVuelo++; maximo = Math.max(maximo, enVuelo); await new Promise((r) => setTimeout(r, 2)); enVuelo--; return ms() }
      return b
    } } as never
    const ids = Array.from({ length: 10 }, (_, i) => `r${i}`)
    expect(await fijarTablasDeSiDeLosMatches(lento, ids, ctx)).toBe(true)
    expect(new Set(fijadas)).toEqual(new Set(ids))
    expect(maximo).toBeLessThanOrEqual(4)
    expect(maximo).toBeGreaterThan(1)
  })

  it('una tarjeta con error → false; sin tarjetas → true', async () => {
    const { svc } = fakeSvc((op) => (op.tabla === 'rondas_libres' ? { data: null, error: { message: 'x' } } : base(op)))
    expect(await fijarTablasDeSiDeLosMatches(svc, ['r1', 'r2'], ctx)).toBe(false)
    expect(await fijarTablasDeSiDeLosMatches(svc, [], ctx)).toBe(true)
  })
})

describe('tablaDeSiDelMatchAlDia (llave: una tarjeta jugada no se re-fija)', () => {
  it('la carta vigente es la del match → true; otra → false; y nunca escribe', async () => {
    const alDia = fakeSvc((op) => base(op))
    expect(await tablaDeSiDelMatchAlDia(alDia.svc, 'r1')).toBe(true)
    const vieja = fakeSvc((op) => base(op, op.cols === 'si_course_id' ? { rondas_libres: { data: { si_course_id: 'otra-carta' }, error: null } } : {}))
    expect(await tablaDeSiDelMatchAlDia(vieja.svc, 'r1')).toBe(false)
    expect([...alDia.ops, ...vieja.ops].some((o) => o.op === 'update')).toBe(false)
  })
  it('no es de grupo → true; una lectura que falla lanza (no se toma por «al día»)', async () => {
    const sinGrupo = fakeSvc((op) => base(op, { tournament_groups: { data: null, error: null } }))
    expect(await tablaDeSiDelMatchAlDia(sinGrupo.svc, 'r1')).toBe(true)
    const falla = fakeSvc((op) => base(op, { tournament_groups: { data: null, error: { message: 'boom' } } }))
    await expect(tablaDeSiDelMatchAlDia(falla.svc, 'r1')).rejects.toBeTruthy()
  })
})

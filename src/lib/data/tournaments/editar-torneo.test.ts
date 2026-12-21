// «Editar torneo»: la fila que se guarda. El hoyo de salida pasa por la regla del motor y el formato va a las dos
// columnas (formato_juego manda en el motor). Lo fijo no viaja y el UPDATE lleva el estado (revisión Fable #1085, P1).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))

import {
  canchaDelTorneoBloqueada, estadosQuePermitenLaEdicion, estructuraDelTorneoBloqueada, filaDeLaEdicion, filaDeLosHoyos,
  inscritosParaLaHojaDeCambios, guardarHoyosDelTorneo, leerTorneoParaEditar, type CandadosDeLaEdicion, type EdicionDelTorneo,
} from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', modo: 'neto', holeCount: 9, hoyoInicio: 10,
  coverImageUrl: null, dateStart: '2026-12-10', totalRounds: 1,
}
const libre: CandadosDeLaEdicion = { estructuraBloqueada: false, canchaBloqueada: false }
const enJuego: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: true }
const abierto: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: false }

beforeEach(() => { mockCapture.mockClear() })

describe('filaDeLaEdicion', () => {
  it('scramble de 9 por el 10 → hoyo_inicio 10, formato en format y formato_juego', () => {
    expect(filaDeLaEdicion(base, libre)).toMatchObject({ hole_count: 9, hoyo_inicio: 10, format: 'scramble', formato_juego: 'scramble' })
  })

  it('un 10 que el motor no juega se guarda como 1', () => {
    expect(filaDeLaEdicion({ ...base, holeCount: 18 }, libre).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, format: 'match_play' }, libre).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, hoyoInicio: null }, libre).hoyo_inicio).toBe(1)
  })

  it('modalidad: escribe modo_juego y NO hcp_pct (neto 85 % → gross → neto recupera su 85 %)', () => {
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', modo: 'gross' }, libre)).toMatchObject({ modo_juego: 'gross' })
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', modo: 'gross' }, libre)).not.toHaveProperty('hcp_pct')
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', modo: 'neto' }, libre)).not.toHaveProperty('hcp_pct')
  })
})

describe('filaDeLaEdicion — lo fijo no viaja (otra pestaña pudo iniciar el torneo)', () => {
  it('torneo en juego: sin format, formato_juego, modo, hoyos ni cancha', () => {
    const fila = filaDeLaEdicion(base, enJuego)
    for (const col of ['format', 'formato_juego', 'modo_juego', 'hcp_pct', 'hole_count', 'hoyo_inicio', 'course_id']) {
      expect(fila).not.toHaveProperty(col)
    }
    expect(fila).toMatchObject({ name: 'Padre-Hijo', date_start: '2026-12-10' })
  })
  it('abierto: viaja la cancha, no la estructura', () => {
    const fila = filaDeLaEdicion(base, abierto)
    expect(fila).toHaveProperty('course_id', 'c1')
    expect(fila).not.toHaveProperty('format')
    expect(fila).not.toHaveProperty('hole_count')
  })
})

describe('filaDeLaEdicion — fecha y lo que no se pisa', () => {
  it('una ronda: date_end se mueve con date_start', () => {
    expect(filaDeLaEdicion({ ...base, dateStart: '2026-12-12' }, libre)).toMatchObject({ date_start: '2026-12-12', date_end: '2026-12-12' })
  })
  it('varias rondas: date_end no se toca', () => {
    expect(filaDeLaEdicion({ ...base, totalRounds: 3 }, libre)).not.toHaveProperty('date_end')
  })
  it('no escribe tees ni use_handicap (tees guarda el modo de asignación del wizard)', () => {
    const fila = filaDeLaEdicion(base, libre)
    expect(fila).not.toHaveProperty('tees')
    expect(fila).not.toHaveProperty('use_handicap')
  })
})

describe('leerTorneoParaEditar', () => {
  const cliente = (resultado: unknown) => {
    const q: Record<string, unknown> = {}
    q.select = () => q
    q.eq = () => q
    q.maybeSingle = async () => resultado
    return { from: () => q } as never
  }
  it('falla la base: null, pero queda registrado (no es «no existe»)', async () => {
    mockCapture.mockClear()
    expect(await leerTorneoParaEditar(cliente({ data: null, error: { message: 'column hoyo_inicio does not exist' } }), 's')).toBeNull()
    expect(mockCapture).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'torneo.editar.leer' }))
  })
  it('no existe: null sin registrar', async () => {
    mockCapture.mockClear()
    expect(await leerTorneoParaEditar(cliente({ data: null, error: null }), 's')).toBeNull()
    expect(mockCapture).not.toHaveBeenCalled()
  })
})

describe('estructuraDelTorneoBloqueada', () => {
  const sin: Array<{ ronda_libre_id: string | null }> = []
  const armada = [{ ronda_libre_id: 'r1' }]
  it('solo el borrador sin golpes deja cambiar formato y hoyos', () => {
    expect(estructuraDelTorneoBloqueada('draft', false, sin)).toBe(false)
    expect(estructuraDelTorneoBloqueada('draft', true, sin)).toBe(true)
    expect(estructuraDelTorneoBloqueada('open', false, sin)).toBe(true)
    expect(estructuraDelTorneoBloqueada('in_progress', false, sin)).toBe(true)
    expect(estructuraDelTorneoBloqueada(null, false, sin)).toBe(false)
  })
  it('la cancha se fija recién al empezar', () => {
    expect(canchaDelTorneoBloqueada('draft', false, sin)).toBe(false)
    expect(canchaDelTorneoBloqueada('open', false, sin)).toBe(false)
    expect(canchaDelTorneoBloqueada('open', true, sin)).toBe(true)
    expect(canchaDelTorneoBloqueada('in_progress', false, sin)).toBe(true)
    expect(canchaDelTorneoBloqueada('closed', false, sin)).toBe(true)
  })
  it('tarjetas armadas por un inicio que falló (también vuelto a borrador): estructura y cancha fijas', () => {
    expect(estructuraDelTorneoBloqueada('draft', false, armada)).toBe(true)
    expect(canchaDelTorneoBloqueada('draft', false, armada)).toBe(true)
    expect(canchaDelTorneoBloqueada('open', false, armada)).toBe(true)
  })
  it('sin poder leer los grupos: fijas (no se arriesga mezclar tarjetas)', () => {
    expect(estructuraDelTorneoBloqueada('draft', false, null)).toBe(true)
    expect(canchaDelTorneoBloqueada('draft', false, null)).toBe(true)
  })
})

describe('filaDeLosHoyos', () => {
  it('un 10 que el formato no juega se guarda como 1', () => {
    expect(filaDeLosHoyos({ holeCount: 9, hoyoInicio: 10, format: 'scramble' })).toEqual({ hole_count: 9, hoyo_inicio: 10 })
    expect(filaDeLosHoyos({ holeCount: 9, hoyoInicio: 10, format: 'match_play' })).toEqual({ hole_count: 9, hoyo_inicio: 1 })
    expect(filaDeLosHoyos({ holeCount: 18, hoyoInicio: 10, format: 'scramble' })).toEqual({ hole_count: 18, hoyo_inicio: 1 })
  })
})

describe('guardarHoyosDelTorneo', () => {
  const cliente = (
    resp: { data: unknown; error: unknown },
    golpes: { count: number | null; error: unknown } = { count: 0, error: null },
    grupos: { data: unknown; error: unknown } = { data: [{ ronda_libre_id: null }], error: null },
  ) => {
    const llamadas: unknown[][] = []
    const q: Record<string, unknown> = {}
    for (const m of ['update', 'eq', 'select']) q[m] = (...a: unknown[]) => { llamadas.push([m, ...a]); return m === 'select' ? Promise.resolve(resp) : q }
    // El conteo de golpes: select(..., head) → eq → la respuesta. Las tarjetas: select → eq → la respuesta.
    const conteo = { select: () => ({ eq: () => Promise.resolve(golpes) }) }
    const tarjetas = { select: () => ({ eq: () => Promise.resolve(grupos) }) }
    return { sb: { from: (tabla: string) => (tabla === 'hole_scores' ? conteo : tabla === 'tournament_groups' ? tarjetas : q) } as never, llamadas }
  }

  it('18→9 con una tarjeta colgada de un inicio que falló: con-tarjetas sin escribir', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, undefined, { data: [{ ronda_libre_id: null }, { ronda_libre_id: 'r1' }], error: null })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 9, hoyoInicio: 1, format: 'stroke_play' })).toBe('con-tarjetas')
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('sin poder leer las tarjetas: rechazado sin escribir (reintentable)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, undefined, { data: null, error: { message: 'x' } })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 9, hoyoInicio: 1, format: 'stroke_play' })).toBe('rechazado')
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('un borrador con golpes anotados no cambia sus hoyos: con-golpes sin escribir', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, { count: 3, error: null })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 9, hoyoInicio: 1, format: 'match_play' })).toBe('con-golpes')
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('sin poder contar los golpes se asume que hay: con-golpes y se reporta', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, { count: null, error: { message: 'x' } })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 9, hoyoInicio: 1, format: 'match_play' })).toBe('con-golpes')
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
    expect(mockCapture).toHaveBeenCalled()
  })

  it('solo escribe en borrador y confirma que tocó la fila', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 9, hoyoInicio: 1, format: 'match_play' })).toBe('ok')
    expect(llamadas).toContainEqual(['update', { hole_count: 9, hoyo_inicio: 1 }])
    expect(llamadas).toContainEqual(['eq', 'status', 'draft'])
  })

  it('un torneo que ya no es borrador no cambia: rechazado', async () => {
    const { sb } = cliente({ data: [], error: null })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 18, hoyoInicio: 1, format: 'match_play' })).toBe('rechazado')
  })

  it('error de la base: rechazado y se reporta', async () => {
    const { sb } = cliente({ data: null, error: { message: 'x' } })
    expect(await guardarHoyosDelTorneo(sb, 't', { holeCount: 18, hoyoInicio: 1, format: 'match_play' })).toBe('rechazado')
    expect(mockCapture).toHaveBeenCalled()
  })
})

describe('filaDeLaEdicion — hándicap de juego (PR 2b)', () => {
  it('viaja solo si el organizador lo cambió; si no, lo guardado no se toca', () => {
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', hcpPct: 85 }, abierto)).toMatchObject({ hcp_pct: 85 })
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', hcpPct: 85 }, enJuego)).toMatchObject({ hcp_pct: 85 })
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play' }, libre)).not.toHaveProperty('hcp_pct')
  })
})

describe('filaDeLaEdicion — primera salida (PR 11b)', () => {
  it('viaja solo si la pantalla la ofrece; null = la de la app', () => {
    expect(filaDeLaEdicion({ ...base, firstTeeTime: '09:30' }, enJuego)).toMatchObject({ first_tee_time: '09:30' })
    expect(filaDeLaEdicion({ ...base, firstTeeTime: null }, enJuego)).toMatchObject({ first_tee_time: null })
    expect(filaDeLaEdicion(base, libre)).not.toHaveProperty('first_tee_time')
  })
})

describe('estadosQuePermitenLaEdicion — el más estricto de lo que viaja', () => {
  it('estructura → borrador; cancha → sin empezar; solo el % → sin empezar; nada fijo → sin guard', () => {
    expect(estadosQuePermitenLaEdicion(libre, true)).toEqual(['draft'])
    expect(estadosQuePermitenLaEdicion(abierto, true)).toEqual(['draft', 'open'])
    expect(estadosQuePermitenLaEdicion(enJuego, true)).toEqual(['draft', 'open'])
    expect(estadosQuePermitenLaEdicion(enJuego)).toBeNull()
  })
})

describe('inscritosParaLaHojaDeCambios', () => {
  const clienteDeCuenta = (r: { count: number | null; error: unknown }) => {
    const filtros: Array<[string, unknown]> = []
    const q = { select: () => q, eq: (c: string, v: unknown) => { filtros.push([c, v]); return q }, then: (ok: (x: unknown) => unknown) => ok(r) }
    return { cliente: { from: () => q } as never, filtros }
  }
  it('cuenta solo los aprobados del torneo', async () => {
    const { cliente, filtros } = clienteDeCuenta({ count: 12, error: null })
    expect(await inscritosParaLaHojaDeCambios(cliente, 't1')).toBe(12)
    expect(filtros).toEqual([['tournament_id', 't1'], ['status', 'approved']])
  })
  it('sin número (count null) no es 0: null', async () => {
    const { cliente } = clienteDeCuenta({ count: null, error: null })
    expect(await inscritosParaLaHojaDeCambios(cliente, 't1')).toBeNull()
  })
  it('si la cuenta falla: null y queda registrado (la hoja se abre igual)', async () => {
    const { cliente } = clienteDeCuenta({ count: null, error: { message: 'x' } })
    expect(await inscritosParaLaHojaDeCambios(cliente, 't1')).toBeNull()
    expect(mockCapture).toHaveBeenCalled()
  })
})

describe('filaDeLaEdicion — puntos Stableford', () => {
  const PROPIA = { albatross_or_better: 10, eagle: 8, birdie: 6, par: 2, bogey: 0, double_or_worse: -1 }
  const st = { ...base, format: 'stableford', hoyoInicio: 1 }

  it('con la estructura abierta y la tabla viajando: se escribe (también null = volver a la oficial)', () => {
    expect(filaDeLaEdicion({ ...st, stablefordPoints: PROPIA }, libre)).toMatchObject({ stableford_points: PROPIA })
    expect(filaDeLaEdicion({ ...st, stablefordPoints: null }, libre)).toMatchObject({ stableford_points: null })
  })

  it('sin viajar (base sin la columna) o con la estructura fija: no se nombra', () => {
    expect(filaDeLaEdicion(st, libre)).not.toHaveProperty('stableford_points')
    expect(filaDeLaEdicion({ ...st, stablefordPoints: PROPIA }, enJuego)).not.toHaveProperty('stableford_points')
  })
})

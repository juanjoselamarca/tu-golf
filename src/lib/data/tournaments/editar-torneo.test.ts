// «Editar torneo»: la fila que se guarda. El hoyo de salida pasa por la regla del motor y el formato va a las dos
// columnas (formato_juego manda en el motor). Lo fijo no viaja y el UPDATE lleva el estado (revisión Fable #1085, P1).
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))
const mockRemapear = vi.fn(async (..._a: unknown[]) => 0)
vi.mock('./remapear-tees-por-cancha', () => ({ remapearTeesPorCambioDeCancha: (...a: unknown[]) => mockRemapear(...a) }))

import {
  canchaDelTorneoBloqueada, estructuraDelTorneoBloqueada, filaDeLaEdicion, filaDeLosHoyos, guardarEdicionDelTorneo,
  guardarHoyosDelTorneo, leerTorneoParaEditar, type CandadosDeLaEdicion, type EdicionDelTorneo,
} from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', modo: 'neto', holeCount: 9, hoyoInicio: 10,
  coverImageUrl: null, dateStart: '2026-12-10', totalRounds: 1,
}
const libre: CandadosDeLaEdicion = { estructuraBloqueada: false, canchaBloqueada: false }
const enJuego: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: true }
const abierto: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: false }

beforeEach(() => { mockCapture.mockClear(); mockRemapear.mockClear() })

describe('filaDeLaEdicion', () => {
  it('scramble de 9 por el 10 → hoyo_inicio 10, formato en format y formato_juego', () => {
    expect(filaDeLaEdicion(base, libre)).toMatchObject({ hole_count: 9, hoyo_inicio: 10, format: 'scramble', formato_juego: 'scramble' })
  })

  it('un 10 que el motor no juega se guarda como 1', () => {
    expect(filaDeLaEdicion({ ...base, holeCount: 18 }, libre).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, format: 'match_play' }, libre).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, hoyoInicio: null }, libre).hoyo_inicio).toBe(1)
  })

  it('modalidad: modo_juego y el % efectivo (gross guarda 100; neto conserva el % del torneo)', () => {
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', modo: 'gross' }, libre, 85)).toMatchObject({ modo_juego: 'gross', hcp_pct: 100 })
    expect(filaDeLaEdicion({ ...base, format: 'stroke_play', modo: 'neto' }, libre, 85)).toMatchObject({ modo_juego: 'neto', hcp_pct: 85 })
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

describe('guardarEdicionDelTorneo — guard de estado en el UPDATE', () => {
  type Resp = { data: unknown; error: unknown }
  const cliente = (resp: Resp, golpes = 0) => {
    const llamadas: unknown[][] = []
    const q: Record<string, unknown> = {}
    for (const m of ['update', 'eq', 'in']) q[m] = (...a: unknown[]) => { llamadas.push([m, ...a]); return q }
    q.select = (...a: unknown[]) => { llamadas.push(['select', ...a]); return Promise.resolve(resp) }
    const cats: Record<string, unknown> = {}
    cats.update = (...a: unknown[]) => { llamadas.push(['categories.update', ...a]); return cats }
    let eqs = 0
    cats.eq = () => (++eqs % 2 === 0 ? Promise.resolve({ error: null }) : cats)
    const conteo = { select: () => ({ eq: () => Promise.resolve({ count: golpes, error: null }) }) }
    const sb = { from: (t: string) => (t === 'hole_scores' ? conteo : t === 'categories' ? cats : q) } as never
    return { sb, llamadas }
  }
  const antes = { format: 'scramble', course_id: 'c1', hcp_pct: 100, total_rounds: 1 }

  it('con la estructura: solo en borrador, con select para saber si tocó la fila', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'ok', teesSinEquivalente: 0 })
    expect(llamadas).toContainEqual(['in', 'status', ['draft']])
    expect(llamadas).toContainEqual(['select', 'id'])
  })

  it('solo la cancha: borrador o abierto', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', base, abierto, antes)
    expect(llamadas).toContainEqual(['in', 'status', ['draft', 'open']])
  })

  it('todo fijo: sin guard de estado (nombre, fecha y portada se editan siempre)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', base, enJuego, antes)
    expect(llamadas.some((l) => l[0] === 'in')).toBe(false)
  })

  it('0 filas = el torneo cambió de estado (antes era un éxito mudo)', async () => {
    const { sb } = cliente({ data: [], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'cambio-de-estado' })
  })

  it('error de la base: rechazado y se reporta', async () => {
    const { sb } = cliente({ data: null, error: { message: 'x' } })
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'rechazado' })
    expect(mockCapture).toHaveBeenCalled()
  })

  it('borrador con golpes: no escribe la estructura', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null }, 4)
    expect(await guardarEdicionDelTorneo(sb, 't', base, libre, antes)).toEqual({ estado: 'con-golpes' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('un formato de otra estructura se rechaza (scramble → stroke play)', async () => {
    const { sb, llamadas } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, format: 'stroke_play' }, libre, antes)).toEqual({ estado: 'formato-invalido' })
    expect(llamadas.some((l) => l[0] === 'update')).toBe(false)
  })

  it('cancha nueva: remapea los tees y devuelve cuántos quedaron sin tee', async () => {
    mockRemapear.mockResolvedValueOnce(2)
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, courseId: 'c2' }, abierto, antes)).toEqual({ estado: 'ok', teesSinEquivalente: 2 })
    expect(mockRemapear).toHaveBeenCalledWith(sb, 't', 'c2')
  })

  it('misma cancha: no se tocan los tees', async () => {
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(sb, 't', base, abierto, antes)
    expect(mockRemapear).not.toHaveBeenCalled()
  })

  it('no se pudieron revisar los tees: se guarda igual, se reporta y se avisa (null)', async () => {
    mockRemapear.mockRejectedValueOnce(new Error('x'))
    const { sb } = cliente({ data: [{ id: 't' }], error: null })
    expect(await guardarEdicionDelTorneo(sb, 't', { ...base, courseId: 'c2' }, abierto, antes)).toEqual({ estado: 'ok', teesSinEquivalente: null })
    expect(mockCapture).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ context: 'torneo.editar.tees' }))
  })

  it('copa en borrador: renombra los equipos; en un torneo que no es copa, no', async () => {
    const copa = { ...antes, format: 'match_play' }
    const equipos = [{ id: 'k1', name: 'Juniors' }]
    const a = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(a.sb, 't', { ...base, format: 'match_play', equipos }, libre, copa)
    expect(a.llamadas).toContainEqual(['categories.update', { name: 'Juniors' }])
    const b = cliente({ data: [{ id: 't' }], error: null })
    await guardarEdicionDelTorneo(b.sb, 't', { ...base, equipos }, libre, antes)
    expect(b.llamadas.some((l) => l[0] === 'categories.update')).toBe(false)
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
  it('solo el borrador sin golpes deja cambiar formato y hoyos', () => {
    expect(estructuraDelTorneoBloqueada('draft')).toBe(false)
    expect(estructuraDelTorneoBloqueada('draft', true)).toBe(true)
    expect(estructuraDelTorneoBloqueada('open')).toBe(true)
    expect(estructuraDelTorneoBloqueada('in_progress')).toBe(true)
    expect(estructuraDelTorneoBloqueada(null)).toBe(false)
  })
  it('la cancha se fija recién al empezar', () => {
    expect(canchaDelTorneoBloqueada('draft')).toBe(false)
    expect(canchaDelTorneoBloqueada('open')).toBe(false)
    expect(canchaDelTorneoBloqueada('open', true)).toBe(true)
    expect(canchaDelTorneoBloqueada('in_progress')).toBe(true)
    expect(canchaDelTorneoBloqueada('closed')).toBe(true)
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
  const cliente = (resp: { data: unknown; error: unknown }, golpes: { count: number | null; error: unknown } = { count: 0, error: null }) => {
    const llamadas: unknown[][] = []
    const q: Record<string, unknown> = {}
    for (const m of ['update', 'eq', 'select']) q[m] = (...a: unknown[]) => { llamadas.push([m, ...a]); return m === 'select' ? Promise.resolve(resp) : q }
    // El conteo de golpes: select(..., head) → eq → la respuesta.
    const conteo = { select: () => ({ eq: () => Promise.resolve(golpes) }) }
    return { sb: { from: (tabla: string) => (tabla === 'hole_scores' ? conteo : q) } as never, llamadas }
  }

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

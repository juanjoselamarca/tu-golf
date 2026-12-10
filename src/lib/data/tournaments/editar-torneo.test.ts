// «Editar torneo»: la fila que se guarda. El hoyo de salida pasa por la regla del motor y el formato va a las dos
// columnas (formato_juego manda en el motor).
import { describe, it, expect, vi } from 'vitest'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))

import { estructuraDelTorneoBloqueada, filaDeLaEdicion, filaDeLosHoyos, guardarHoyosDelTorneo, leerTorneoParaEditar, type EdicionDelTorneo } from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', holeCount: 9, hoyoInicio: 10,
  coverImageUrl: null, dateStart: '2026-12-10', totalRounds: 1,
}

describe('filaDeLaEdicion', () => {
  it('scramble de 9 por el 10 → hoyo_inicio 10, formato en format y formato_juego', () => {
    expect(filaDeLaEdicion(base)).toMatchObject({ hole_count: 9, hoyo_inicio: 10, format: 'scramble', formato_juego: 'scramble' })
  })

  it('un 10 que el motor no juega se guarda como 1', () => {
    expect(filaDeLaEdicion({ ...base, holeCount: 18 }).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, format: 'match_play' }).hoyo_inicio).toBe(1)
    expect(filaDeLaEdicion({ ...base, hoyoInicio: null }).hoyo_inicio).toBe(1)
  })
})

describe('filaDeLaEdicion — fecha y lo que no se pisa', () => {
  it('una ronda: date_end se mueve con date_start', () => {
    expect(filaDeLaEdicion({ ...base, dateStart: '2026-12-12' })).toMatchObject({ date_start: '2026-12-12', date_end: '2026-12-12' })
  })
  it('varias rondas: date_end no se toca', () => {
    expect(filaDeLaEdicion({ ...base, totalRounds: 3 })).not.toHaveProperty('date_end')
  })
  it('no escribe tees ni use_handicap (tees guarda el modo de asignación del wizard)', () => {
    const fila = filaDeLaEdicion(base)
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
  it('solo el borrador sin golpes deja cambiar formato y hoyos', () => {
    expect(estructuraDelTorneoBloqueada('draft')).toBe(false)
    expect(estructuraDelTorneoBloqueada('draft', true)).toBe(true)
    expect(estructuraDelTorneoBloqueada('open')).toBe(true)
    expect(estructuraDelTorneoBloqueada('in_progress')).toBe(true)
    expect(estructuraDelTorneoBloqueada(null)).toBe(false)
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

// Guardado de «Editar torneo» (revisión Fable #1085, P1): lo fijo no viaja, el UPDATE lleva el estado y 0 filas es
// «cambió de estado», nunca un éxito mudo. Con la cancha nueva, los tees de los inscritos se remapean.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))
const mockRemapear = vi.fn(async (..._a: unknown[]) => 0)
vi.mock('./remapear-tees-por-cancha', () => ({ remapearTeesPorCambioDeCancha: (...a: unknown[]) => mockRemapear(...a) }))

import { guardarEdicionDelTorneo } from './guardar-edicion-del-torneo'
import type { CandadosDeLaEdicion, EdicionDelTorneo } from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', modo: 'neto', holeCount: 9, hoyoInicio: 10,
  coverImageUrl: null, dateStart: '2026-12-10', totalRounds: 1,
}
const libre: CandadosDeLaEdicion = { estructuraBloqueada: false, canchaBloqueada: false }
const enJuego: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: true }
const abierto: CandadosDeLaEdicion = { estructuraBloqueada: true, canchaBloqueada: false }

beforeEach(() => { mockCapture.mockClear(); mockRemapear.mockClear() })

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

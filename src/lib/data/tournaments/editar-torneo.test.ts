// «Editar torneo»: la fila que se guarda. El hoyo de salida pasa por la regla del motor y el formato va a las dos
// columnas (formato_juego manda en el motor).
import { describe, it, expect, vi } from 'vitest'

const mockCapture = vi.fn()
vi.mock('@/lib/error-tracking', () => ({ captureError: (...a: unknown[]) => mockCapture(...a) }))

import { filaDeLaEdicion, leerTorneoParaEditar, type EdicionDelTorneo } from './editar-torneo'

const base: EdicionDelTorneo = {
  name: 'Padre-Hijo', courseId: 'c1', format: 'scramble', holeCount: 9, hoyoInicio: 10, tees: 'blanco',
  useHandicap: true, coverImageUrl: null, dateStart: '2026-12-10',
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

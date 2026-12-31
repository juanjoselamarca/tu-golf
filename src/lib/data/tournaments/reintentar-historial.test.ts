import { describe, it, expect, vi, beforeEach } from 'vitest'

const start = vi.hoisted(() => vi.fn())
const after = vi.hoisted(() => vi.fn((f: () => unknown) => { void f() }))
vi.mock('workflow/api', () => ({ start }))
vi.mock('next/server', () => ({ after }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => undefined) }))
vi.mock('./historial-del-cierre', () => ({ historialDeLaTarjeta: vi.fn(), guardarTarjeta: vi.fn(async () => undefined) }))

import { captureError } from '@/lib/error-tracking'
import { guardarTarjeta, historialDeLaTarjeta } from './historial-del-cierre'
import { reintentarHistorialDeLaTarjeta } from './reintentar-historial'

beforeEach(() => { vi.clearAllMocks() })

describe('reintentarHistorialDeLaTarjeta', () => {
  it('lo deja en el workflow durable', async () => {
    start.mockResolvedValue({})
    await reintentarHistorialDeLaTarjeta('r1')
    expect(start).toHaveBeenCalledWith(historialDeLaTarjeta, ['r1'])
    expect(guardarTarjeta).not.toHaveBeenCalled()
  })

  it('si el workflow no arranca, lo reporta y guarda después de responder, sin lanzar', async () => {
    start.mockRejectedValue(new Error('sin workflow'))
    await expect(reintentarHistorialDeLaTarjeta('r1')).resolves.toBeUndefined()
    expect(captureError).toHaveBeenCalled()
    expect(guardarTarjeta).toHaveBeenCalledWith('r1')
  })
})

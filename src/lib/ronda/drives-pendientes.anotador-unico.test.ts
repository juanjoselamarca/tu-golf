/**
 * Drives en una tarjeta de torneo con un anotador (migración 20261201100000): viajan con el turno vigente que conoce el
 * teléfono, y el P0003 `tarjeta_de_otro_anotador` (desactivado o ajeno: un drive no se captura) sale de la cola sin
 * reintentarse ni trabar los que siguen.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import type { PostgrestError } from '@supabase/supabase-js'
import { drivesPendientes, marcarDriveConRespaldo, reenviarDrivesPendientes } from './drives-pendientes'
import { recordarTurnoDelAnotador } from './score-storage'
import { TARJETA_DE_OTRO_ANOTADOR_DETAIL } from '@/lib/data/ronda-libre-cierre'
import type { RondaLibreWriteClient } from '@/lib/data/ronda-libre-scores'

const COD = 'DRVTUR'

function cliente(rechazar: () => boolean) {
  const llamadas: Record<string, unknown>[] = []
  const c: RondaLibreWriteClient = {
    rpc: (_fn, args) => {
      llamadas.push(args)
      if (rechazar()) {
        return Promise.resolve({ data: null, error: { code: 'P0003', details: TARJETA_DE_OTRO_ANOTADOR_DETAIL, message: 'RONDA_FORBIDDEN' } as PostgrestError })
      }
      return Promise.resolve({ data: { [String(args.p_hoyo)]: args.p_jugador }, error: null })
    },
  }
  return { c, llamadas }
}

beforeEach(() => {
  localStorage.clear()
  recordarTurnoDelAnotador(COD, null)
})

describe('drives con un anotador', () => {
  it('ronda libre: sin p_turno', async () => {
    const { c, llamadas } = cliente(() => false)
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 1, jugador: 0 })
    expect(llamadas[0]).not.toHaveProperty('p_turno')
  })

  it('tarjeta de torneo: viaja el turno vigente', async () => {
    recordarTurnoDelAnotador(COD, 2)
    const { c, llamadas } = cliente(() => false)
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 1, jugador: 0 })
    expect(llamadas[0].p_turno).toBe(2)
  })

  it('P0003 tarjeta_de_otro_anotador: definitivo, sale de la cola y no traba los demás', async () => {
    recordarTurnoDelAnotador(COD, 0)
    const { c, llamadas } = cliente(() => true)
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 1, jugador: 0 })
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 2, jugador: 1 })
    expect(drivesPendientes(COD)).toEqual([])
    const r = await reenviarDrivesPendientes(c, COD)
    expect(r.pendientes).toBe(0)
    // No se reintentó nada: dos envíos, uno por drive.
    expect(llamadas).toHaveLength(2)
  })

  it('A→B→A: un drive que quedó en cola sin señal no se reenvía con el turno nuevo: la cola de otro turno se vacía sin mandar', async () => {
    recordarTurnoDelAnotador(COD, 0)
    let sinSenal = true
    const llamadas: Record<string, unknown>[] = []
    const c: RondaLibreWriteClient = {
      rpc: (_fn, args) => {
        llamadas.push(args)
        if (sinSenal) return Promise.resolve({ data: null, error: { code: '', message: 'sin red' } as PostgrestError })
        return Promise.resolve({ data: {}, error: null })
      },
    }
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 3, jugador: 0 })
    expect(drivesPendientes(COD)).toHaveLength(1)
    // La tarjeta pasó a B y volvió a A: turno 2.
    recordarTurnoDelAnotador(COD, 2)
    sinSenal = false
    const r = await reenviarDrivesPendientes(c, COD)
    // Solo el primer intento (sin señal): el reenvío no manda nada, ni con el turno viejo (rebotaría P0003) ni con el nuevo.
    expect(llamadas).toHaveLength(1)
    expect(r).toEqual({ confirmados: [], rechazados: [], pendientes: 0 })
    expect(drivesPendientes(COD)).toEqual([])
  })

  it('cola del mismo turno con que se anota (pantalla sin repintar) que rebota P0003: sale de la cola marcada como de otro anotador', async () => {
    recordarTurnoDelAnotador(COD, 0)
    let sinSenal = true
    const c: RondaLibreWriteClient = {
      rpc: () => Promise.resolve(sinSenal
        ? { data: null, error: { code: '', message: 'sin red' } as PostgrestError }
        : { data: null, error: { code: 'P0003', details: TARJETA_DE_OTRO_ANOTADOR_DETAIL, message: 'RONDA_FORBIDDEN' } as PostgrestError }),
    }
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 3, jugador: 0 })
    sinSenal = false
    const r = await reenviarDrivesPendientes(c, COD)
    expect(r.rechazados).toEqual([expect.objectContaining({ code: 'P0003', deOtroAnotador: true })])
    expect(drivesPendientes(COD)).toEqual([])
  })

  it('sube el turno con drives en cola: se descartan y el drive nuevo viaja con el turno vigente', async () => {
    recordarTurnoDelAnotador(COD, 0)
    const llamadas: Record<string, unknown>[] = []
    let sinSenal = true
    const c: RondaLibreWriteClient = {
      rpc: (_fn, args) => {
        llamadas.push(args)
        if (sinSenal) return Promise.resolve({ data: null, error: { code: '', message: 'sin red' } as PostgrestError })
        return Promise.resolve({ data: {}, error: null })
      },
    }
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 3, jugador: 0 })
    recordarTurnoDelAnotador(COD, 2)
    sinSenal = false
    await marcarDriveConRespaldo(c, COD, { equipoId: 'e1', hoyo: 4, jugador: 1 })
    const enviados = llamadas.filter(a => a.p_hoyo === 4)
    expect(enviados[0]?.p_turno).toBe(2)
    // El drive viejo (hoyo 3) no se mandó con el turno nuevo: se descartó.
    expect(llamadas.filter(a => a.p_hoyo === 3)).toHaveLength(1)
    expect(drivesPendientes(COD)).toEqual([])
  })
})

/**
 * Tarjeta de torneo con un anotador (migración 20261201100000): el teléfono manda `p_turno` solo si lo conoce, el
 * centinela `{"anotador_desactivado": true}` vuelve como error sintético (no es un guardado ni avisa a los
 * seguidores) y los dos rechazos por otro anotador son definitivos y nunca de sesión.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'test-vapid-key')
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn(async () => {}) }))

import {
  saveRondaLibreScores, saveRondaEquiposScores, marcarDriveEquipo, esCentinelaDeAnotadorDesactivado, type RondaLibreWriteClient,
} from './ronda-libre-scores'
import {
  ANOTADOR_DESACTIVADO_DETAIL, TARJETA_DE_OTRO_ANOTADOR_DETAIL, esNoReintentable, esRechazoDeAnotadorDesactivado,
  esRechazoDeTarjetaAjena, esRechazoPorOtroAnotador, esRechazoQueDescarta, rechazoQuePuedeSerSesion, esRechazoDeEquipoAjeno,
  esRechazoDefinitivoDeTimba,
} from './ronda-libre-cierre'

const fetchMock = vi.fn(async () => ({ ok: true }))
const rpc = vi.fn(async () => ({ data: null as unknown, error: null }))
const supabase = { rpc } as unknown as RondaLibreWriteClient
const argsDe = (i = 0) => (rpc.mock.calls[i] as unknown as [string, Record<string, unknown>])[1]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  sessionStorage.clear()
  fetchMock.mockClear(); rpc.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('p_turno', () => {
  it('sin turno no viaja (ronda libre: la llamada de siempre, con el DEFAULT NULL del servidor)', async () => {
    await saveRondaLibreScores(supabase, { codigo: 'T1', jugadorId: 'j1', delta: { 1: 4 } })
    expect(argsDe()).not.toHaveProperty('p_turno')
    await saveRondaEquiposScores(supabase, { codigo: 'T1', equipoId: 'e1', delta: { 1: 4 } })
    expect(argsDe(1)).not.toHaveProperty('p_turno')
    await marcarDriveEquipo(supabase, { codigo: 'T1', equipoId: 'e1', hoyo: 1, jugador: 0 })
    expect(argsDe(2)).not.toHaveProperty('p_turno')
  })

  it('con turno (incluido 0) viaja como p_turno en golpes, equipos y drives', async () => {
    await saveRondaLibreScores(supabase, { codigo: 'T1', jugadorId: 'j1', delta: { 1: 4 }, turno: 0 })
    expect(argsDe().p_turno).toBe(0)
    await saveRondaEquiposScores(supabase, { codigo: 'T1', equipoId: 'e1', delta: { 1: 4 }, turno: 3 })
    expect(argsDe(1).p_turno).toBe(3)
    await marcarDriveEquipo(supabase, { codigo: 'T1', equipoId: 'e1', hoyo: 1, jugador: 0, turno: 2 })
    expect(argsDe(2).p_turno).toBe(2)
  })
})

describe('centinela {"anotador_desactivado": true}', () => {
  it('golpes: error sintético P0003 anotador_desactivado y sin aviso a los seguidores', async () => {
    rpc.mockResolvedValueOnce({ data: { anotador_desactivado: true }, error: null })
    const r = await saveRondaLibreScores(supabase, { codigo: 'T2', jugadorId: 'j1', delta: { 1: 4 }, turno: 1 })
    await vi.advanceTimersByTimeAsync(0)
    expect(r.error?.code).toBe('P0003')
    expect(r.error?.details).toBe(ANOTADOR_DESACTIVADO_DETAIL)
    expect(esRechazoDeAnotadorDesactivado(r.error)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('equipos: igual', async () => {
    rpc.mockResolvedValueOnce({ data: { anotador_desactivado: true }, error: null })
    const r = await saveRondaEquiposScores(supabase, { codigo: 'T2', equipoId: 'e1', delta: { 1: 4 } })
    expect(esRechazoDeAnotadorDesactivado(r.error)).toBe(true)
  })

  it('una respuesta normal (las claves de hoyo) sigue siendo un guardado', async () => {
    rpc.mockResolvedValueOnce({ data: { 1: 4, 2: 5 }, error: null })
    const r = await saveRondaLibreScores(supabase, { codigo: 'T2', jugadorId: 'j1', delta: { 1: 4 } })
    expect(r.error).toBeNull()
    expect(esCentinelaDeAnotadorDesactivado({ 1: 4 })).toBe(false)
    expect(esCentinelaDeAnotadorDesactivado(null)).toBe(false)
    expect(esCentinelaDeAnotadorDesactivado({ anotador_desactivado: false })).toBe(false)
    expect(esCentinelaDeAnotadorDesactivado({ anotador_desactivado: true })).toBe(true)
  })
})

describe('rechazos por otro anotador', () => {
  const desactivado = { code: 'P0003', details: ANOTADOR_DESACTIVADO_DETAIL }
  const ajena = { code: 'P0003', details: TARJETA_DE_OTRO_ANOTADOR_DETAIL }

  it('los DETAIL son los de la migración', () => {
    expect(ANOTADOR_DESACTIVADO_DETAIL).toBe('anotador_desactivado')
    expect(TARJETA_DE_OTRO_ANOTADOR_DETAIL).toBe('tarjeta_de_otro_anotador')
  })

  it('definitivos; el centinela nunca es sesión perdida, la tarjeta ajena puede serlo (auth.uid() NULL)', () => {
    expect(rechazoQuePuedeSerSesion(desactivado)).toBe(false)
    expect(rechazoQuePuedeSerSesion(ajena)).toBe(true)
    for (const e of [desactivado, ajena]) {
      expect(esRechazoPorOtroAnotador(e)).toBe(true)
      expect(esNoReintentable(e)).toBe(true)
      expect(esRechazoQueDescarta(e)).toBe(true)
      // Cola de drives: sale de la cola (no traba el envío en serie).
      expect(esRechazoDefinitivoDeTimba(e)).toBe(true)
    }
  })

  it('predicados sin solapes', () => {
    expect(esRechazoDeAnotadorDesactivado(ajena)).toBe(false)
    expect(esRechazoDeTarjetaAjena(desactivado)).toBe(false)
    expect(esRechazoDeTarjetaAjena(ajena)).toBe(true)
    expect(esRechazoDeEquipoAjeno(ajena)).toBe(false)
    expect(esRechazoPorOtroAnotador({ code: 'P0003', details: 'sin sesión' })).toBe(false)
    expect(esRechazoPorOtroAnotador({ code: '42501', details: TARJETA_DE_OTRO_ANOTADOR_DETAIL })).toBe(false)
    expect(rechazoQuePuedeSerSesion({ code: 'P0003', details: 'sin sesión' })).toBe(true)
  })
})

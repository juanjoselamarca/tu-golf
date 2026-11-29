/**
 * Hándicap del equipo de club escrito en la ronda (plan docs/plans/2026-11-28-hcp-equipo-de-club-despues.md, PR-B).
 */
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { useHandicapDeEquipo, avisoFaltaHandicapDeOtro } from '@/app/ronda-libre/[codigo]/score-grupo/hooks/useHandicapDeEquipo'
import type { ResultadoHandicapDeEquipo } from '@/lib/data/ronda-libre-anotador'
import type { EquipoDelScorer } from '@/lib/data/ronda-libre-scorer'

vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
vi.mock('@/lib/ronda/helpers', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/ronda/helpers')>()), haptic: vi.fn() }))
const servidor = { respuesta: { estado: 'ok', handicap: 12 } as ResultadoHandicapDeEquipo, llamadas: [] as unknown[][] }
vi.mock('@/lib/data/ronda-libre-anotador', () => ({
  escribirHandicapDeEquipo: async (...a: unknown[]) => { servidor.llamadas.push(a.slice(1)); return servidor.respuesta },
}))

const CREADOR = 'u-creador'
const ronda = { id: 'r1', codigo: 'ABC', holes: 18, modo_juego: 'neto', formato_juego: 'scramble', admin_mode: false, creador_id: CREADOR }
const eq = (id: string, nombre: string, anotador: string | null, handicap: number | null): EquipoDelScorer => ({
  id, nombre, handicap_equipo: handicap, handicap_equipo_juego: handicap, handicap_origen: 'club', scores: {},
  jugadorIds: [], jugadorNombres: [], anotador_user_id: anotador, anotador_nombre: null, terminado_at: null,
})
const recargar = vi.fn(async () => {})

function montar(iniciales: EquipoDelScorer[], opts: { userId?: string; ronda?: object } = {}) {
  return renderHook(() => {
    const [equipos, setEquipos] = useState(iniciales)
    const h = useHandicapDeEquipo({
      ronda: (opts.ronda ?? ronda) as never, codigo: 'ABC', authUserId: opts.userId ?? CREADOR, setTeamEquipos: setEquipos, recargar,
    })
    return { h, equipos }
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  servidor.respuesta = { estado: 'ok', handicap: 12 }
  servidor.llamadas = []
})

describe('useHandicapDeEquipo', () => {
  it('guardar escribe el número en las dos columnas del equipo y cierra la hoja', async () => {
    const { result } = montar([eq('e1', 'Los Tigres', CREADOR, null)])
    act(() => result.current.h.abrir(result.current.equipos[0]))
    act(() => result.current.h.setTexto('12'))
    expect(result.current.h.listo).toBe(true)
    await act(async () => { await result.current.h.guardar() })
    expect(servidor.llamadas).toEqual([['ABC', 'e1', 12]])
    expect(result.current.equipos[0]).toMatchObject({ handicap_equipo: 12, handicap_equipo_juego: 12 })
    expect(result.current.h.equipo).toBeNull()
    // Relee después de escribir: un poll que salió antes no deja el número viejo en pantalla (corregir 9 → 12).
    expect(recargar).toHaveBeenCalledTimes(1)
  })

  it('fuera de rango o decimal: avisa y no guarda; vacío no es error, pero tampoco guarda', async () => {
    const { result } = montar([eq('e1', 'Los Tigres', CREADOR, null)])
    act(() => result.current.h.abrir(result.current.equipos[0]))
    expect(result.current.h.error).toBeNull()
    expect(result.current.h.listo).toBe(false)
    act(() => result.current.h.setTexto('37'))
    expect(result.current.h.error).toBe('Va de 0 a 36, sin decimales.')
    act(() => result.current.h.setTexto('8,5'))
    expect(result.current.h.error).toBe('Va de 0 a 36, sin decimales.')
    await act(async () => { await result.current.h.guardar() })
    expect(servidor.llamadas).toEqual([])
  })

  it('9 hoyos: el tope es 18 (no se parte el número del club)', () => {
    const { result } = montar([eq('e1', 'Los Tigres', CREADOR, null)], { ronda: { ...ronda, holes: 9 } })
    act(() => result.current.h.abrir(result.current.equipos[0]))
    act(() => result.current.h.setTexto('19'))
    expect(result.current.h.error).toBe('Va de 0 a 18, sin decimales.')
    act(() => result.current.h.setTexto('18'))
    expect(result.current.h.listo).toBe(true)
  })

  it('sin señal: la hoja queda abierta con el número y el aviso, para reintentar', async () => {
    servidor.respuesta = { estado: 'error', motivo: 'sin_respuesta', mensaje: 'Sin conexión. Prueba de nuevo.' }
    const { result } = montar([eq('e1', 'Los Tigres', CREADOR, null)])
    act(() => result.current.h.abrir(result.current.equipos[0]))
    act(() => result.current.h.setTexto('12'))
    await act(async () => { await result.current.h.guardar() })
    expect(result.current.h.equipo?.id).toBe('e1')
    expect(result.current.h.texto).toBe('12')
    expect(result.current.h.error).toBe('Sin conexión. Prueba de nuevo.')
    expect(result.current.equipos[0].handicap_equipo).toBeNull()
    // Sin señal no se relee: la hoja sigue abierta con el número para reintentar.
    expect(recargar).not.toHaveBeenCalled()
  })

  it('pedirSiFalta: abre la hoja del primero que este celular escribe, con motivo «falta»', () => {
    const { result } = montar([eq('e1', 'Los Tigres', 'u-otro', null), eq('e2', 'Los Pumas', CREADOR, null)])
    let falta = false
    act(() => { falta = result.current.h.pedirSiFalta(result.current.equipos) })
    expect(falta).toBe(true)
    expect(result.current.h.equipo?.id).toBe('e2')
    expect(result.current.h.motivo).toBe('falta')
  })

  it('pedirSiFalta: si lo escribe otro celular, avisa quién y no abre nada', () => {
    const { result } = montar([eq('e1', 'Los Tigres', 'u-otro', null)])
    act(() => { result.current.h.pedirSiFalta(result.current.equipos) })
    expect(result.current.h.equipo).toBeNull()
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: avisoFaltaHandicapDeOtro('Los Tigres') }))
    expect(avisoFaltaHandicapDeOtro('Los Tigres')).toBe('Falta el hándicap de Los Tigres: lo escribe quien lo anota.')
  })

  it('pedirSiFalta: con todos los hándicaps, o en gross, no frena', () => {
    const { result } = montar([eq('e1', 'Los Tigres', CREADOR, 0)])
    expect(result.current.h.pedirSiFalta(result.current.equipos)).toBe(false)
    const gross = montar([eq('e1', 'Los Tigres', CREADOR, null)], { ronda: { ...ronda, modo_juego: 'gross' } })
    expect(gross.result.current.h.pedirSiFalta(gross.result.current.equipos)).toBe(false)
  })
})

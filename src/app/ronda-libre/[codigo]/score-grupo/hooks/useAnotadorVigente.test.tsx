/**
 * `useAnotadorVigente` + `TarjetaEnOtroTelefono`: el scorer sondea quién anota la tarjeta de torneo (20 s, sin
 * Realtime), recuerda el turno, y cuando la pasaron a otro teléfono primero entrega lo pendiente y después lo dice.
 */
import { renderHook, act, render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useAnotadorVigente, turnoConQueSeAnota, AVISO_TARDIOS_AL_VOLVER, entregaDeLaTarjeta, SONDEO_ANOTADOR_MS, NOMBRE_OTRO_ANOTADOR } from './useAnotadorVigente'
import { TarjetaEnOtroTelefono } from '../components/TarjetaEnOtroTelefono'
import {
  apartarRechazados, entregoTardios, marcarEntregaTardia, marcarPendientes, confirmarPendientes, recordarTurnoDelAnotador, turnoDelAnotador,
  turnoDeLaCola,
} from '@/lib/ronda/score-storage'
import { leerAnotadorVigente } from '@/lib/data/anotador-de-tarjeta'

const leer = vi.fn()
const leerPerfiles = vi.fn(async () => new Map<string, string>())
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/data/anotador-de-tarjeta', async (orig) => ({
  ...(await orig<typeof import('@/lib/data/anotador-de-tarjeta')>()),
  leerAnotadorVigente: (...a: unknown[]) => leer(...a),
}))
const addToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ addToast: (...a: unknown[]) => addToast(...a) }))
vi.mock('@/lib/data/nombres-de-perfil-lectura', () => ({ leerNombresDePerfilCon: (...a: unknown[]) => leerPerfiles(...(a as [])) }))

const COD = 'TV1'
const A = 'u-a'
const B = 'u-b'
const ronda = (extra: Record<string, unknown> = {}) => ({
  id: 'r1', codigo: COD, formato_juego: 'stroke_play', admin_mode: true, admin_user_id: A, creador_id: 'u-org',
  anotador_turno: 0, anotadores_previos: [], grupos_de_torneo: [{ id: 'g1' }],
  ronda_libre_jugadores: [{ id: 'p1', nombre: 'Ana', user_id: A }, { id: 'p2', nombre: 'Beto', user_id: B }],
  ...extra,
}) as never

const vigente = (extra: Record<string, unknown> = {}) => ({ admin_mode: true, admin_user_id: A, anotador_turno: 0, anotadores_previos: [], ...extra })
const pasadaABeto = vigente({ admin_user_id: B, anotador_turno: 1, anotadores_previos: [A] })

function montar(r = ronda(), userId: string | null = A) {
  return renderHook(({ r: rr }) => useAnotadorVigente({ ronda: rr, codigo: COD, userId }), { initialProps: { r } })
}
const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  leer.mockReset()
  leer.mockResolvedValue(vigente())
  leerPerfiles.mockClear()
  addToast.mockClear()
  recordarTurnoDelAnotador(COD, null)
})
afterEach(() => { vi.useRealTimers(); recordarTurnoDelAnotador(COD, null) })

describe('useAnotadorVigente', () => {
  it('el sondeo trae el sello de tardíos usados (`selloTardios`); en ronda libre, null', async () => {
    leer.mockResolvedValue(vigente({ tardios_usados_at: null }))
    const { result } = montar()
    await flush()
    expect(result.current.selloTardios).toBeNull()
    leer.mockResolvedValue(vigente({ tardios_usados_at: '2026-12-04T15:00:00+00:00' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(SONDEO_ANOTADOR_MS) })
    expect(result.current.selloTardios).toBe('2026-12-04T15:00:00+00:00')
    const libre = montar(ronda({ grupos_de_torneo: [] }))
    await flush()
    expect(libre.result.current.selloTardios).toBeNull()
  })

  it('ronda libre (sin grupo de torneo): no sondea, no recuerda turno y anota', async () => {
    const { result } = montar(ronda({ grupos_de_torneo: [] }))
    await flush()
    await act(async () => { await vi.advanceTimersByTimeAsync(SONDEO_ANOTADOR_MS * 2) })
    expect(leer).not.toHaveBeenCalled()
    expect(turnoDelAnotador(COD)).toBeNull()
    expect(result.current.estado).toBe('anota')
  })

  it('tarjeta de torneo: lee al abrir y cada 20 s, y recuerda el turno', async () => {
    leer.mockResolvedValue(vigente({ anotador_turno: 2 }))
    const { result } = montar(ronda({ anotador_turno: 2 }))
    await flush()
    expect(leer).toHaveBeenCalledTimes(1)
    expect(turnoDelAnotador(COD)).toBe(2)
    await act(async () => { await vi.advanceTimersByTimeAsync(SONDEO_ANOTADOR_MS) })
    expect(leer).toHaveBeenCalledTimes(2)
    expect(result.current.estado).toBe('anota')
  })

  it('expone el turno vigente (el más alto entre la ronda y el sondeo) y null fuera de una tarjeta de torneo', async () => {
    leer.mockResolvedValue(vigente({ anotador_turno: 3 }))
    const { result } = montar(ronda({ anotador_turno: 1 }))
    await flush()
    expect(result.current.turno).toBe(3)
    const libre = montar(ronda({ grupos_de_torneo: [] }))
    expect(libre.result.current.turno).toBeNull()
  })

  it('golpes apartados en el teléfono (tarjeta ajena): `apartados` para que la pantalla avise al organizador', async () => {
    leer.mockResolvedValue(pasadaABeto)
    apartarRechazados(COD, 'p1', { 1: 4 })
    const { result } = montar()
    await flush()
    expect(result.current.estado).toBe('desactivado')
    expect(result.current.apartados).toBe(true)
  })

  it('la pasaron a otro teléfono sin nada pendiente: desactivado, con el nombre del nuevo anotador', async () => {
    leer.mockResolvedValue(pasadaABeto)
    const { result } = montar()
    await flush()
    expect(result.current.estado).toBe('desactivado')
    expect(result.current.nombre).toBe('Beto')
    expect(result.current.entrego).toBe(false)
    expect(turnoDelAnotador(COD)).toBe(1)
  })

  it('con golpes en la cola: primero entrega; vaciada la cola, desactivado y avisa la entrega tardía', async () => {
    recordarTurnoDelAnotador(COD, 0)
    marcarPendientes(COD, 'p1', { 3: 5 })
    leer.mockResolvedValue(pasadaABeto)
    const { result } = montar()
    await flush()
    expect(result.current.estado).toBe('entregando')
    // El guardado los entregó (el servidor los guardó como tardíos).
    confirmarPendientes(COD, 'p1', { 3: 5 })
    marcarEntregaTardia(COD)
    await act(async () => { result.current.releer(); await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.estado).toBe('desactivado')
    expect(result.current.entrego).toBe(true)
  })

  it('sin respuesta del servidor: conserva lo que sabía (no saca al anotador)', async () => {
    leer.mockResolvedValue(null)
    const { result } = montar()
    await flush()
    expect(result.current.estado).toBe('anota')
  })

  it('una lectura vieja no pisa una ronda recargada con un turno más nuevo', async () => {
    leer.mockResolvedValue(vigente({ anotador_turno: 0 }))
    const { result, rerender } = montar()
    await flush()
    rerender({ r: ronda({ admin_user_id: B, anotador_turno: 1, anotadores_previos: [A] }) })
    expect(result.current.estado).toBe('desactivado')
    await flush()
    expect(turnoDelAnotador(COD)).toBe(1)
  })

  it('nuevo anotador sin nombre en la tarjeta: lee su perfil; si no hay, «otra persona»', async () => {
    leer.mockResolvedValue(vigente({ admin_user_id: 'u-x', anotador_turno: 1, anotadores_previos: [A] }))
    const { result } = montar()
    await flush(); await flush()
    expect(leerPerfiles).toHaveBeenCalledTimes(1)
    expect(result.current.nombre).toBe(NOMBRE_OTRO_ANOTADOR)
  })

  it('vuelve a anotarla: avisa una vez (aviso que se cierra solo) y se olvida la entrega tardía anterior', async () => {
    marcarEntregaTardia(COD)
    const { rerender } = montar()
    await flush()
    expect(entregoTardios(COD)).toBe(false)
    expect(addToast).toHaveBeenCalledTimes(1)
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_TARDIOS_AL_VOLVER, duration: expect.any(Number) }))
    rerender({ r: ronda() })
    await act(async () => { await vi.advanceTimersByTimeAsync(SONDEO_ANOTADOR_MS) })
    expect(addToast).toHaveBeenCalledTimes(1)
  })

  it('A→B→A: de «entregando» pasa directo a «anota» y los tardíos no desaparecen sin aviso', async () => {
    // A tenía cola del turno 0; la tarjeta pasó a B y volvió a A (turno 2).
    recordarTurnoDelAnotador(COD, 0)
    marcarPendientes(COD, 'p1', { 3: 5 })
    leer.mockResolvedValue(vigente({ anotador_turno: 2, anotadores_previos: [A, B] }))
    const { result } = montar()
    await flush()
    expect(result.current.estado).toBe('entregando')
    expect(addToast).not.toHaveBeenCalled()
    // El envío los entregó como tardíos.
    confirmarPendientes(COD, 'p1', { 3: 5 })
    marcarEntregaTardia(COD)
    await act(async () => { result.current.releer(); await vi.advanceTimersByTimeAsync(0) })
    expect(result.current.estado).toBe('anota')
    expect(addToast).toHaveBeenCalledWith(expect.objectContaining({ title: AVISO_TARDIOS_AL_VOLVER }))
    expect(entregoTardios(COD)).toBe(false)
  })

  it('Finalizar en vuelo (A→B→A sin repintar): sube el turno y lo que se marca lleva el turno de la pantalla', async () => {
    // Pantalla pintada en el turno 1; mientras Finalizar espera, el sondeo trae el turno 3 (la tarjeta volvió a A).
    leer.mockResolvedValue(vigente({ anotador_turno: 3, anotadores_previos: [A, B] }))
    const { result, rerender } = renderHook(
      ({ pintado }) => useAnotadorVigente({ ronda: ronda({ anotador_turno: 1 }), codigo: COD, userId: A, turnoPintado: pintado }),
      { initialProps: { pintado: 1 as number | null } },
    )
    await flush()
    expect(result.current.turno).toBe(3)
    expect(turnoDelAnotador(COD)).toBe(1)
    // El cierre marca la tarjeta entera desde la pantalla vieja: viaja con el turno 1 y el servidor la guarda tardía.
    marcarPendientes(COD, 'p1', { 1: 4, 2: 5 })
    expect(turnoDeLaCola(COD)).toBe(1)
    // Repintada (turno 3 en pantalla), lo nuevo se anota con el turno vigente.
    confirmarPendientes(COD, 'p1', { 1: 4, 2: 5 })
    rerender({ pintado: 3 })
    expect(turnoDelAnotador(COD)).toBe(3)
  })
})

describe('turnoConQueSeAnota', () => {
  it('el vigente, salvo que la pantalla sea de un turno anterior', () => {
    expect(turnoConQueSeAnota(3, 1)).toBe(1)
    expect(turnoConQueSeAnota(3, 3)).toBe(3)
    expect(turnoConQueSeAnota(3, null)).toBe(3)
    expect(turnoConQueSeAnota(2, 4)).toBe(2)
    expect(turnoConQueSeAnota(null, 1)).toBeNull()
  })
})

describe('TarjetaEnOtroTelefono', () => {
  const ninguno = { entrego: false, apartados: false }

  it('entregada: dice quién la anota, la entrega tardía y lleva a la ronda en vivo', () => {
    render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="entregada" entrego apartados={false} />)
    expect(screen.getByRole('heading').textContent).toBe('Esta tarjeta ahora la anota Beto')
    expect(screen.getByText('Lo que anotaste sin señal lo revisa el organizador')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Ver la ronda en vivo' })
    expect(link.getAttribute('href')).toBe(`/ronda-libre/${COD}`)
    expect(link.style.minHeight).toBe('48px')
  })

  it('el landmark <main> se conserva; el aviso vivo va en un contenedor interno', () => {
    render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="enviando" {...ninguno} />)
    expect(screen.getByRole('main')).toBeTruthy()
    const status = screen.getByRole('status')
    expect(status.tagName).not.toBe('MAIN')
    expect(status.getAttribute('aria-live')).toBe('polite')
  })

  it('sin entrega tardía no la menciona; golpes apartados: avisa al organizador', () => {
    const { rerender } = render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="entregada" {...ninguno} />)
    expect(screen.queryByText(/revisa el organizador/)).toBeNull()
    expect(screen.queryByText(/Avisa al organizador/)).toBeNull()
    rerender(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="entregada" entrego={false} apartados />)
    expect(screen.getByText(/quedó en este teléfono. Avisa al organizador/)).toBeTruthy()
  })

  it('enviando: lo dice, con actividad y SIN la ronda en vivo (esa pantalla no vacía la cola)', () => {
    const { container } = render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="enviando" {...ninguno} />)
    expect(screen.getByText('Enviando lo que anotaste…')).toBeTruthy()
    expect(container.querySelector('.animate-spin')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('heading')).toBeNull()
  })

  it('sin señal: pide no cerrar, con actividad y sin salida', () => {
    const { container } = render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="sin_senal" {...ninguno} />)
    expect(screen.getByText('Sin señal')).toBeTruthy()
    expect(screen.getByText('No cierres esta pantalla: se envía apenas vuelva')).toBeTruthy()
    expect(container.querySelector('.animate-spin')).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('sin sesión: solo «Iniciar sesión», que vuelve al scorer', () => {
    render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="sin_sesion" {...ninguno} />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(1)
    expect(links[0].textContent).toBe('Iniciar sesión')
    expect(decodeURIComponent(links[0].getAttribute('href') ?? '')).toContain(`/ronda-libre/${COD}/score-grupo`)
  })

  it('ronda cerrada: estado final (no «Enviando…» para siempre), lo pendiente no entró y avisa al organizador', () => {
    const { container } = render(<TarjetaEnOtroTelefono codigo={COD} nombre="Beto" entrega="ronda_cerrada" {...ninguno} />)
    expect(screen.queryByText('Enviando lo que anotaste…')).toBeNull()
    expect(container.querySelector('.animate-spin')).toBeNull()
    expect(screen.getByRole('heading').textContent).toBe('La ronda se cerró antes de enviar lo que anotaste')
    expect(screen.getByText(/no entró.*Avisa al organizador/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Ver la ronda en vivo' })).toBeTruthy()
  })
})

describe('entregaDeLaTarjeta', () => {
  const base = { entregando: true, sinEnviar: false, sesionPerdida: false, rondaCerrada: false }
  it('prioridad: ronda cerrada > sin sesión > sin señal > enviando; sin cola, entregada', () => {
    expect(entregaDeLaTarjeta(base)).toBe('enviando')
    expect(entregaDeLaTarjeta({ ...base, sinEnviar: true })).toBe('sin_senal')
    expect(entregaDeLaTarjeta({ ...base, sinEnviar: true, sesionPerdida: true })).toBe('sin_sesion')
    expect(entregaDeLaTarjeta({ ...base, sinEnviar: true, sesionPerdida: true, rondaCerrada: true })).toBe('ronda_cerrada')
    expect(entregaDeLaTarjeta({ ...base, entregando: false, rondaCerrada: true })).toBe('entregada')
  })
})

describe('leerAnotadorVigente', () => {
  it('normaliza y devuelve null ante error o excepción', async () => {
    const real = (await vi.importActual<typeof import('@/lib/data/anotador-de-tarjeta')>('@/lib/data/anotador-de-tarjeta')).leerAnotadorVigente
    expect(leerAnotadorVigente).not.toBe(real)
    const cliente = (resp: unknown) => ({ from: () => ({ select: () => ({ eq: () => ({ single: async () => resp }) }) }) }) as never
    expect(await real(cliente({ data: { admin_mode: true, admin_user_id: B, anotador_turno: null, anotadores_previos: null }, error: null }), 'r1'))
      .toEqual({ admin_mode: true, admin_user_id: B, anotador_turno: 0, anotadores_previos: [], tardios_usados_at: null })
    expect(await real(cliente({ data: null, error: { code: '42501' } }), 'r1')).toBeNull()
    const roto = { from: () => { throw new Error('x') } } as never
    expect(await real(roto, 'r1')).toBeNull()
  })
})

// @vitest-environment jsdom
// La pestaña Llave del panel: qué acción tiene cada cruce, la siembra que se ve y se ajusta, y cada acción contra
// su ruta (armar, re-armar con confirmación, ajustar, decidir, deshacer con el 409 tal cual, poner al día,
// reincorporar con el aviso del servidor como warning).
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const toast = vi.hoisted(() => ({ showError: vi.fn(), showWarning: vi.fn(), showSuccess: vi.fn() }))
const confirmar = vi.hoisted(() => vi.fn(async () => true))
vi.mock('@/hooks/useToast', () => ({ useToast: () => toast }))
vi.mock('@/hooks/useConfirmModal', () => ({ useConfirmModal: () => ({ confirm: confirmar, modalProps: {} }) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { accionDelCruce, decisionParaElCruce, moverEnLaSiembra, retiradosDeLaLlave, siembraDelPanel, useLlave } from './useLlave'

type Cruce = Parameters<typeof accionDelCruce>[0]['cruce']
const jug = (id: string, siembra = 1) => ({ id, nombre: id.toUpperCase(), siembra })
const cruce = (p: Partial<Cruce>): { cruce: Cruce } => ({
  cruce: { ronda: 1, posicion: 0, a: jug('a', 1), b: jug('b', 2), ganador: null, decision: null, resultado: null, groupId: 'g', estado: 'en_juego', match: null, ...p } as Cruce,
})
const conMatch = (lider: 'a' | 'b' | null, jugados = 18) => ({ lider, jugados } as unknown as Cruce['match'])
const nadie = new Set<string>()

describe('accionDelCruce', () => {
  it('decidir: la tarjeta cerró sin ganador (AS al 18 o sin terminar)', () => {
    expect(accionDelCruce(cruce({ estado: 'sin_terminar', match: conMatch(null) }), nadie)).toBe('decidir')
  })
  it('decidir: un jugador fuera que la llave no adjudicó sola', () => {
    expect(accionDelCruce(cruce({ estado: 'en_juego' }), new Set(['b']))).toBe('decidir')
  })
  it('nada: en juego normal, por definir o sin rival', () => {
    expect(accionDelCruce(cruce({ estado: 'en_juego' }), nadie)).toBeNull()
    expect(accionDelCruce(cruce({ estado: 'por_definir', b: null }), new Set(['a']))).toBeNull()
  })
  it('deshacer: walkover, retiro y desempate; nunca un jugado ni un bye', () => {
    for (const decision of ['walkover', 'retiro', 'desempate'] as const) {
      expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision }), nadie)).toBe('deshacer')
    }
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision: 'jugado' }), nadie)).toBeNull()
    expect(accionDelCruce(cruce({ estado: 'bye', ganador: 'a', decision: 'bye', b: null }), nadie)).toBeNull()
  })
})

describe('decisionParaElCruce', () => {
  it('AS al último hoyo con la tarjeta cerrada → desempate (D1)', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null) }), nadie)).toBe('desempate')
  })
  it('un retirado con el match sin empezar → walkover; empezado → retiro', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_empezar' }), new Set(['a']))).toBe('walkover')
    expect(decisionParaElCruce(cruce({ estado: 'en_juego', match: conMatch('a', 6) }), new Set(['a']))).toBe('retiro')
  })
  it('sin terminar con alguien arriba → retiro', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch('b', 14) }), nadie)).toBe('retiro')
  })
})

const inscritos = [
  { id: 'p1', nombre: 'Ana', indice: 8, status: 'approved' },
  { id: 'p2', nombre: 'Beto', indice: 2, status: 'approved' },
  { id: 'p3', nombre: 'Caro', indice: 15, status: 'withdrawn' },
  { id: 'p4', nombre: 'Dani', indice: 4, status: 'disqualified' },
  { id: 'p5', nombre: 'Eva', indice: 1, status: 'pending' },
]
const fila = (p: Record<string, unknown>) => ({ id: 'c', ronda: 1, posicion: 0, a: null, b: null, siembraA: null, siembraB: null, ganador: null, decision: null, resultado: null, groupId: null, ...p }) as never

describe('siembraDelPanel y retiradosDeLaLlave', () => {
  it('sin llave: los aprobados por índice (D2/D3)', () => {
    expect(siembraDelPanel({ filas: [], inscritos }).map((p) => [p.id, p.siembra])).toEqual([['p2', 1], ['p1', 2]])
  })
  it('con llave: el orden de sus cruces de ronda 1', () => {
    const filas = [fila({ a: 'p1', siembraA: 1, b: 'p2', siembraB: 2 })]
    expect(siembraDelPanel({ filas, inscritos }).map((p) => p.id)).toEqual(['p1', 'p2'])
  })
  it('retirados: solo los WD que están en la llave (un DQ no se deshace)', () => {
    const filas = [fila({ a: 'p3', b: 'p4' })]
    expect(retiradosDeLaLlave({ filas, inscritos }).map((p) => p.id)).toEqual(['p3'])
  })
  it('moverEnLaSiembra sube, baja y no se sale', () => {
    expect(moverEnLaSiembra(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moverEnLaSiembra(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b'])
    expect(moverEnLaSiembra(['a', 'b'], 'a', -1)).toEqual(['a', 'b'])
  })
})

describe('useLlave · acciones', () => {
  const filasArmadas = [fila({ id: 'c1', a: 'p1', siembraA: 1, b: 'p3', siembraB: 2 })]
  const lectura = (filas: unknown[] = filasArmadas) => ({ ok: true, llave: { tamano: 2, rondas: [], campeon: null }, filas, inscritos })
  let respuestas: Array<{ ok: boolean; cuerpo: unknown }>
  const llamadas: Array<{ url: string; metodo: string; cuerpo: unknown }> = []
  beforeEach(() => {
    respuestas = []
    llamadas.length = 0
    confirmar.mockClear().mockResolvedValue(true)
    Object.values(toast).forEach((f) => f.mockReset())
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? 'GET'
      llamadas.push({ url, metodo, cuerpo: init?.body ? JSON.parse(String(init.body)) : null })
      const r = metodo === 'GET' ? { ok: true, cuerpo: lectura() } : (respuestas.shift() ?? { ok: true, cuerpo: { ok: true } })
      return { ok: r.ok, json: async () => r.cuerpo }
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const montar = async (status = 'in_progress', onCambio?: () => void) => {
    const h = renderHook(() => useLlave({ slug: 'mi-copa', tournamentId: 'T', status, onCambio }))
    await waitFor(() => expect(h.result.current.datos).not.toBeNull())
    return h
  }
  const posts = () => llamadas.filter((l) => l.metodo === 'POST')

  it('lee la llave del panel y sabe si está armada y quién está retirado', async () => {
    const { result } = await montar()
    expect(llamadas[0].url).toBe('/api/torneos/mi-copa/llave')
    expect(result.current.armada).toBe(true)
    expect(result.current.retirados.map((p) => p.id)).toEqual(['p3'])
  })

  it('re-armar una llave armada pide confirmación; cancelada no llama a la ruta', async () => {
    const { result } = await montar('upcoming')
    confirmar.mockResolvedValueOnce(false)
    await act(async () => { await result.current.armar() })
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ title: 'Re-armar la llave', variant: 'warning' }))
    expect(posts()).toHaveLength(0)
    await act(async () => { await result.current.armar() })
    expect(posts()[0]).toMatchObject({ url: '/api/torneos/mi-copa/llave', cuerpo: {} })
    expect(toast.showSuccess).toHaveBeenCalledWith('Llave armada')
  })

  it('ajustar la siembra manda el orden nuevo, cierra el ajuste y relee los grupos', async () => {
    const relee = vi.fn()
    const { result } = await montar('upcoming', relee)
    act(() => result.current.ajuste.abrir())
    expect(result.current.ajuste.orden).toEqual(['p1'])
    await act(async () => { await result.current.ajuste.guardar() })
    expect(posts()[0].cuerpo).toEqual({ orden: ['p1'] })
    expect(result.current.ajuste.orden).toBeNull()
    expect(relee).toHaveBeenCalled()
  })

  it('armar rechazado: el error del servidor tal cual', async () => {
    const { result } = await montar('upcoming')
    respuestas.push({ ok: false, cuerpo: { error: 'La llave necesita al menos 2 jugadores aprobados.' } })
    await act(async () => { await result.current.armar() })
    expect(toast.showError).toHaveBeenCalledWith('No se pudo armar', 'La llave necesita al menos 2 jugadores aprobados.')
  })

  it('decidir adjudica el cruce abierto al ganador elegido con su decisión', async () => {
    const { result } = await montar()
    const f = { clave: '1-0', ...cruce({ estado: 'en_juego', a: jug('p1'), b: jug('p3', 2) }) } as never
    act(() => result.current.decision.abrir(f))
    await act(async () => { await result.current.decision.confirmar('p1') })
    expect(posts()[0]).toMatchObject({ url: '/api/torneos/mi-copa/llave/decidir', cuerpo: { accion: 'adjudicar', cruceId: 'c1', decision: 'walkover', ganador: 'p1' } })
    expect(toast.showSuccess).toHaveBeenCalledWith('Match decidido', 'Ana pasa.')
    expect(result.current.decision.fila).toBeNull()
  })

  it('deshacer confirma y muestra el 409 tal cual', async () => {
    const { result } = await montar()
    respuestas.push({ ok: false, cuerpo: { error: 'Sigue retirado: reincorpóralo primero.' } })
    const f = { clave: '1-0', ...cruce({ estado: 'decidido', ganador: 'p1', decision: 'walkover', a: jug('p1'), b: jug('p3', 2) }) } as never
    await act(async () => { await result.current.deshacer(f) })
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ title: 'Deshacer la decisión', variant: 'danger' }))
    expect(posts()[0].cuerpo).toEqual({ accion: 'deshacer', cruceId: 'c1' })
    expect(toast.showError).toHaveBeenCalledWith('No se pudo deshacer', 'Sigue retirado: reincorpóralo primero.')
  })

  it('poner al día llama a reconciliar', async () => {
    const { result } = await montar()
    await act(async () => { await result.current.reconciliar() })
    expect(posts()[0].url).toBe('/api/torneos/mi-copa/llave/reconciliar')
    expect(toast.showSuccess).toHaveBeenCalledWith('Llave al día')
  })

  it('reincorporar: con aviso del servidor → warning; sin aviso → éxito; y relee los inscritos', async () => {
    const relee = vi.fn()
    const { result } = await montar('in_progress', relee)
    const caro = inscritos[2]
    respuestas.push({ ok: true, cuerpo: { success: true, status: 'approved', aviso: 'Su match en la llave ya siguió: lo corrige el organizador.' } })
    await act(async () => { await result.current.reincorporar(caro) })
    expect(posts()[0]).toMatchObject({ url: '/api/game', cuerpo: { action: 'reinstate_player', tournament_id: 'T', player_id: 'p3' } })
    expect(toast.showWarning).toHaveBeenCalledWith('Reincorporar', 'Su match en la llave ya siguió: lo corrige el organizador.')
    expect(relee).toHaveBeenCalled()
    respuestas.push({ ok: true, cuerpo: { success: true, status: 'approved' } })
    await act(async () => { await result.current.reincorporar(caro) })
    expect(toast.showSuccess).toHaveBeenCalledWith('Reincorporar', 'Caro vuelve a la llave.')
  })

  it('sin conexión: avisa sin romper', async () => {
    const { result } = await montar()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await act(async () => { await result.current.reconciliar() })
    expect(toast.showError).toHaveBeenCalledWith('Sin conexión', 'Revisa la señal e intenta de nuevo.')
  })
})

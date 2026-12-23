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

import { accionDelCruce, decisionParaElCruce, ganadorPorConfirmar, moverEnLaSiembra, retiradosDeLaLlave, siembraDelPanel, useLlave } from './useLlave'

type Cruce = Parameters<typeof accionDelCruce>[0]['cruce']
const jug = (id: string, siembra = 1) => ({ id, nombre: id.toUpperCase(), siembra })
const cruce = (p: Partial<Cruce>): { cruce: Cruce } => ({
  cruce: { ronda: 1, posicion: 0, a: jug('a', 1), b: jug('b', 2), ganador: null, decision: null, resultado: null, groupId: 'g', estado: 'en_juego', match: null, ...p } as Cruce,
})
type AlCerrar = NonNullable<Cruce['match']>['alCerrar']
const conMatch = (lider: 'a' | 'b' | null, jugados = 18, alCerrar: AlCerrar = null) => ({ a: 'a', b: 'b', marcador: lider ? '1 UP' : 'AS', lider, jugados, alCerrar } as unknown as Cruce['match'])
const EMPATE: AlCerrar = { estado: 'empate' }
const SIN_TERMINAR: AlCerrar = { estado: 'sin_terminar' }
const nadie = new Set<string>()

describe('accionDelCruce', () => {
  it('decidir: la tarjeta cerró sin ganador (AS al 18 o sin terminar)', () => {
    expect(accionDelCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 18, EMPATE) }), nadie)).toBe('decidir')
  })
  it('confirmar: la tarjeta cerró con ganador y la llave no avanzó (el comité, p. ej. sin la tabla de SI)', () => {
    const f = cruce({ estado: 'cerrado', match: conMatch('b', 16, { estado: 'ganado', ganador: 'b' }) })
    expect(accionDelCruce(f, nadie)).toBe('confirmar')
    expect(ganadorPorConfirmar(f)).toBe('b')
    // Ya decidido, o un ganador que no es de este cruce: nada que confirmar.
    expect(ganadorPorConfirmar(cruce({ estado: 'cerrado', match: conMatch('b', 16, { estado: 'ganado', ganador: 'x' }) }))).toBeNull()
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'b', decision: 'jugado', match: conMatch('b', 16, { estado: 'ganado', ganador: 'b' }) }), nadie)).toBeNull()
  })
  it('sin deshacer: walkover o retiro con el perdedor todavía fuera y el ganador compitiendo (sería 409)', () => {
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision: 'walkover' }), new Set(['b']))).toBeNull()
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision: 'retiro' }), new Set(['b']))).toBeNull()
    // Los dos fuera (desierto) o el ganador fuera: sí se deshace.
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision: 'walkover' }), new Set(['a', 'b']))).toBe('deshacer')
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision: 'retiro' }), new Set(['a']))).toBe('deshacer')
  })
  it('decidir: un jugador fuera que la llave no adjudicó sola', () => {
    expect(accionDelCruce(cruce({ estado: 'en_juego' }), new Set(['b']))).toBe('decidir')
  })
  it('nada: en juego normal, por definir o sin rival', () => {
    expect(accionDelCruce(cruce({ estado: 'en_juego' }), nadie)).toBeNull()
    expect(accionDelCruce(cruce({ estado: 'por_definir', b: null }), new Set(['a']))).toBeNull()
  })
  it('deshacer: walkover, retiro, desempate y comite; nunca un jugado ni un bye', () => {
    for (const decision of ['walkover', 'retiro', 'desempate', 'comite'] as const) {
      expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision }), nadie)).toBe('deshacer')
    }
    expect(accionDelCruce(cruce({ estado: 'decidido', ganador: 'a', decision: 'jugado' }), nadie)).toBeNull()
    expect(accionDelCruce(cruce({ estado: 'bye', ganador: 'a', decision: 'bye', b: null }), nadie)).toBeNull()
  })
})

describe('decisionParaElCruce', () => {
  it('AS al último hoyo con la tarjeta cerrada (alCerrar empate) → desempate (D1)', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 18, EMPATE) }), nadie)).toBe('desempate')
  })
  it('AS tras 12 con la tarjeta cerrada (match abierto) no es desempate: el servidor respondería 409 sinEmpate', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 12, SIN_TERMINAR) }), nadie)).not.toBe('desempate')
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 0, SIN_TERMINAR) }), nadie)).not.toBe('desempate')
  })
  it('un retirado con el match sin empezar → walkover; empezado → retiro', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_empezar' }), new Set(['a']))).toBe('walkover')
    expect(decisionParaElCruce(cruce({ estado: 'en_juego', match: conMatch('a', 6) }), new Set(['a']))).toBe('retiro')
  })
  it('sin terminar sin nadie fuera → comite (nadie se retiró), con alguien arriba o AS a medio match', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch('b', 14) }), nadie)).toBe('comite')
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 12, SIN_TERMINAR) }), nadie)).toBe('comite')
    // Sin la tarjeta (no se sabe cómo quedó) y nadie fuera: también comité.
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: null }), nadie)).toBe('comite')
  })
  it('sin terminar con un retirado real → retiro (o walkover sin hoyos jugados), nunca comite', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch('b', 14) }), new Set(['a']))).toBe('retiro')
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch('b', 14) }), new Set(['b']))).toBe('retiro')
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 0, SIN_TERMINAR) }), new Set(['a']))).toBe('walkover')
  })
  it('AS al último hoyo con un retirado → desempate igual (lo da la tarjeta)', () => {
    expect(decisionParaElCruce(cruce({ estado: 'sin_terminar', match: conMatch(null, 18, EMPATE) }), new Set(['a']))).toBe('desempate')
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
  it('con llave y un aprobado nuevo: va detrás (por índice) y la siembra se numera 1..N, así el orden trae a todos', () => {
    const conNuevo = [...inscritos, { id: 'p6', nombre: 'Fran', indice: 0, status: 'approved' }]
    const filas = [fila({ a: 'p1', siembraA: 1, b: 'p2', siembraB: 2 })]
    expect(siembraDelPanel({ filas, inscritos: conNuevo }).map((p) => [p.id, p.siembra])).toEqual([['p1', 1], ['p2', 2], ['p6', 3]])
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
  let filasLeidas: unknown[] = filasArmadas
  let rondasLeidas: unknown[] = []
  const lectura = () => ({ ok: true, llave: { tamano: 2, rondas: rondasLeidas, campeon: null }, filas: filasLeidas, inscritos })
  let respuestas: Array<{ ok: boolean; cuerpo: unknown }>
  const llamadas: Array<{ url: string; metodo: string; cuerpo: unknown }> = []
  beforeEach(() => {
    respuestas = []
    filasLeidas = filasArmadas
    rondasLeidas = []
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
    // Todos los aprobados ya en la llave (Beto sembrado 1, Ana 2: un ajuste manual).
    filasLeidas = [fila({ id: 'c1', a: 'p2', siembraA: 1, b: 'p1', siembraB: 2 })]
    const { result } = await montar('upcoming')
    confirmar.mockResolvedValueOnce(false)
    await act(async () => { await result.current.armar() })
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ title: 'Re-armar la llave', variant: 'warning' }))
    expect(posts()).toHaveLength(0)
    await act(async () => { await result.current.armar() })
    // Re-armar conserva la siembra vigente (no vuelve al índice, que pondría a Ana después igual, ni pierde el ajuste).
    expect(posts()[0]).toMatchObject({ url: '/api/torneos/mi-copa/llave', cuerpo: { orden: ['p2', 'p1'] } })
    expect(result.current.ajuste.orden).toBeNull()
    expect(toast.showSuccess).toHaveBeenCalledWith('Llave armada')
  })

  it('re-armar con un aprobado que no está en la llave: abre la siembra con él, sin confirmar ni armar', async () => {
    const { result } = await montar('upcoming')
    let armo: boolean | undefined
    await act(async () => { armo = await result.current.armar() })
    expect(armo).toBe(false)
    expect(confirmar).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
    // Beto (aprobado después de armar) va detrás; guardar la hoja confirma el re-armado con ese orden.
    expect(result.current.ajuste.orden).toEqual(['p1', 'p2'])
    expect(result.current.ajuste.visible).toBe(true)
    await act(async () => { await result.current.ajuste.guardar() })
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ title: 'Re-armar la llave' }))
    expect(posts()[0].cuerpo).toEqual({ orden: ['p1', 'p2'] })
  })

  it('ajustar la siembra manda el orden nuevo, cierra el ajuste y relee los grupos', async () => {
    const relee = vi.fn()
    const { result } = await montar('upcoming', relee)
    act(() => result.current.ajuste.abrir())
    // Beto (aprobado después de armar) viene en el orden: el armado exige a todos los aprobados.
    expect(result.current.ajuste.orden).toEqual(['p1', 'p2'])
    await act(async () => { await result.current.ajuste.guardar() })
    expect(posts()[0].cuerpo).toEqual({ orden: ['p1', 'p2'] })
    expect(result.current.ajuste.orden).toBeNull()
    expect(relee).toHaveBeenCalled()
  })

  it('armar rechazado: el error del servidor tal cual', async () => {
    filasLeidas = [fila({ id: 'c1', a: 'p1', siembraA: 1, b: 'p2', siembraB: 2 })]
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

  it('poner al día con matches para el comité: warning con cuántos, nunca «Llave al día»', async () => {
    const { result } = await montar()
    respuestas.push({ ok: true, cuerpo: { ok: true, avanzados: 0, paraElComite: 2 } })
    await act(async () => { await result.current.reconciliar() })
    expect(toast.showWarning).toHaveBeenCalledWith('Llave puesta al día', '2 matches los decide el comité.')
    expect(toast.showSuccess).not.toHaveBeenCalled()
  })

  it('tras poner al día con matches al comité, el aviso «por avanzar» no vuelve mientras los cerrados sean los mismos', async () => {
    const cerrado = (posicion: number) => ({ ronda: 1, posicion, estado: 'cerrado' })
    rondasLeidas = [{ ronda: 1, nombre: 'Final', cruces: [cerrado(0)] }]
    const { result } = await montar()
    expect(result.current.hayPorAvanzar).toBe(true)
    respuestas.push({ ok: true, cuerpo: { ok: true, avanzados: 0, paraElComite: 1 } })
    await act(async () => { await result.current.reconciliar() })
    expect(result.current.hayPorAvanzar).toBe(false)
    // Se cierra otro match: vuelve el aviso.
    rondasLeidas = [{ ronda: 1, nombre: 'Final', cruces: [cerrado(0), cerrado(1)] }]
    await act(async () => { await result.current.reintentar() })
    expect(result.current.hayPorAvanzar).toBe(true)
  })

  it('confirmar ganador: pide confirmación y manda accion confirmar con el ganador de la tarjeta', async () => {
    const { result } = await montar()
    const f = { clave: '1-0', ...cruce({ estado: 'cerrado', a: jug('p1'), b: jug('p3', 2), match: { a: 'p1', b: 'p3', marcador: '2&1', lider: 'a', jugados: 17, hoyos: [], alCerrar: { estado: 'ganado', ganador: 'p1' } } }) } as never
    await act(async () => { await result.current.confirmarGanador(f) })
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ title: 'Confirmar el ganador', description: 'Ana pasa 2&1, como dice su tarjeta.' }))
    expect(posts()[0]).toMatchObject({ url: '/api/torneos/mi-copa/llave/decidir', cuerpo: { accion: 'confirmar', cruceId: 'c1', ganador: 'p1' } })
    expect(toast.showSuccess).toHaveBeenCalledWith('Match decidido', 'Ana pasa.')
  })

  it('torneo cerrado: sin retirados que reincorporar (el servidor ya no lo acepta)', async () => {
    const { result } = await montar('finished')
    expect(result.current.retirados).toEqual([])
  })

  it('reincorporar: el spinner va solo en la fila de quien se reincorpora', async () => {
    const { result } = await montar()
    let soltar: () => void = () => {}
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return Promise.resolve({ ok: true, json: async () => lectura() })
      return new Promise((r) => { soltar = () => r({ ok: true, json: async () => ({ success: true }) }) })
    }))
    let espera: Promise<void> = Promise.resolve()
    act(() => { espera = result.current.reincorporar(inscritos[2]) })
    await waitFor(() => expect(result.current.reincorporando).toBe('p3'))
    await act(async () => { soltar(); await espera })
    expect(result.current.reincorporando).toBeNull()
  })

  it('reincorporar: con aviso del servidor → warning; sin aviso → éxito; y relee los inscritos', async () => {
    const relee = vi.fn()
    const { result } = await montar('in_progress', relee)
    const caro = inscritos[2]
    respuestas.push({ ok: true, cuerpo: { success: true, status: 'approved', aviso: 'Su match en la llave ya siguió: lo corrige el organizador.' } })
    await act(async () => { await result.current.reincorporar(caro) })
    expect(posts()[0]).toMatchObject({ url: '/api/game', cuerpo: { action: 'reinstate_player', tournament_id: 'T', player_id: 'p3' } })
    // El aviso del servidor le habla a quien anota; el organizador lee qué quedó (nunca «lo corrige el organizador»).
    expect(toast.showWarning).toHaveBeenCalledWith('Caro', 'Su match ya siguió en la llave y quedó como estaba.')
    expect(confirmar).toHaveBeenCalledWith(expect.objectContaining({ description: 'Caro vuelve a competir en la llave.' }))
    expect(relee).toHaveBeenCalled()
    respuestas.push({ ok: true, cuerpo: { success: true, status: 'approved' } })
    await act(async () => { await result.current.reincorporar(caro) })
    expect(toast.showSuccess).toHaveBeenCalledWith('Caro', 'Vuelve a la llave.')
  })

  it('sin conexión: avisa sin romper', async () => {
    const { result } = await montar()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    await act(async () => { await result.current.reconciliar() })
    expect(toast.showError).toHaveBeenCalledWith('Sin conexión', 'Revisa la señal e intenta de nuevo.')
  })
})

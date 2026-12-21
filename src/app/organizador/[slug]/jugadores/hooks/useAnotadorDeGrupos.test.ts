// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const showError = vi.fn()
const showWarning = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showError, showWarning }) }))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
const setGroupsAnotador = vi.fn(async (..._a: unknown[]) => {})
let enLaBase: unknown[] = []
vi.mock('@/lib/data/tournaments/groups', () => ({
  setGroupsAnotador: (...a: unknown[]) => setGroupsAnotador(...a),
  listGroups: async () => enLaBase,
}))
vi.mock('./useGroups', () => ({ grupoDelPanel: (g: unknown) => g }))

import { useAnotadorDeGrupos } from './useAnotadorDeGrupos'

const H8 = '2026-12-10T11:00:00.000Z'
const grupo = (id: string, ids: string[], anotador: string | null = null) => ({
  id, name: `Match ${id}`, tee_time: H8, sort_order: 0, ronda_libre_id: null, anotador_user_id: anotador,
  players: ids.map((player_id) => ({ id: `gp-${player_id}`, player_id, playerName: `J ${player_id}` })),
})
const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, user_id: `u-${id}`, status: 'approved' })) as never
const fetchGroups = vi.fn(async () => {})
const montar = (activo = true, porSalida = true) =>
  renderHook(() => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: [grupo('1', ['a', 'b']), grupo('2', ['c', 'd'])], players, organizerId: 'org', activo, porSalida, fetchGroups }))

beforeEach(() => { setGroupsAnotador.mockClear(); fetchGroups.mockClear(); showError.mockClear(); showWarning.mockClear() })

describe('useAnotadorDeGrupos', () => {
  it('con el torneo iniciado ya no se elige acá', () => {
    expect(montar(false).result.current).toBeNull()
  })

  it('elegir guarda en toda la salida (uno por salida), y relee', async () => {
    const h = montar()
    await act(async () => { await h.result.current!.elegir('1', 'u-a') })
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '2'], 'u-a')
    expect(fetchGroups).toHaveBeenCalledTimes(1)
    expect(h.result.current!.nombres.get('u-c')).toBe('J c')
  })

  it('si no se guardó avisa y relee igual (el select muestra lo que quedó en la base)', async () => {
    setGroupsAnotador.mockRejectedValueOnce(new Error('No se guardó el anotador.'))
    const h = montar()
    await act(async () => { await h.result.current!.elegir('1', 'u-a') })
    expect(showError).toHaveBeenCalledTimes(1)
    expect(fetchGroups).toHaveBeenCalledTimes(1)
    expect(h.result.current!.guardando).toBeNull()
  })

  it('otro usuario: queda su nombre y se guarda en toda la salida; un jugador de otra salida no se puede elegir', async () => {
    const h = montar()
    await act(async () => { await h.result.current!.elegirOtro('1', { id: 'u-padre', name: 'Rodrigo Ossandón' }) })
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '2'], 'u-padre')
    expect(h.result.current!.nombres.get('u-padre')).toBe('Rodrigo Ossandón')
    expect(h.result.current!.noJuega('u-padre')).toBe(true)
    expect(h.result.current!.noJuega('u-a')).toBe(false)
    expect(h.result.current!.motivoParaNoElegir('1', { id: 'u-padre', name: 'Rodrigo Ossandón' })).toBeNull()
    expect(h.result.current!.motivoParaNoElegir('1', { id: 'u-a', name: 'J a' })).toBeNull()
    expect(h.result.current!.motivoParaNoElegir('1', { id: 'org', name: 'Org' })).toBeNull()
  })

  it('un selector por salida: los dos matches de las 8:00 apuntan al primero', () => {
    const h = montar()
    expect(h.result.current!.salidaDe.get('2')).toEqual({ primero: { id: '1', nombre: 'Match 1', anotadorUserId: null }, otros: ['Match 1'] })
  })

  it('tras cambiar una hora a mano: la salida que perdió a su anotador queda sin anotador y se avisa; la nueva lo conserva', async () => {
    const H810 = '2026-12-10T11:10:00.000Z'
    enLaBase = [grupo('1', ['a', 'b'], 'u-c'), { ...grupo('2', ['c', 'd'], 'u-c'), tee_time: H810 }, grupo('3', ['e'], 'u-c')]
    const h = montar()
    await act(async () => { await h.result.current!.emparejarSalidas() })
    expect(setGroupsAnotador).toHaveBeenCalledTimes(1)
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '3'], null)
    expect(showWarning).toHaveBeenCalledWith('Cambió quién anota', 'Match 1 y Match 3: su anotador ya no sale con ellos. Elige quién anota.')
    expect(fetchGroups).toHaveBeenCalledTimes(1)
  })

  it('tras cambiar una hora: el match que llega a una salida con otro anotador toma el de la salida', async () => {
    enLaBase = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'], 'u-c')]
    const h = montar()
    await act(async () => { await h.result.current!.emparejarSalidas() })
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '2'], 'u-a')
    expect(showWarning).toHaveBeenCalledWith('Cambió quién anota', 'Match 1 y Match 2 salen juntos: los anota J a.')
  })

  it('un match armado después en una salida con anotador lo hereda solo, una vez, sin que nadie toque nada (LB Ryder, 11-dic)', async () => {
    const dispares = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'])]
    enLaBase = dispares
    const h = renderHook(({ gs }) => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: gs, players, organizerId: 'org', activo: true, porSalida: true, fetchGroups }), { initialProps: { gs: dispares } })
    await act(async () => {})
    expect(setGroupsAnotador).toHaveBeenCalledTimes(1)
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '2'], 'u-a')
    expect(showWarning).toHaveBeenCalledWith('Cambió quién anota', 'Match 1 y Match 2 salen juntos: los anota J a.')
    // Re-render con los mismos grupos (la escritura no se reflejó): no reintenta en bucle.
    h.rerender({ gs: [...dispares] })
    await act(async () => {})
    expect(setGroupsAnotador).toHaveBeenCalledTimes(1)
  })

  it('la misma disparidad que reaparece tras quedar pareja se vuelve a emparejar', async () => {
    const dispares = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'])]
    const parejos = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'], 'u-a')]
    enLaBase = dispares
    const h = renderHook(({ gs }) => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: gs, players, organizerId: 'org', activo: true, porSalida: true, fetchGroups }), { initialProps: { gs: dispares } })
    await act(async () => {})
    h.rerender({ gs: parejos })
    await act(async () => {})
    h.rerender({ gs: [...dispares] })
    await act(async () => {})
    expect(setGroupsAnotador).toHaveBeenCalledTimes(2)
  })

  it('sin inscritos cargados, o con una tarjeta ya armada en la base, no se empareja ni se avisa', async () => {
    const dispares = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'])]
    renderHook(() => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: dispares, players: [] as never, organizerId: 'org', activo: true, porSalida: true, fetchGroups }))
    await act(async () => {})
    enLaBase = [{ ...dispares[0], ronda_libre_id: 'r1' }, dispares[1]]
    renderHook(() => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: dispares, players, organizerId: 'org', activo: true, porSalida: true, fetchGroups }))
    await act(async () => {})
    expect(setGroupsAnotador).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
    expect(showError).not.toHaveBeenCalled()
  })

  it('mientras se empareja, elegir a mano espera (no se pisan)', async () => {
    let soltar: () => void = () => {}
    setGroupsAnotador.mockImplementationOnce(() => new Promise<void>((r) => { soltar = r }))
    const dispares = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'])]
    enLaBase = dispares
    const h = renderHook(() => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: dispares, players, organizerId: 'org', activo: true, porSalida: true, fetchGroups }))
    await act(async () => {})
    expect(h.result.current!.guardando).not.toBeNull()
    await act(async () => { await h.result.current!.elegir('2', 'u-c') })
    expect(setGroupsAnotador).toHaveBeenCalledTimes(1)
    await act(async () => { soltar() })
    expect(h.result.current!.guardando).toBeNull()
  })

  it('mientras se guarda una elección a mano, un emparejado con un closure viejo no escribe encima', async () => {
    let soltar: () => void = () => {}
    setGroupsAnotador.mockImplementationOnce(() => new Promise<void>((r) => { soltar = r }))
    enLaBase = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'])]
    const h = montar()
    const emparejarViejo = h.result.current!.emparejarSalidas
    let eleccion: Promise<void> = Promise.resolve()
    act(() => { eleccion = h.result.current!.elegir('1', 'u-c') })
    await act(async () => { await emparejarViejo() })
    expect(setGroupsAnotador).toHaveBeenCalledTimes(1)
    expect(setGroupsAnotador).toHaveBeenLastCalledWith(expect.anything(), ['1', '2'], 'u-c')
    await act(async () => { soltar(); await eleccion })
    expect(h.result.current!.guardando).toBeNull()
  })

  it('stroke play individual: dos grupos a la misma hora con anotadores distintos no se emparejan solos', async () => {
    renderHook(() => useAnotadorDeGrupos({ tournamentId: 't1', slug: 's', groups: [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'])], players, organizerId: 'org', activo: true, porSalida: false, fetchGroups }))
    await act(async () => {})
    expect(setGroupsAnotador).not.toHaveBeenCalled()
  })

  it('salidas parejas: no escribe ni avisa', async () => {
    enLaBase = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'], 'u-a')]
    const h = montar()
    await act(async () => { await h.result.current!.emparejarSalidas() })
    expect(setGroupsAnotador).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalled()
  })

  it('stroke play individual (sin uno por salida): elegir escribe solo ese grupo, sin selector de salida ni emparejar', async () => {
    enLaBase = [grupo('1', ['a', 'b'], 'u-a'), grupo('2', ['c', 'd'], 'u-c')]
    const h = montar(true, false)
    expect(h.result.current!.salidaDe.size).toBe(0)
    await act(async () => { await h.result.current!.elegir('2', 'u-c') })
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['2'], 'u-c')
    setGroupsAnotador.mockClear()
    await act(async () => { await h.result.current!.emparejarSalidas() })
    expect(setGroupsAnotador).not.toHaveBeenCalled()
  })

  it('sinCuentas: ningún aprobado de la salida tiene cuenta (salidaSinCuentas)', () => {
    const conLosDe = (ps: unknown) => renderHook(() => useAnotadorDeGrupos({
      tournamentId: 't1', slug: 'copa', groups: [grupo('1', ['x']), grupo('2', ['y'])], players: ps as never,
      organizerId: 'org', activo: true, porSalida: true, fetchGroups,
    }))
    expect(conLosDe([{ id: 'x', user_id: null, status: 'approved' }, { id: 'y', user_id: null, status: 'approved' }]).result.current!.sinCuentas('1')).toBe(true)
    // Un pendiente con cuenta no puede anotar (mismo criterio que candidatosAAnotar): sigue «sin cuentas».
    expect(conLosDe([{ id: 'x', user_id: null, status: 'approved' }, { id: 'y', user_id: 'u-y', status: 'pending' }]).result.current!.sinCuentas('1')).toBe(true)
    expect(conLosDe([{ id: 'x', user_id: null, status: 'approved' }, { id: 'y', user_id: 'u-y', status: 'approved' }]).result.current!.sinCuentas('1')).toBe(false)

    // Solo el organizador tiene cuenta (juega): cuenta como «sin cuentas», así el aviso ofrece «Anota el organizador».
    expect(conLosDe([{ id: 'x', user_id: null, status: 'approved' }, { id: 'y', user_id: 'org', status: 'approved' }]).result.current!.sinCuentas('1')).toBe(true)
  })

  it('elegirSalida escribe en toda la salida también en stroke play individual (atajo del organizador)', async () => {
    const h = montar(true, false)
    await act(async () => { await h.result.current!.elegirSalida('1', 'org') })
    expect(setGroupsAnotador).toHaveBeenCalledWith(expect.anything(), ['1', '2'], 'org')
  })
})

describe('useAnotadorDeGrupos · buscador (salidas distintas e inscrito sin cuenta)', () => {
  const H810 = '2026-12-10T11:10:00.000Z'
  const conMano = [
    ...['a', 'b', 'c'].map((id) => ({ id, user_id: `u-${id}`, status: 'approved' })),
    { id: 'm', user_id: null, player_name: 'José Pérez', status: 'approved' },
  ] as never
  const grupos = [grupo('1', ['a', 'b']), { ...grupo('2', ['c', 'm']), tee_time: H810 }]

  it('un jugador de otra salida y la cuenta homónima de un inscrito sin cuenta de otra salida no se pueden elegir', () => {
    const h = renderHook(() => useAnotadorDeGrupos({ tournamentId: 't1', slug: 'copa', groups: grupos, players: conMano, organizerId: 'org', activo: true, porSalida: true, fetchGroups }))
    expect(h.result.current!.motivoParaNoElegir('1', { id: 'u-c', name: 'J c' })).toBe('Juega en otra salida')
    expect(h.result.current!.motivoParaNoElegir('1', { id: 'u-jose', name: 'jose perez' })).toBe('¿Es José Pérez? Juega en Match 2')
    expect(h.result.current!.motivoParaNoElegir('2', { id: 'u-jose', name: 'José Pérez' })).toBeNull()
  })
})

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const showWarning = vi.fn()
const showError = vi.fn()
const showSuccess = vi.fn()
vi.mock('@/hooks/useToast', () => ({
  useToast: () => ({ showError, showWarning, showSuccess }),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

type Fila = { id: string; name: string; tee_time: string | null; sort_order: number; ronda_libre_id: string | null; handicap_comite?: number | null; tournament_group_players: Array<{ id: string; player_id: string; jugador_ronda_id: string | null }> }
let filas: Fila[] = []
const assignPlayerToGroup = vi.fn(async () => {})
const deleteGroup = vi.fn(async () => {})
const createGroup = vi.fn(async () => {})
const setGroupTeeTime = vi.fn(async () => {})
const setGroupName = vi.fn(async () => {})
const limpiarHandicapDelComite = vi.fn(async () => {})
vi.mock('@/lib/data/tournaments/groups', async () => ({
  diaDeLasSalidas: (await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')).diaDeLasSalidas,
  quedaronHorasAMedias: (await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')).quedaronHorasAMedias,
  listGroups: vi.fn(async () => filas),
  createGroup: (...a: unknown[]) => createGroup(...(a as [])),
  deleteGroup: (...a: unknown[]) => deleteGroup(...(a as [])),
  setGroupTeeTime: (...a: unknown[]) => setGroupTeeTime(...(a as [])),
  setGroupName: (...a: unknown[]) => setGroupName(...(a as [])),
  assignPlayerToGroup: (...a: unknown[]) => assignPlayerToGroup(...(a as [])),
  limpiarHandicapDelComite: (...a: unknown[]) => limpiarHandicapDelComite(...(a as [])),
  teeTimeDesdeHoraLocal: (dia: string, hhmm: string) => `${dia}|${hhmm}`,
  escribirHorasDeSalida: async (s: unknown, ids: string[], fecha: string | string[], horas: string[]) => {
    const { ErrorAlEscribirHoras } = await vi.importActual<typeof import('@/lib/data/tournaments/groups')>('@/lib/data/tournaments/groups')
    for (let i = 0; i < ids.length; i++) {
      try { await (setGroupTeeTime as (...a: unknown[]) => Promise<void>)(s, ids[i], `${typeof fecha === 'string' ? fecha : fecha[i]}|${horas[i]}`) } catch (e) { throw new ErrorAlEscribirHoras(i, e) }
    }
  },
  esErrorGruposFijos: (e: unknown) => e instanceof Error && e.message.startsWith('El torneo ya empezó'),
}))

import { useGroups, notaDeGruposFijos, NOTA_GRUPOS_FIJOS } from './useGroups'

const tournament = { id: 't1', slug: 's', format: 'stroke_play' } as never
const players = [{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }] as never

function grupo(id: string, ronda: string | null, ids: string[]): Fila {
  return {
    id, name: id, tee_time: null, sort_order: 0, ronda_libre_id: ronda,
    tournament_group_players: ids.map((pid) => ({ id: `gp-${pid}`, player_id: pid, jugador_ronda_id: ronda ? `rlj-${pid}` : null })),
  }
}

async function montar(status: string) {
  const h = renderHook(() => useGroups({ tournament, players, tournamentStatus: status }))
  await act(async () => { await h.result.current.fetchGroups() })
  return h
}

beforeEach(() => {
  showWarning.mockClear()
  showSuccess.mockClear()
  assignPlayerToGroup.mockClear()
  deleteGroup.mockClear()
  createGroup.mockClear()
})

describe('useGroups con el torneo iniciado (#810)', () => {
  it('en juego: reasignar de grupo no toca la base y avisa', async () => {
    filas = [grupo('g1', 'r1', ['p1', 'p2']), grupo('g2', 'r2', ['p3'])]
    const h = await montar('in_progress')
    expect(h.result.current.gruposFijos).toBe(true)
    await act(async () => { await h.result.current.handleAssignPlayer('p1', 'g2') })
    expect(assignPlayerToGroup).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalled()
  })

  it('pestaña vieja en "open" con grupos que ya tienen tarjeta: tampoco reasigna', async () => {
    filas = [grupo('g1', 'r1', ['p1', 'p2']), grupo('g2', 'r2', ['p3'])]
    const h = await montar('open')
    await act(async () => { await h.result.current.handleAssignPlayer('p1', '') })
    expect(assignPlayerToGroup).not.toHaveBeenCalled()
  })

  it('en juego: rebalancear no mueve ni borra nada', async () => {
    filas = [grupo('g1', 'r1', ['p1', 'p2']), grupo('g2', 'r2', ['p3'])]
    const h = await montar('in_progress')
    let r: boolean | undefined
    await act(async () => { r = await h.result.current.removePlayerAndRebalance('p1') })
    expect(r).toBe(false)
    expect(assignPlayerToGroup).not.toHaveBeenCalled()
    expect(deleteGroup).not.toHaveBeenCalled()
  })

  it('en juego: un grupo con tarjeta no se borra; uno vacío y sin tarjeta sí', async () => {
    filas = [grupo('g1', 'r1', ['p1']), grupo('vacio', null, [])]
    const h = await montar('in_progress')
    await act(async () => { await h.result.current.handleDeleteGroup('g1') })
    expect(deleteGroup).not.toHaveBeenCalled()
    await act(async () => { await h.result.current.handleDeleteGroup('vacio') })
    expect(deleteGroup).toHaveBeenCalledTimes(1)
  })

  it('antes del inicio todo sigue igual: reasigna y borra', async () => {
    filas = [grupo('g1', null, ['p1', 'p2']), grupo('g2', null, ['p3'])]
    const h = await montar('open')
    expect(h.result.current.gruposFijos).toBe(false)
    await act(async () => { await h.result.current.handleAssignPlayer('p1', 'g2') })
    expect(assignPlayerToGroup).toHaveBeenCalledWith({}, 'p1', 'g2')
    await act(async () => { await h.result.current.handleDeleteGroup('g1') })
    expect(deleteGroup).toHaveBeenCalledWith({}, 'g1')
  })

  it('pestaña vieja sin tarjetas a la vista: si la base rechaza (trigger), avisa grupos fijos sin reportar falla', async () => {
    filas = [grupo('g1', null, ['p1', 'p2']), grupo('g2', null, ['p3'])]
    const h = await montar('open')
    assignPlayerToGroup.mockRejectedValueOnce(new Error('El torneo ya empezó: los grupos quedan fijos'))
    await act(async () => { await h.result.current.handleAssignPlayer('p1', 'g2') })
    expect(showWarning).toHaveBeenCalledWith('Grupos fijos', expect.any(String))
  })

  it('en juego: no se crean grupos que nadie podría poblar', async () => {
    filas = [grupo('g1', 'r1', ['p1'])]
    const h = await montar('in_progress')
    await act(async () => { await h.result.current.handleCreateGroup() })
    expect(createGroup).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Grupos fijos', NOTA_GRUPOS_FIJOS.torneoEmpezado)
  })
})

describe('agregar un grupo, de un toque', () => {
  it('lo nombra y lo ordena después del último aunque se hayan borrado otros (07-dic: el 6 salía antes que el 5)', async () => {
    filas = [{ ...grupo('Match 1', null, []), sort_order: 0 }, { ...grupo('Match 5', null, []), sort_order: 5 }]
    const h = renderHook(() => useGroups({ tournament: { id: 't1', slug: 's', format: 'match_play' } as never, players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleCreateGroup() })
    expect(createGroup).toHaveBeenCalledWith({}, expect.objectContaining({ tournamentId: 't1', name: 'Match 6', sortOrder: 6 }))
  })

  it('Ryder a mano: el match nuevo sale con el anterior (misma salida, su jugador puede anotar los dos; inbox Juanjo 09-dic)', async () => {
    // Match 1 a las 12:00 de Chile del 12-dic; el Match 2 agregado a mano completa esa salida (2 matches por salida).
    filas = [{ ...grupo('Match 1', null, ['p1']), tee_time: '2026-12-12T15:00:00+00:00', sort_order: 0 }]
    const h = renderHook(() => useGroups({ tournament: { id: 't1', slug: 's', format: 'match_play', date_start: '2026-12-01' } as never, players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleCreateGroup() })
    expect(createGroup).toHaveBeenCalledWith({}, { tournamentId: 't1', name: 'Match 2', teeTime: '2026-12-12|12:00', sortOrder: 1 })
  })

  it('doble toque en «+ Agregar»: crea un solo match (el segundo leería la misma lista y saldría otro «Match 2»)', async () => {
    filas = [{ ...grupo('Match 1', null, ['p1']), tee_time: '2026-12-12T15:00:00+00:00', sort_order: 0 }]
    let soltar: () => void = () => {}
    createGroup.mockImplementationOnce(() => new Promise<void>((r) => { soltar = r }))
    const h = renderHook(() => useGroups({ tournament: { id: 't1', slug: 's', format: 'match_play', date_start: '2026-12-12' } as never, players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => {
      const primero = h.result.current.handleCreateGroup()
      const segundo = h.result.current.handleCreateGroup()
      soltar()
      await Promise.all([primero, segundo])
    })
    expect(createGroup).toHaveBeenCalledTimes(1)
  })

  it('el primero de todos sale a la hora de inicio del recuadro, el día del torneo', async () => {
    filas = []
    const h = renderHook(() => useGroups({ tournament: { id: 't1', slug: 's', format: 'match_play', date_start: '2026-12-12' } as never, players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleCreateGroup() })
    expect(createGroup).toHaveBeenCalledWith({}, { tournamentId: 't1', name: 'Match 1', teeTime: '2026-12-12|08:00', sortOrder: 0 })
  })

  it('sin la lista leída no crea (saldría otro «Match 1» con orden 0): avisa y relee', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    vi.mocked(listGroups).mockImplementationOnce(async () => { throw new Error('sin señal') })
    const h = renderHook(() => useGroups({ tournament: { id: 't1', slug: 's', format: 'match_play' } as never, players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    const lecturas = vi.mocked(listGroups).mock.calls.length
    await act(async () => { await h.result.current.handleCreateGroup() })
    expect(createGroup).not.toHaveBeenCalled()
    expect(vi.mocked(listGroups).mock.calls.length).toBe(lecturas + 1)
  })
})

describe('la hora de un grupo, a mano', () => {
  beforeEach(() => { setGroupTeeTime.mockReset(); setGroupTeeTime.mockResolvedValue(undefined) })

  it('se guarda en el mismo día de las salidas que ya tienen hora, no en el de hoy', async () => {
    filas = [{ ...grupo('g1', null, ['p1']), tee_time: '2026-12-10T11:00:00.000Z' }, grupo('g2', null, ['p2'])]
    const h = await montar('open')
    let ok: boolean | undefined
    await act(async () => { ok = await h.result.current.handleSetTeeTime('g2', '08:00') })
    expect(ok).toBe(true)
    expect(setGroupTeeTime).toHaveBeenCalledWith(expect.anything(), 'g2', '2026-12-10|08:00')
  })

  it('si la base no la guarda devuelve false (el campo vuelve a la anterior)', async () => {
    filas = [grupo('g1', null, ['p1'])]
    setGroupTeeTime.mockRejectedValueOnce(new Error('No se guardó la hora de salida.'))
    const h = await montar('open')
    let ok: boolean | undefined
    await act(async () => { ok = await h.result.current.handleSetTeeTime('g1', '08:00') })
    expect(ok).toBe(false)
  })

  it('generar horarios relee aunque se corte a medio camino (la pantalla no queda desfasada de la base)', async () => {
    filas = [grupo('g1', null, ['p1']), grupo('g2', null, ['p2'])]
    const h = await montar('open')
    setGroupTeeTime.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('No se guardó la hora de salida.'))
    // Lo que quedó en la base tras el corte: solo la primera hora.
    filas = [{ ...grupo('g1', null, ['p1']), tee_time: '2026-12-10T11:00:00.000Z' }, grupo('g2', null, ['p2'])]
    await act(async () => { await h.result.current.handleGenerateTeeTimes() })
    expect(setGroupTeeTime).toHaveBeenCalledTimes(2)
    expect(h.result.current.groups.map((g) => g.tee_time)).toEqual(['2026-12-10T11:00:00.000Z', null])
    // Una quedó y la otra no: se dice que quedaron a medias, no un error genérico (2ª vuelta #1075).
    expect(showError).toHaveBeenLastCalledWith('Quedaron horarios a medias', 'Vuelve a generarlos.')
  })

  it('generar horarios relee la base: un grupo creado en otro teléfono también recibe su hora', async () => {
    filas = [grupo('g1', null, ['p1'])]
    const h = await montar('open')
    filas = [grupo('g1', null, ['p1']), grupo('g2', null, [])]
    await act(async () => { await h.result.current.handleGenerateTeeTimes() })
    expect(setGroupTeeTime).toHaveBeenCalledWith(expect.anything(), 'g2', expect.any(String))
  })

  it('si falla la primera hora no quedó nada a medias: el aviso de siempre', async () => {
    filas = [grupo('g1', null, ['p1']), grupo('g2', null, ['p2'])]
    const h = await montar('open')
    setGroupTeeTime.mockRejectedValueOnce(new Error('sin señal'))
    await act(async () => { await h.result.current.handleGenerateTeeTimes() })
    expect(showError).toHaveBeenLastCalledWith('Error', 'sin señal')
  })

  it('con la hora de inicio vacía genera y avisa desde las 08:00 (nunca la hora cruda)', async () => {
    filas = [grupo('g1', null, ['p1'])]
    const h = await montar('open')
    act(() => { h.result.current.setTeeStartTime('') })
    setGroupTeeTime.mockResolvedValue(undefined)
    await act(async () => { await h.result.current.handleGenerateTeeTimes() })
    expect(showSuccess).toHaveBeenCalledWith('Horarios generados', expect.stringContaining('desde las 08:00 cada'))
  })

  it('con el torneo en juego no se cambia', async () => {
    filas = [grupo('g1', 'r1', ['p1'])]
    const h = await montar('in_progress')
    let ok: boolean | undefined
    await act(async () => { ok = await h.result.current.handleSetTeeTime('g1', '08:00') })
    expect(ok).toBe(false)
    expect(setGroupTeeTime).not.toHaveBeenCalled()
  })
})

describe('notaDeGruposFijos (#810)', () => {
  it('sin grupos fijos no hay nota', () => {
    expect(notaDeGruposFijos('open', [{ ronda_libre_id: null }])).toBeNull()
  })
  it('torneo en juego: "El torneo ya empezó"', () => {
    expect(notaDeGruposFijos('in_progress', [])).toBe(NOTA_GRUPOS_FIJOS.torneoEmpezado)
  })
  it('torneo leído "open" con una tarjeta enlazada: dice que los grupos ya tienen tarjeta, no que empezó', () => {
    expect(notaDeGruposFijos('open', [{ ronda_libre_id: 'r1' }])).toBe(NOTA_GRUPOS_FIJOS.conTarjeta)
  })
})

describe('lecturas de grupos con mala señal (revisión #1010)', () => {
  it('una respuesta vieja que llega tarde no pisa la nueva, y los nombres salen de los inscritos vigentes', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    let soltarVieja: (f: Fila[]) => void = () => {}
    vi.mocked(listGroups)
      .mockImplementationOnce(() => new Promise((r) => { soltarVieja = r as never }) as never)
      .mockImplementationOnce(async () => [grupo('nueva', null, ['p1'])] as never)
    let lista = [] as unknown as typeof players
    const h = renderHook(() => useGroups({ tournament, players: lista, tournamentStatus: 'open' }))
    let vieja: Promise<void> = Promise.resolve()
    act(() => { vieja = h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { soltarVieja([grupo('vieja', null, [])]); await vieja })
    expect(h.result.current.groups.map((g) => g.id)).toEqual(['nueva'])
    expect(h.result.current.gruposCargados).toBe(true)
    lista = [{ id: 'p1', player_name: 'Toño', profiles: null }] as never
    h.rerender()
    expect(h.result.current.groups[0].players[0].playerName).toBe('Toño')
  })

  it('una lectura buena que llega antes de una nueva que falla se aplica (no queda «Sin matches aún»)', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    let soltarVieja: (f: Fila[]) => void = () => {}
    let fallarNueva: (e: Error) => void = () => {}
    vi.mocked(listGroups)
      .mockImplementationOnce(() => new Promise((r) => { soltarVieja = r as never }) as never)
      .mockImplementationOnce(() => new Promise((_, rej) => { fallarNueva = rej }) as never)
    const h = renderHook(() => useGroups({ tournament, players: [] as unknown as typeof players, tournamentStatus: 'open' }))
    let vieja: Promise<void> = Promise.resolve()
    let nueva: Promise<void> = Promise.resolve()
    act(() => { vieja = h.result.current.fetchGroups() })
    act(() => { nueva = h.result.current.fetchGroups() })
    await act(async () => { soltarVieja([grupo('buena', null, [])]); await vieja })
    await act(async () => { fallarNueva(new Error('sin señal')); await nueva })
    expect(h.result.current.groups.map((g) => g.id)).toEqual(['buena'])
    // La última falló: el motivo pre-clic queda a la ruta (gruposCargados false), pero la lista buena se ve.
    expect(h.result.current.gruposCargados).toBe(false)
    expect(h.result.current.errorAlCargarGrupos).toBe(true)
  })

  it('la nueva falla primero y la vieja llega después: se ve la lista pero no se da por buena', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    let soltarVieja: (f: Fila[]) => void = () => {}
    let fallarNueva: (e: Error) => void = () => {}
    vi.mocked(listGroups)
      .mockImplementationOnce(() => new Promise((r) => { soltarVieja = r as never }) as never)
      .mockImplementationOnce(() => new Promise((_, rej) => { fallarNueva = rej }) as never)
    const h = renderHook(() => useGroups({ tournament, players: [] as unknown as typeof players, tournamentStatus: 'open' }))
    let vieja: Promise<void> = Promise.resolve()
    let nueva: Promise<void> = Promise.resolve()
    act(() => { vieja = h.result.current.fetchGroups() })
    act(() => { nueva = h.result.current.fetchGroups() })
    await act(async () => { fallarNueva(new Error('sin señal')); await nueva })
    await act(async () => { soltarVieja([grupo('vieja', null, [])]); await vieja })
    expect(h.result.current.groups.map((g) => g.id)).toEqual(['vieja'])
    expect(h.result.current.gruposCargados).toBe(false)
    expect(h.result.current.errorAlCargarGrupos).toBe(true)
  })

  it('la vieja falla y la nueva llega buena: queda cargada, sin error ni aviso', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    let fallarVieja: (e: Error) => void = () => {}
    vi.mocked(listGroups)
      .mockImplementationOnce(() => new Promise((_, rej) => { fallarVieja = rej }) as never)
      .mockImplementationOnce(async () => [grupo('nueva', null, [])] as never)
    showError.mockClear()
    const h = renderHook(() => useGroups({ tournament, players: [] as unknown as typeof players, tournamentStatus: 'open' }))
    let vieja: Promise<void> = Promise.resolve()
    act(() => { vieja = h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { fallarVieja(new Error('sin señal')); await vieja })
    expect(h.result.current.groups.map((g) => g.id)).toEqual(['nueva'])
    expect(h.result.current.gruposCargados).toBe(true)
    expect(h.result.current.errorAlCargarGrupos).toBe(false)
    expect(showError).not.toHaveBeenCalled()
  })

  it('tras una lectura fallida, reintentar con éxito la da por buena y apaga el error', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    vi.mocked(listGroups)
      .mockImplementationOnce(async () => { throw new Error('sin señal') })
      .mockImplementationOnce(async () => [grupo('g1', null, [])] as never)
    const h = renderHook(() => useGroups({ tournament, players: [] as unknown as typeof players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    expect(h.result.current.errorAlCargarGrupos).toBe(true)
    await act(async () => { await h.result.current.fetchGroups() })
    expect(h.result.current.gruposCargados).toBe(true)
    expect(h.result.current.errorAlCargarGrupos).toBe(false)
  })

  it('mientras el reintento está en curso el error se apaga (la hoja no sigue ofreciendo «Reintentar»)', async () => {
    const { listGroups } = await import('@/lib/data/tournaments/groups')
    let soltar: (v: never) => void = () => {}
    vi.mocked(listGroups)
      .mockImplementationOnce(async () => { throw new Error('sin señal') })
      .mockImplementationOnce(() => new Promise<never>((r) => { soltar = r }))
    const h = renderHook(() => useGroups({ tournament, players: [] as unknown as typeof players, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    expect(h.result.current.errorAlCargarGrupos).toBe(true)
    let pendiente: Promise<void> = Promise.resolve()
    act(() => { pendiente = h.result.current.fetchGroups() })
    expect(h.result.current.errorAlCargarGrupos).toBe(false)
    expect(h.result.current.gruposCargados).toBe(false)
    await act(async () => { soltar([grupo('g1', null, [])] as never); await pendiente })
    expect(h.result.current.gruposCargados).toBe(true)
  })
})

describe('el nombre de un grupo, a mano', () => {
  beforeEach(() => { setGroupName.mockReset(); setGroupName.mockResolvedValue(undefined); showError.mockClear() })

  it('lo guarda y relee', async () => {
    filas = [grupo('Equipo 1', null, []), grupo('Equipo 2', null, [])]
    const h = await montar('open')
    let ok = false
    await act(async () => { ok = await h.result.current.handleRenameGroup('Equipo 2', 'Lamarca') })
    expect(ok).toBe(true)
    expect(setGroupName).toHaveBeenCalledWith(expect.anything(), 'Equipo 2', 'Lamarca')
  })

  it('un nombre que ya tiene otro grupo no se guarda: no se distinguirían en la salida ni en el tablero', async () => {
    filas = [grupo('Lamarca', null, []), grupo('Equipo 2', null, [])]
    const h = await montar('open')
    let ok = true
    await act(async () => { ok = await h.result.current.handleRenameGroup('Equipo 2', 'lamarca') })
    expect(ok).toBe(false)
    expect(setGroupName).not.toHaveBeenCalled()
    expect(showError).toHaveBeenCalledWith('Nombre repetido', expect.stringContaining('lamarca'))
  })

  it('en juego no se renombra (la tarjeta ya copió el nombre)', async () => {
    filas = [grupo('g1', 'r1', ['p1'])]
    const h = await montar('in_progress')
    let ok = true
    await act(async () => { ok = await h.result.current.handleRenameGroup('g1', 'Otro') })
    expect(ok).toBe(false)
    expect(setGroupName).not.toHaveBeenCalled()
  })

  it('si falla la escritura avisa y devuelve false', async () => {
    filas = [grupo('Equipo 1', null, [])]
    const h = await montar('open')
    setGroupName.mockRejectedValueOnce(new Error('No se guardó el nombre.'))
    let ok = true
    await act(async () => { ok = await h.result.current.handleRenameGroup('Equipo 1', 'Lamarca') })
    expect(ok).toBe(false)
    expect(showError).toHaveBeenCalledWith('No se guardó el nombre', 'Revisa tu conexión y reintenta.')
  })
})

describe('useGroups · el selector que deja a una pareja de 3 (trío de un scramble de parejas)', () => {
  const siete = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id, status: 'approved' }))
  const scramble = (handicap: unknown) => ({ id: 't1', slug: 's', format: 'scramble', formato_juego: 'scramble', team_config: { size: 2, handicap } }) as never
  async function montarScramble(handicap: unknown, comite: number | null) {
    filas = [grupo('g1', null, ['a', 'b']), grupo('g2', null, ['c', 'd']), { ...grupo('g3', null, ['e', 'f']), handicap_comite: comite }]
    const h = renderHook(() => useGroups({ tournament: scramble(handicap), players: siete as never, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    return h
  }
  beforeEach(() => { limpiarHandicapDelComite.mockClear(); showError.mockClear() })

  it('a una pareja con HCP del comité: entra, el HCP queda en null y se relee la caja', async () => {
    const h = await montarScramble({ modo: 'oficial' }, 9)
    const releer = vi.fn()
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g3', releer) })
    expect(assignPlayerToGroup).toHaveBeenCalledWith({}, 'g', 'g3')
    expect(limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['g3'])
    expect(releer).toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', expect.stringContaining('g3 ahora es de 3'))
  })

  it('personalizado de parejas: avisa que falta su HCP a mano', async () => {
    const h = await montarScramble({ modo: 'personalizado', porcentajes: [40, 10] }, null)
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g3') })
    expect(limpiarHandicapDelComite).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Falta el HCP del equipo', 'g3 ahora es de 3: fija su HCP a mano; sin él no se puede iniciar.')
  })

  it('a un grupo que no queda de 3: asignación normal, sin tocar el HCP', async () => {
    const h = await montarScramble({ modo: 'oficial' }, 9)
    filas = [...filas, grupo('g4', null, [])]
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g4') })
    expect(limpiarHandicapDelComite).not.toHaveBeenCalled()
    expect(showWarning).not.toHaveBeenCalledWith('Revisa el HCP del equipo', expect.anything())
  })

  // Ronda 2 de Fable (P1-B): el HCP que fijó el comité era de quienes integraban el equipo. Si sale el tercero, la
  // pareja que queda no puede seguir jugando con el número del trío.
  async function montarConTrio(comite: number | null) {
    filas = [grupo('g1', null, ['a', 'b']), grupo('g2', null, ['c', 'd']), { ...grupo('g3', null, ['e', 'f', 'g']), handicap_comite: comite }]
    const h = renderHook(() => useGroups({ tournament: scramble({ modo: 'oficial' }), players: siete as never, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    return h
  }

  it('el tercero sale a «Sin grupo»: el trío pierde su HCP del comité y se avisa', async () => {
    const h = await montarConTrio(4)
    const releer = vi.fn()
    await act(async () => { await h.result.current.handleAssignPlayer('g', '', releer) })
    expect(assignPlayerToGroup).toHaveBeenCalledWith({}, 'g', null)
    expect(limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['g3'])
    expect(releer).toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Revisa el HCP del equipo', 'Revisa el HCP de g3: cambió quién lo integra.')
  })

  it('el tercero pasa a otro grupo: el origen pierde su HCP del comité', async () => {
    const h = await montarConTrio(4)
    filas = [...filas, grupo('g4', null, [])]
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g4') })
    expect(limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['g3'])
  })

  it('P2-2: ubicarJugador lee el grupo real de la base (la pantalla puede estar vieja)', async () => {
    const h = await montarConTrio(4)
    // Otro teléfono movió a g de g3 a g2.
    filas = [grupo('g1', null, ['a', 'b']), { ...grupo('g2', null, ['c', 'd', 'g']), handicap_comite: 6 }, { ...grupo('g3', null, ['e', 'f']), handicap_comite: 4 }]
    let real: string | null | undefined
    await act(async () => { real = await h.result.current.ubicarJugador('g') })
    expect(real).toBe('g2')
    let nadie: string | null | undefined
    await act(async () => { nadie = await h.result.current.ubicarJugador('zz') })
    expect(nadie).toBeNull()
  })

  it('P2-2: desinscribir usa el grupo real leído antes de borrar la inscripción (el CASCADE ya sacó su fila)', async () => {
    const h = await montarConTrio(4)
    // La pantalla dice g3, pero estaba en g2; tras borrar la inscripción (ON DELETE CASCADE) ya no aparece en ninguno.
    filas = [grupo('g1', null, ['a', 'b']), { ...grupo('g2', null, ['c', 'd']), handicap_comite: 6 }, { ...grupo('g3', null, ['e', 'f']), handicap_comite: 4 }]
    await act(async () => { await h.result.current.removePlayerAndRebalance('g', { grupoId: 'g2' }) })
    expect(limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['g2'])
  })

  it('desinscribir al tercero (removePlayerAndRebalance): el trío pierde su HCP del comité', async () => {
    const h = await montarConTrio(4)
    const releer = vi.fn()
    filas = [grupo('g1', null, ['a', 'b']), grupo('g2', null, ['c', 'd']), { ...grupo('g3', null, ['e', 'f']), handicap_comite: 4 }]
    await act(async () => { await h.result.current.removePlayerAndRebalance('g', { onHandicapBorrado: releer }) })
    expect(limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['g3'])
    expect(releer).toHaveBeenCalled()
  })

  it('el tercero sale de un trío sin HCP del comité: no escribe nada', async () => {
    const h = await montarConTrio(null)
    await act(async () => { await h.result.current.handleAssignPlayer('g', '') })
    expect(limpiarHandicapDelComite).not.toHaveBeenCalled()
  })

  it('P2-C: un inscrito pendiente no cuenta para el trío (no dispara el camino del trío ni borra el HCP)', async () => {
    const conPendiente = [...siete.slice(0, 6), { id: 'g', status: 'pending' }]
    filas = [grupo('g1', null, ['a', 'b']), grupo('g2', null, ['c', 'd']), { ...grupo('g3', null, ['e', 'f']), handicap_comite: 9 }]
    const h = renderHook(() => useGroups({ tournament: scramble({ modo: 'oficial' }), players: conPendiente as never, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g3') })
    expect(showWarning).not.toHaveBeenCalledWith('Revisa el HCP del equipo', expect.stringContaining('ahora es de 3'))
  })

  it('P2-1: otro teléfono ya armó el trío: no se escribe, avisa «Ya hay un equipo de 3» y relee', async () => {
    const nueve = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((id) => ({ id, status: 'approved' }))
    // En la pantalla: tres parejas y g, h, i sin grupo. En la base: otro teléfono ya sumó h a g1 (el trío).
    filas = [grupo('g1', null, ['a', 'b']), grupo('g2', null, ['c', 'd']), grupo('g3', null, ['e', 'f'])]
    const h = renderHook(() => useGroups({ tournament: scramble({ modo: 'oficial' }), players: nueve as never, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    filas = [grupo('g1', null, ['a', 'b', 'h']), grupo('g2', null, ['c', 'd']), grupo('g3', null, ['e', 'f'])]
    const lecturas = vi.mocked((await import('@/lib/data/tournaments/groups')).listGroups).mock.calls.length
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g3') })
    expect(assignPlayerToGroup).not.toHaveBeenCalled()
    expect(showWarning).toHaveBeenCalledWith('Ya hay un equipo de 3', expect.any(String))
    expect(vi.mocked((await import('@/lib/data/tournaments/groups')).listGroups).mock.calls.length).toBeGreaterThan(lecturas + 1)
  })

  it('P2-1: el que sale del trío hacia otra pareja no cuenta como «otro trío» (su origen deja de serlo)', async () => {
    const nueve = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((id) => ({ id, status: 'approved' }))
    filas = [grupo('g1', null, ['a', 'b', 'g']), grupo('g2', null, ['c', 'd']), grupo('g3', null, ['e', 'f']), grupo('g4', null, ['h', 'i'])]
    const h = renderHook(() => useGroups({ tournament: scramble({ modo: 'oficial' }), players: nueve as never, tournamentStatus: 'open' }))
    await act(async () => { await h.result.current.fetchGroups() })
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g3') })
    expect(assignPlayerToGroup).toHaveBeenCalledWith({}, 'g', 'g3')
  })

  it('P2-E: decide con el destino recién leído, no con la pantalla (otro teléfono fijó el HCP)', async () => {
    const h = await montarScramble({ modo: 'oficial' }, null)
    // En la pantalla g3 no tiene HCP; en la base, otro teléfono ya le puso 9.
    filas = [grupo('g1', null, ['a', 'b']), grupo('g2', null, ['c', 'd']), { ...grupo('g3', null, ['e', 'f']), handicap_comite: 9 }]
    await act(async () => { await h.result.current.handleAssignPlayer('g', 'g3') })
    expect(limpiarHandicapDelComite).toHaveBeenCalledWith({}, ['g3'])
  })
})

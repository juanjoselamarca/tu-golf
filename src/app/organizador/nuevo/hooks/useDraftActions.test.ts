// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { createInitialConfig } from '@/lib/draft/initial-config'
import { useDraftStore } from '@/lib/draft/store'

const router = { replace: vi.fn(), push: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))

const data = vi.hoisted(() => ({
  createTournamentFromDraft: vi.fn(),
  saveDraftPartial: vi.fn(),
  fetchDraft: vi.fn(),
}))
vi.mock('@/lib/data/tournament-drafts', () => data)
const { captureError } = vi.hoisted(() => ({ captureError: vi.fn() }))
vi.mock('@/lib/error-tracking', () => ({ captureError }))

import { useDraftActions } from './useDraftActions'

// Varios tests reemplazan `flush` del store; los de LB-19 necesitan el real.
const realFlush = useDraftStore.getState().flush

beforeEach(() => {
  vi.clearAllMocks()
  useDraftStore.setState({ flush: realFlush })
  useDraftStore.getState().reset()
  window.localStorage.clear()
  data.saveDraftPartial.mockResolvedValue({ kind: 'ok', version: 2, config: createInitialConfig() })
})

afterEach(() => {
  useDraftStore.getState().reset()
  window.localStorage.clear()
})

function initStore(id = 'd1') {
  useDraftStore.getState().init(id, {
    config: createInitialConfig(),
    version: 1,
    collaborators: [{ user_id: 'u1', role: 'owner', name: 'Juanjo' }],
  })
}

describe('useDraftActions', () => {
  it('applyChangeManual aplica el partial como cambio manual optimista', () => {
    initStore()
    const { result } = renderHook(() => useDraftActions())

    act(() => result.current.applyChangeManual({ name: 'Copa del Club' }))

    const store = useDraftStore.getState()
    expect(store.config?.name).toBe('Copa del Club')
    expect(store.pendingChanges).toHaveLength(1)
    expect(store.pendingChanges[0].source).toBe('manual')
  })

  it('applyAssistantConfig toma la config y la VERSIÓN del server y conserva colaboradores', () => {
    initStore()
    const { result } = renderHook(() => useDraftActions())
    const next = { ...createInitialConfig(), name: 'Desde la IA', format: 'scramble' as const }

    act(() => result.current.applyAssistantConfig({}, next, 'Listo.', [], 7))

    const store = useDraftStore.getState()
    expect(store.config?.name).toBe('Desde la IA')
    expect(store.config?.format).toBe('scramble')
    expect(store.version).toBe(7)
    expect(store.collaborators).toEqual([{ user_id: 'u1', role: 'owner', name: 'Juanjo' }])
  })

  it('applyAssistantConfig con una versión vieja no revierte lo ya guardado', () => {
    initStore()
    useDraftStore.setState({ version: 9, config: { ...createInitialConfig(), name: 'Guardado v9' } })
    const { result } = renderHook(() => useDraftActions())

    act(() => result.current.applyAssistantConfig({}, { ...createInitialConfig(), name: 'Vieja' }, 'x', [], 9))

    expect(useDraftStore.getState().config?.name).toBe('Guardado v9')
    expect(useDraftStore.getState().version).toBe(9)
  })

  it('applyAssistantConfig sin borrador activo no hace nada', () => {
    const { result } = renderHook(() => useDraftActions())
    act(() => result.current.applyAssistantConfig({}, createInitialConfig(), 'x', [], 1))
    expect(useDraftStore.getState().config).toBeNull()
  })

  it('createTournament flushea el autosave ANTES de crear y navega al slug', async () => {
    initStore('d1')
    const calls: string[] = []
    useDraftStore.setState({
      flush: vi.fn(async () => {
        calls.push('flush')
      }),
    })
    data.createTournamentFromDraft.mockImplementation(async () => {
      calls.push('create')
      return { tournament_id: 't1', slug: 'copa-club' }
    })

    const { result } = renderHook(() => useDraftActions())
    await act(async () => {
      await result.current.createTournament()
    })

    expect(calls).toEqual(['flush', 'create'])
    expect(data.createTournamentFromDraft).toHaveBeenCalledWith('d1')
    expect(router.push).toHaveBeenCalledWith('/organizador/copa-club/jugadores?paso=inscritos')
  })

  it('createTournament: un borrador de un evento abierto sin él no se crea suelto, vuelve al evento', async () => {
    initStore('d1')
    window.localStorage.setItem('golfers:evento-del-borrador:d1', JSON.stringify({ nombre: 'LB Open', eventoCon: 'lb-ryder' }))
    const { result } = renderHook(() => useDraftActions())
    await act(async () => {
      await result.current.createTournament()
    })
    expect(data.createTournamentFromDraft).not.toHaveBeenCalled()
    expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=d1&evento=LB+Open&eventoCon=lb-ryder')
  })

  it('createTournament borra lo persistido del borrador solo cuando el torneo se creó', async () => {
    initStore('d1')
    useDraftStore.getState().applyChange({ name: 'Copa' }, 'manual')
    expect(window.localStorage.getItem('draft:d1:queue')).not.toBeNull()
    useDraftStore.setState({ flush: vi.fn(async () => useDraftStore.setState({ pendingChanges: [] })) })
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't1', slug: 'copa' })

    const { result } = renderHook(() => useDraftActions())
    await act(async () => {
      await result.current.createTournament()
    })

    expect(window.localStorage.getItem('draft:d1:queue')).toBeNull()
    expect(window.localStorage.getItem('draft:d1:invalid')).toBeNull()
  })

  it('LB-19: un cambio tardío durante y después de crear no manda PATCH al torneo ya creado', async () => {
    initStore('d1')
    let resolveCreate!: (v: { tournament_id: string; slug: string }) => void
    data.createTournamentFromDraft.mockImplementation(
      () => new Promise((r) => { resolveCreate = r }),
    )
    const { result } = renderHook(() => useDraftActions())
    let creating!: Promise<void>
    act(() => { creating = result.current.createTournament() })
    await vi.waitFor(() => expect(data.createTournamentFromDraft).toHaveBeenCalled())

    // Blur del nombre mientras el server convierte el borrador.
    act(() => useDraftStore.getState().applyChange({ name: 'Durante' }, 'manual'))
    await new Promise((r) => setTimeout(r, 700))
    expect(data.saveDraftPartial).not.toHaveBeenCalled()

    await act(async () => {
      resolveCreate({ tournament_id: 't1', slug: 'copa' })
      await creating
    })
    // Efecto o blur tardío antes de que el editor se desmonte.
    act(() => useDraftStore.getState().applyChange({ name: 'Después' }, 'manual'))
    await new Promise((r) => setTimeout(r, 700))

    expect(data.saveDraftPartial).not.toHaveBeenCalled()
    expect(useDraftStore.getState().lastError).toBeNull()
    expect(router.push).toHaveBeenCalledWith('/organizador/copa/jugadores?paso=inscritos')
  })

  it('LB-19: la respuesta tardía de crear no cierra otro borrador que se abrió mientras tanto', async () => {
    initStore('d1')
    let resolveCreate!: (v: { tournament_id: string; slug: string }) => void
    data.createTournamentFromDraft.mockImplementation(
      () => new Promise((r) => { resolveCreate = r }),
    )
    const { result } = renderHook(() => useDraftActions())
    let creating!: Promise<void>
    act(() => { creating = result.current.createTournament() })
    await vi.waitFor(() => expect(data.createTournamentFromDraft).toHaveBeenCalled())

    useDraftStore.getState().reset()
    initStore('d2')
    act(() => useDraftStore.getState().applyChange({ name: 'Otro borrador' }, 'manual'))
    await act(async () => {
      resolveCreate({ tournament_id: 't1', slug: 'copa' })
      await creating
    })

    expect(window.localStorage.getItem('draft:d2:queue')).not.toBeNull()
    await vi.waitFor(() => expect(data.saveDraftPartial).toHaveBeenCalledTimes(1))
    expect(data.saveDraftPartial.mock.calls[0][0].partial).toEqual({ name: 'Otro borrador' })
  })

  it('LB-19: si crear falla, lo editado durante la creación se guarda igual', async () => {
    initStore('d1')
    let rejectCreate!: (e: Error) => void
    data.createTournamentFromDraft.mockImplementation(
      () => new Promise((_, rej) => { rejectCreate = rej }),
    )
    const { result } = renderHook(() => useDraftActions())
    let creating!: Promise<void>
    act(() => { creating = result.current.createTournament() })
    await vi.waitFor(() => expect(data.createTournamentFromDraft).toHaveBeenCalled())
    act(() => useDraftStore.getState().applyChange({ name: 'Durante' }, 'manual'))

    await act(async () => {
      rejectCreate(new Error('Falta la cancha'))
      await expect(creating).rejects.toThrow('Falta la cancha')
    })
    await vi.waitFor(() => expect(data.saveDraftPartial).toHaveBeenCalledTimes(1))
    expect(data.saveDraftPartial.mock.calls[0][0].partial).toEqual({ name: 'Durante' })
  })

  it('createTournament propaga el error del server (el footer lo muestra)', async () => {
    initStore('d1')
    useDraftStore.setState({ flush: vi.fn(async () => {}) })
    data.createTournamentFromDraft.mockRejectedValue(new Error('Falta la cancha'))

    const { result } = renderHook(() => useDraftActions())
    await expect(result.current.createTournament()).rejects.toThrow('Falta la cancha')
    expect(router.push).not.toHaveBeenCalled()
  })

  it('createTournament frena si quedaron cambios sin guardar después del flush', async () => {
    initStore('d1')
    // El autosave no pudo confirmar: la cola sigue con cambios.
    useDraftStore.getState().applyChange({ name: 'Copa' }, 'manual')
    useDraftStore.setState({ flush: vi.fn(async () => {}) })

    const { result } = renderHook(() => useDraftActions())
    await expect(result.current.createTournament()).rejects.toThrow(/No se pudieron guardar/)
    expect(data.createTournamentFromDraft).not.toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
  })

  it('createTournament con un campo que no pasa el schema frena y nombra el campo', async () => {
    initStore('d1')
    useDraftStore.getState().applyChange({ prizes: [{ id: 'p1', type: 'special', description: '' }] }, 'manual')
    useDraftStore.setState({ flush: vi.fn(async () => {}) })

    const { result } = renderHook(() => useDraftActions())
    await expect(result.current.createTournament()).rejects.toThrow(
      'Hay campos por corregir: Premio 1 · descripción: obligatorio',
    )
    expect(data.createTournamentFromDraft).not.toHaveBeenCalled()
  })

  it('createTournament con un cambio rechazado por el server lanza el motivo del server', async () => {
    initStore('d1')
    useDraftStore.getState().applyChange({ name: '' }, 'manual')
    useDraftStore.setState({
      flush: vi.fn(async () => {}),
      pendingChanges: useDraftStore.getState().pendingChanges.map((c) => ({ ...c, rejected: 'name vacío' })),
      lastError: 'name vacío',
      syncStatus: 'rejected',
    })

    const { result } = renderHook(() => useDraftActions())
    await expect(result.current.createTournament()).rejects.toThrow('name vacío')
    expect(data.createTournamentFromDraft).not.toHaveBeenCalled()
  })

  it('applyAssistantConfig no pisa lo que el organizador está escribiendo', () => {
    initStore()
    const { result } = renderHook(() => useDraftActions())
    act(() => result.current.applyChangeManual({ name: 'Copa del Cl' }))

    const next = { ...createInitialConfig(), name: '', format: 'scramble' as const }
    act(() => result.current.applyAssistantConfig({}, next, 'Listo.', [], 2))

    const store = useDraftStore.getState()
    expect(store.config?.format).toBe('scramble')
    expect(store.config?.name).toBe('Copa del Cl')
    expect(store.pendingChanges).toHaveLength(1)
  })

  it('createTournament sin borrador activo no llama al server', async () => {
    const { result } = renderHook(() => useDraftActions())
    await act(async () => {
      await result.current.createTournament()
    })
    expect(data.createTournamentFromDraft).not.toHaveBeenCalled()
  })
})

describe('useDraftActions en un «Evento de dos formatos»', () => {
  const PRIMERO = { id: 't-ryder', slug: 'lb-ryder', name: 'Ryder', course_id: 'c1', date_start: '2026-12-10', hole_count: 9 as const, hoyo_inicio: 1, formato_juego: 'match_play', format: null }
  let fetchSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    useDraftStore.setState({ flush: vi.fn(async () => {}) })
    fetchSpy = vi.spyOn(globalThis, 'fetch')
  })
  afterEach(() => fetchSpy.mockRestore())

  it('crear el primero lleva al editor del segundo, con el nombre del evento y el primero en la URL', async () => {
    initStore('d1')
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't-ryder', slug: 'lb-ryder' })
    const { result } = renderHook(() => useDraftActions({ paso: 'primero', nombre: 'LB Open 2026' }))
    await act(async () => { await result.current.createTournament() })
    expect(fetchSpy).not.toHaveBeenCalled()
    const url = new URL(router.push.mock.calls[0][0] as string, 'http://x')
    expect(url.pathname).toBe('/organizador/nuevo')
    expect(url.searchParams.get('evento')).toBe('LB Open 2026')
    expect(url.searchParams.get('eventoCon')).toBe('lb-ryder')
  })

  it('crear el segundo lo vincula al primero (el primero arriba); sin el slug del evento en la respuesta, va a Preparar de su panel', async () => {
    initStore('d2')
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't-ph', slug: 'lb-padre-hijo' })
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ vinculo: {}, candidatos: [] }), { status: 200 }))
    const { result } = renderHook(() => useDraftActions({ paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }))
    await act(async () => { await result.current.createTournament() })
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/torneos/lb-padre-hijo/dos-formatos')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ otroTorneoId: 't-ryder', nombre: 'LB Open 2026', esteArriba: false })
    expect(router.push).toHaveBeenCalledWith('/organizador/lb-padre-hijo/jugadores?paso=preparar')
  })

  it('unidos y con el evento en la respuesta: cae en el panel del evento, con los dos torneos juntos', async () => {
    initStore('d2')
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't-ph', slug: 'lb-padre-hijo' })
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ vinculo: { slug: 'lb-open-2026' }, candidatos: [] }), { status: 200 }))
    const { result } = renderHook(() => useDraftActions({ paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }))
    await act(async () => { await result.current.createTournament() })
    expect(router.push).toHaveBeenCalledWith('/organizador/evento/lb-open-2026')
  })

  it('si el vínculo falla, el torneo ya existe: va a su panel con la unión pendiente marcada', async () => {
    initStore('d2')
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't-ph', slug: 'lb-padre-hijo' })
    fetchSpy.mockRejectedValue(new TypeError('Failed to fetch'))
    const { result } = renderHook(() => useDraftActions({ paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }))
    await act(async () => { await result.current.createTournament() })
    const url = new URL(router.push.mock.calls[0][0] as string, 'http://x')
    expect(url.pathname).toBe('/organizador/lb-padre-hijo/jugadores')
    expect(url.searchParams.get('paso')).toBe('preparar')
    expect(url.searchParams.get('unirCon')).toBe('t-ryder')
    expect(url.searchParams.get('evento')).toBe('LB Open 2026')
  })

  it('un 409 (el primero ya está en otro evento) también deja la unión pendiente', async () => {
    initStore('d2')
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't-ph', slug: 'lb-padre-hijo' })
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: 'ya_vinculado' }), { status: 409 }))
    const { result } = renderHook(() => useDraftActions({ paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }))
    await act(async () => { await result.current.createTournament() })
    expect(new URL(router.push.mock.calls[0][0] as string, 'http://x').searchParams.get('unirCon')).toBe('t-ryder')
  })

  it('the admin cap is a business answer, not a failure: pending union and nothing reported', async () => {
    initStore('d2')
    data.createTournamentFromDraft.mockResolvedValue({ tournament_id: 't-ph', slug: 'lb-padre-hijo' })
    fetchSpy.mockResolvedValue(new Response(JSON.stringify({ error: 'tope_admins' }), { status: 409 }))
    captureError.mockClear()
    const { result } = renderHook(() => useDraftActions({ paso: 'segundo', nombre: 'LB Open 2026', primero: PRIMERO }))
    await act(async () => { await result.current.createTournament() })
    expect(new URL(router.push.mock.calls[0][0] as string, 'http://x').searchParams.get('unirCon')).toBe('t-ryder')
    expect(captureError).not.toHaveBeenCalled()
  })
})

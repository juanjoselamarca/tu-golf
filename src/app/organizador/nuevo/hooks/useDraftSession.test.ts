// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { createInitialConfig } from '@/lib/draft/initial-config'
import { useDraftStore } from '@/lib/draft/store'
import type { DraftRecord } from '@/lib/data/tournament-drafts'
import { TOURNAMENT_TEMPLATES } from '../tournament-templates'

const router = { replace: vi.fn(), push: vi.fn() }
vi.mock('next/navigation', () => ({ useRouter: () => router }))

const data = vi.hoisted(() => ({
  fetchDraft: vi.fn(),
  createDraft: vi.fn(),
  duplicateDraftFromTournament: vi.fn(),
  saveDraftPartial: vi.fn(),
}))
vi.mock('@/lib/data/tournament-drafts', () => data)

import { eventoRecordadoDelBorrador, recordarEventoDelBorrador } from '../evento-del-borrador'
import { useDraftSession } from './useDraftSession'
import { modoSinElegir } from '@/golf/tournament-modo'

function record(id: string, over: Partial<DraftRecord> = {}): DraftRecord {
  return { id, config: createInitialConfig(), version: 1, collaborators: [], ...over }
}

beforeEach(() => {
  vi.clearAllMocks()
  useDraftStore.getState().reset()
  window.localStorage.clear()
  data.saveDraftPartial.mockResolvedValue({ kind: 'ok', version: 2, config: createInitialConfig() })
})

afterEach(() => {
  useDraftStore.getState().reset()
  window.localStorage.clear()
})

describe('useDraftSession — carga por URL', () => {
  it('con initialDraftId carga el borrador al store y no muestra el modal', async () => {
    data.fetchDraft.mockResolvedValue(
      record('d1', { version: 7, collaborators: [{ user_id: 'u1', role: 'owner', name: 'Juanjo' }] }),
    )

    const { result } = renderHook(() => useDraftSession('d1'))

    expect(result.current.showStartModal).toBe(false)
    expect(result.current.loading).toBe(true)

    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(data.fetchDraft).toHaveBeenCalledWith('d1')
    const store = useDraftStore.getState()
    expect(store.draftId).toBe('d1')
    expect(store.version).toBe(7)
    expect(store.collaborators).toEqual([{ user_id: 'u1', role: 'owner', name: 'Juanjo' }])
    expect(result.current.loadError).toBeNull()
  })

  it('con un guardado en camino, espera a que termine antes de leer el borrador', async () => {
    data.fetchDraft.mockResolvedValue(record('d1'))
    const anterior = renderHook(() => useDraftSession('d1'))
    await waitFor(() => expect(anterior.result.current.loading).toBe(false))
    let terminar: (r: unknown) => void = () => undefined
    data.saveDraftPartial.mockReturnValue(new Promise((listo) => { terminar = listo }))
    act(() => {
      useDraftStore.getState().applyChange({ name: 'Copa' }, 'manual')
      void useDraftStore.getState().flush()
    })
    anterior.unmount()
    data.fetchDraft.mockClear()
    const guardado = { ...createInitialConfig(), name: 'Copa' }
    data.fetchDraft.mockResolvedValue(record('d1', { version: 2, config: guardado }))

    const { result } = renderHook(() => useDraftSession('d1'))
    await act(async () => { await Promise.resolve() })
    expect(data.fetchDraft).not.toHaveBeenCalled()

    await act(async () => terminar({ kind: 'ok', version: 2, config: guardado }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(useDraftStore.getState().config?.name).toBe('Copa')
  })

  it('si la carga falla, expone el mensaje del server', async () => {
    data.fetchDraft.mockRejectedValue(new Error('No encontrado'))

    const { result } = renderHook(() => useDraftSession('missing'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.loadError).toBe('No encontrado')
    expect(useDraftStore.getState().draftId).toBeNull()
  })

  it('sin initialDraftId muestra el modal y no llama al server', () => {
    const { result } = renderHook(() => useDraftSession(undefined))
    expect(result.current.showStartModal).toBe(true)
    expect(result.current.loading).toBe(false)
    expect(data.fetchDraft).not.toHaveBeenCalled()
  })

  it('al desmontar limpia el store', async () => {
    data.fetchDraft.mockResolvedValue(record('d1'))
    const { result, unmount } = renderHook(() => useDraftSession('d1'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(useDraftStore.getState().draftId).toBe('d1')

    unmount()

    expect(useDraftStore.getState().draftId).toBeNull()
  })
})

describe('useDraftSession — salir de la página y volver', () => {
  it('beforeunload pregunta solo si hay cola o campos inválidos', async () => {
    data.fetchDraft.mockResolvedValue(record('d1'))
    const { result } = renderHook(() => useDraftSession('d1'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const fire = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(fire()).toBe(false)

    act(() => useDraftStore.getState().applyChange({ name: 'Sin guardar' }, 'manual'))
    expect(fire()).toBe(true)
  })

  it('al volver a la pestaña con la sesión vencida u offline, reintenta el autosave sin esperar el backoff', async () => {
    data.fetchDraft.mockResolvedValue(record('d1'))
    const { result } = renderHook(() => useDraftSession('d1'))
    await waitFor(() => expect(result.current.loading).toBe(false))

    const flush = vi.fn(async () => {})
    act(() => {
      useDraftStore.getState().applyChange({ name: 'Copa' }, 'manual')
      useDraftStore.setState({ flush, syncStatus: 'auth' })
    })
    window.dispatchEvent(new Event('focus'))
    expect(flush).toHaveBeenCalledTimes(1)

    act(() => useDraftStore.setState({ syncStatus: 'syncing' }))
    window.dispatchEvent(new Event('focus'))
    expect(flush).toHaveBeenCalledTimes(1)
  })
})

describe('useDraftSession — modal de arranque', () => {
  it('empezar desde cero: crea, refleja el id en la URL y carga el borrador', async () => {
    data.createDraft.mockResolvedValue(record('new1'))
    data.fetchDraft.mockResolvedValue(record('new1', { version: 1 }))

    const { result } = renderHook(() => useDraftSession(undefined))
    await act(async () => {
      await result.current.startFromScratch()
    })

    expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=new1')
    expect(result.current.showStartModal).toBe(false)
    await waitFor(() => expect(useDraftStore.getState().draftId).toBe('new1'))
    expect(result.current.creating).toBe(false)
    // Sin plantilla, la config queda tal cual vino del server.
    expect(useDraftStore.getState().pendingChanges).toHaveLength(0)
  })

  it('empezar con plantilla: aplica formato, modo y hoyos UNA vez cargado el borrador', async () => {
    const scramble = TOURNAMENT_TEMPLATES.find((t) => t.format === 'scramble')!
    const config = createInitialConfig()
    config.rounds = [{ ...config.rounds[0], hole_count: 9 }]
    data.createDraft.mockResolvedValue(record('tpl1'))
    data.fetchDraft.mockResolvedValue(record('tpl1', { config }))

    const { result } = renderHook(() => useDraftSession(undefined))
    await act(async () => {
      await result.current.startFromTemplate(scramble)
    })

    await waitFor(() => expect(useDraftStore.getState().draftId).toBe('tpl1'))
    const store = useDraftStore.getState()
    expect(store.config?.format).toBe('scramble')
    expect(store.config?.modo).toBe('neto')
    expect(store.config?.rounds[0].hole_count).toBe(18)
    // La plantilla entra por applyChange: queda encolada para el autosave.
    expect(store.pendingChanges).toHaveLength(1)
  })

  it('duplicar desde torneo: usa el endpoint de duplicado', async () => {
    data.duplicateDraftFromTournament.mockResolvedValue(record('dup1'))
    data.fetchDraft.mockResolvedValue(record('dup1'))

    const { result } = renderHook(() => useDraftSession(undefined))
    await act(async () => {
      await result.current.duplicateFromTournament('t-99')
    })

    expect(data.duplicateDraftFromTournament).toHaveBeenCalledWith('t-99')
    expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=dup1')
    await waitFor(() => expect(useDraftStore.getState().draftId).toBe('dup1'))
  })

  it('si crear falla, el modal sigue abierto con el error y sin spinner', async () => {
    data.createDraft.mockRejectedValue(new Error('Sin cupo'))

    const { result } = renderHook(() => useDraftSession(undefined))
    await act(async () => {
      await result.current.startFromScratch()
    })

    expect(result.current.showStartModal).toBe(true)
    expect(result.current.loadError).toBe('Sin cupo')
    expect(result.current.creating).toBe(false)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('reanudar un borrador: cierra el modal y carga ese id', async () => {
    data.fetchDraft.mockResolvedValue(record('old1'))

    const { result } = renderHook(() => useDraftSession(undefined))
    act(() => {
      result.current.resumeDraft('old1')
    })

    expect(result.current.showStartModal).toBe(false)
    expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=old1')
    await waitFor(() => expect(useDraftStore.getState().draftId).toBe('old1'))
  })
})

describe('useDraftSession — arranque directo', () => {
  const cero = { tipo: 'cero', borradorId: null } as const

  it('desde cero: crea UN borrador (también con los effects repetidos de StrictMode) y no pregunta nada', async () => {
    data.createDraft.mockResolvedValue(record('a1'))
    data.fetchDraft.mockResolvedValue(record('a1'))
    const { result } = renderHook(() => useDraftSession(undefined, null, cero), { wrapper: StrictMode })
    expect(result.current.showStartModal).toBe(false)
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(data.createDraft).toHaveBeenCalledTimes(1)
    expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=a1')
  })

  it('con un borrador en blanco, lo reusa en vez de crear otro; y si era de un evento, deja de serlo', async () => {
    recordarEventoDelBorrador('b1', { paso: 'primero', nombre: 'LB Open' })
    data.fetchDraft.mockResolvedValue(record('b1'))
    const { result } = renderHook(() => useDraftSession(undefined, null, { tipo: 'cero', borradorId: 'b1' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(data.createDraft).not.toHaveBeenCalled()
    expect(eventoRecordadoDelBorrador('b1')).toBeNull()
  })

  it('repetir: duplica ese torneo', async () => {
    data.duplicateDraftFromTournament.mockResolvedValue(record('r1'))
    data.fetchDraft.mockResolvedValue(record('r1'))
    const { result } = renderHook(() => useDraftSession(undefined, null, { tipo: 'repetir', torneoId: 't1' }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(data.duplicateDraftFromTournament).toHaveBeenCalledWith('t1')
    expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=r1')
  })

  it('el segundo del evento parte con la cancha y la fecha del primero', async () => {
    const primero = { id: 't1', slug: 'ryder', name: 'Ryder', course_id: '6437dc6e-7f65-4e49-9e5b-e60e69f8a796', date_start: '2026-12-20', hole_count: 18 as const, hoyo_inicio: 1, formato_juego: 'match_play', format: null }
    data.createDraft.mockResolvedValue(record('s1'))
    data.fetchDraft.mockResolvedValue(record('s1'))
    const { result } = renderHook(() => useDraftSession(undefined, { paso: 'segundo', nombre: 'LB', primero }, { tipo: 'junto', borradorId: null }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    const config = useDraftStore.getState().config
    expect(config?.date_start).toBe('2026-12-20')
    expect(config?.rounds[0].course_id).toBe(primero.course_id)
  })

  it('si no se puede crear, muestra las formas de empezar con el error', async () => {
    data.createDraft.mockRejectedValue(new Error('Demasiados intentos'))
    const { result } = renderHook(() => useDraftSession(undefined, null, cero))
    await waitFor(() => expect(result.current.showStartModal).toBe(true))
    expect(result.current.loadError).toBe('Demasiados intentos')
    expect(result.current.volverAlBorrador).toBeUndefined()
  })

  it('si el borrador que se abrió solo no carga, muestra las formas de empezar con el error (no un texto sin salida)', async () => {
    data.fetchDraft.mockRejectedValue(new Error('No existe'))
    const { result } = renderHook(() => useDraftSession(undefined, null, { tipo: 'cero', borradorId: 'b1' }))
    await waitFor(() => expect(result.current.showStartModal).toBe(true))
    expect(result.current.loadError).toBe('No existe')
    expect(result.current.volverAlBorrador).toBeUndefined()
  })

  it('si se va antes de que termine de crear, no lo trae de vuelta', async () => {
    let crear: (d: DraftRecord) => void = () => {}
    data.createDraft.mockReturnValue(new Promise<DraftRecord>((ok) => { crear = ok }))
    const { unmount } = renderHook(() => useDraftSession(undefined, null, cero))
    unmount()
    await act(async () => { crear(record('a1')) })
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('otras formas: la plantilla va sobre el borrador en blanco abierto; con algo escrito, abre otro', async () => {
    const scramble = TOURNAMENT_TEMPLATES.find((t) => t.format === 'scramble')!
    data.createDraft.mockResolvedValue(record('a1'))
    data.fetchDraft.mockImplementation(async (id: string) => record(id))
    const { result } = renderHook(() => useDraftSession(undefined, null, cero))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(() => result.current.verOtrasFormas())
    expect(result.current.showStartModal).toBe(true)
    await act(() => result.current.startFromTemplate(scramble))
    expect(result.current.showStartModal).toBe(false)
    expect(data.createDraft).toHaveBeenCalledTimes(1)
    expect(useDraftStore.getState().config?.format).toBe('scramble')

    data.createDraft.mockResolvedValue(record('a2'))
    await act(() => result.current.verOtrasFormas())
    await act(() => result.current.startFromScratch())
    expect(data.createDraft).toHaveBeenCalledTimes(2)
    await waitFor(() => expect(useDraftStore.getState().draftId).toBe('a2'))
  })

  it('desde cero: con el borrador sin tocar vuelve a él; con Gross ya elegido, abre otro con el modo sin elegir', async () => {
    data.createDraft.mockResolvedValue(record('a1'))
    data.fetchDraft.mockImplementation(async (id: string) => record(id))
    const { result } = renderHook(() => useDraftSession(undefined, null, cero))
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(() => result.current.verOtrasFormas())
    await act(() => result.current.startFromScratch())
    expect(data.createDraft).toHaveBeenCalledTimes(1)
    expect(result.current.showStartModal).toBe(false)

    act(() => useDraftStore.getState().applyChange({ modo: 'gross' }, 'manual'))
    data.createDraft.mockResolvedValue(record('a2'))
    await act(() => result.current.verOtrasFormas())
    await act(() => result.current.startFromScratch())
    await waitFor(() => expect(useDraftStore.getState().draftId).toBe('a2'))
    expect(modoSinElegir(useDraftStore.getState().config!)).toBe(true)
  })
})

describe('useDraftSession — el borrador recuerda su «Evento de dos formatos»', () => {
  const PRIMERO = { id: 't1', slug: 'lb-ryder', name: 'Ryder', course_id: null, date_start: null, hole_count: 9 as const, hoyo_inicio: 1, formato_juego: null, format: null }

  it('abierto dentro del evento y retomado después sin él (Mis Torneos, sesión vencida): vuelve a la URL del evento', async () => {
    data.fetchDraft.mockResolvedValue(record('d2'))
    const dentro = renderHook(() => useDraftSession('d2', { paso: 'segundo', nombre: 'LB Open', primero: PRIMERO }))
    await waitFor(() => expect(dentro.result.current.loading).toBe(false))
    expect(router.replace).not.toHaveBeenCalled()
    dentro.unmount()

    renderHook(() => useDraftSession('d2'))
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/organizador/nuevo?draft=d2&evento=LB+Open&eventoCon=lb-ryder'))
  })

  it('mientras viaja la redirección al evento, sigue cargando (el editor no se muestra suelto)', async () => {
    window.localStorage.setItem('golfers:evento-del-borrador:d4', JSON.stringify({ nombre: 'LB Open' }))
    data.fetchDraft.mockResolvedValue(record('d4'))
    const { result } = renderHook(() => useDraftSession('d4'))
    await waitFor(() => expect(data.fetchDraft).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(result.current.loading).toBe(true)
  })

  it('un borrador que nunca fue de un evento se abre suelto, sin redirigir', async () => {
    data.fetchDraft.mockResolvedValue(record('d3'))
    const { result } = renderHook(() => useDraftSession('d3'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(router.replace).not.toHaveBeenCalled()
  })
})

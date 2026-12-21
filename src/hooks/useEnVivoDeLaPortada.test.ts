import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'

// El polling a mano: cada `ciclo()` es una vuelta del `/live`; `enabled` queda a la vista para ver si se apagó.
const poll = vi.hoisted(() => ({ fn: null as null | (() => Promise<void>), enabled: true, respuestas: [] as unknown[] }))
vi.mock('@/hooks/ronda/useLivePoll', () => ({
  useLivePoll: (fn: () => Promise<void>, o: { enabled?: boolean }) => { poll.fn = fn; poll.enabled = o.enabled !== false },
}))
const refresh = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('@/lib/data/tournaments/en-vivo-api', () => ({ loadTorneoEnVivo: async () => poll.respuestas.shift() }))

import { FALLOS_PASAJEROS_HASTA_SOLTAR, VIGENCIA_DE_LO_GUARDADO_MS, olvidarLoUltimoDelEnVivo, useEnVivoDeLaPortada } from './useEnVivoDeLaPortada'

const armado = (marcador: number, armadoEn: number, live = true, status = live ? 'in_progress' : 'closed') => ({ marcador, armadoEn, tournament: { live, status } })
const ciclo = (r: unknown) => act(async () => { poll.respuestas.push(r); await poll.fn?.() })
afterEach(() => { olvidarLoUltimoDelEnVivo(); vi.useRealTimers() })

describe('useEnVivoDeLaPortada', () => {
  it('antes de iniciar: muestra el 0 a 0 y sigue consultando (nunca se congela); sin señal sigue probando', async () => {
    refresh.mockClear()
    const a = renderHook(() => useEnVivoDeLaPortada('ryder-antes', { antes: true }))
    await ciclo({ status: 'transient' })
    expect(poll.enabled).toBe(true)
    await ciclo({ status: 'ok', data: armado(0, 100, false, 'open') })
    expect(a.result.current.data).toEqual(armado(0, 100, false, 'open'))
    expect(poll.enabled).toBe(true)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('antes de iniciar y el armado ya está en juego: recarga la portada una sola vez', async () => {
    refresh.mockClear()
    renderHook(() => useEnVivoDeLaPortada('ryder-empieza', { antes: true }))
    await ciclo({ status: 'ok', data: armado(0, 100, false, 'open') })
    await ciclo({ status: 'ok', data: armado(0, 200, true, 'in_progress') })
    await ciclo({ status: 'ok', data: armado(1, 300, true, 'in_progress') })
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('lo guardado a media ronda no se pinta como final, y rendirse ante fallos pasajeros no apaga el polling del final', async () => {
    const enJuego = renderHook(() => useEnVivoDeLaPortada('ryder'))
    await ciclo({ status: 'ok', data: armado(3, 100) })
    enJuego.unmount()

    const final = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    expect(final.result.current.data).toBeNull()
    for (let i = 0; i < FALLOS_PASAJEROS_HASTA_SOLTAR; i++) await ciclo({ status: 'transient' })
    expect(final.result.current.respondio).toBe(true)
    expect(poll.enabled).toBe(true)
    await ciclo({ status: 'ok', data: armado(5, 200, false) })
    expect(final.result.current.data).toEqual(armado(5, 200, false))
    expect(poll.enabled).toBe(false)
  })

  it('lo leído ya terminado sí se pinta al volver a la portada del torneo terminado', async () => {
    const a = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    await ciclo({ status: 'ok', data: armado(5, 200, false) })
    a.unmount()
    const b = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    expect(b.result.current).toMatchObject({ data: armado(5, 200, false), respondio: true })
  })

  it('nunca hacia atrás: un armado más viejo que el mostrado (CDN) se descarta, también frente a lo guardado', async () => {
    const a = renderHook(() => useEnVivoDeLaPortada('ryder'))
    await ciclo({ status: 'ok', data: armado(3, 200) })
    await ciclo({ status: 'ok', data: armado(2, 100) })
    expect(a.result.current.data).toEqual(armado(3, 200))
    a.unmount()
    const b = renderHook(() => useEnVivoDeLaPortada('ryder'))
    await ciclo({ status: 'ok', data: armado(2, 150) })
    expect(b.result.current.data).toEqual(armado(3, 200))
    await ciclo({ status: 'ok', data: armado(4, 300) })
    expect(b.result.current.data).toEqual(armado(4, 300))
  })

  it(`lo guardado caduca a los ${VIGENCIA_DE_LO_GUARDADO_MS / 60_000} min: no se muestra un marcador viejo bajo «EN VIVO»`, async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const a = renderHook(() => useEnVivoDeLaPortada('ryder'))
    await ciclo({ status: 'ok', data: armado(3, 100) })
    a.unmount()
    vi.setSystemTime(Date.now() + VIGENCIA_DE_LO_GUARDADO_MS + 1)
    const b = renderHook(() => useEnVivoDeLaPortada('ryder'))
    expect(b.result.current).toMatchObject({ data: null, respondio: false })
  })

  it('torneo terminado: un armado del CDN aún en juego (de antes del cierre) no apaga el polling ni queda como final', async () => {
    const a = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    await ciclo({ status: 'ok', data: armado(4, 100, true) })
    expect(poll.enabled).toBe(true)
    a.unmount()
    const b = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    expect(b.result.current.data).toBeNull()
    await ciclo({ status: 'ok', data: armado(5, 200, false) })
    expect(poll.enabled).toBe(false)
  })

  it('torneo terminado: un `error` (portal cautivo) suelta el hueco pero sigue consultando; `not_found` corta', async () => {
    const a = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    await ciclo({ status: 'error' })
    expect(a.result.current.respondio).toBe(true)
    expect(poll.enabled).toBe(true)
    await ciclo({ status: 'not_found' })
    expect(poll.enabled).toBe(false)
  })

  it('con la portada abierta, pasado el plazo sin dato nuevo (sin señal al desbloquear) se suelta el marcador viejo', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const a = renderHook(() => useEnVivoDeLaPortada('ryder'))
    await ciclo({ status: 'ok', data: armado(3, 100) })
    await ciclo({ status: 'transient' })
    expect(a.result.current.data).toEqual(armado(3, 100))
    vi.setSystemTime(Date.now() + VIGENCIA_DE_LO_GUARDADO_MS + 1)
    await ciclo({ status: 'transient' })
    expect(a.result.current.data).toBeNull()
  })

  it('un resultado final no caduca: con el torneo terminado y sin señal, se sigue mostrando', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const a = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    await ciclo({ status: 'ok', data: armado(5, 200, false) })
    a.unmount()
    vi.setSystemTime(Date.now() + VIGENCIA_DE_LO_GUARDADO_MS + 1)
    const b = renderHook(() => useEnVivoDeLaPortada('ryder', { final: true }))
    expect(b.result.current.data).toEqual(armado(5, 200, false))
  })

  it('sin señal con un marcador en pantalla: lo dice y guarda de qué hora es lo que se ve; vuelve la señal y se apaga', async () => {
    const h = renderHook(() => useEnVivoDeLaPortada('sin-senal'))
    expect(h.result.current.sinSenal).toBe(false)
    await ciclo({ status: 'transient' })
    expect(h.result.current.sinSenal).toBe(false) // sin nada en pantalla no hay «marcador de las…»
    await ciclo({ status: 'ok', data: armado(3, 100) })
    const recibido = h.result.current.recibidoEn
    expect(recibido).not.toBeNull()
    await ciclo({ status: 'transient' })
    expect(h.result.current.sinSenal).toBe(true)
    expect(h.result.current.recibidoEn).toBe(recibido)
    await ciclo({ status: 'ok', data: armado(4, 200) })
    expect(h.result.current.sinSenal).toBe(false)
  })
})

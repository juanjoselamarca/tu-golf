import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useActualizacionEnVivo } from './useActualizacionEnVivo'

// Cada respuesta del polling es un objeto nuevo; la huella dice si cambió lo que se ve.
type Dato = { v: number }
const huella = (d: Dato) => String(d.v)
const INTERVALO = 15_000

function montar(inicial: Dato) {
  let t = 1_000_000
  const reloj = { avanzar: (ms: number) => { t += ms } }
  const r = renderHook(({ dato, habilitado }) => useActualizacionEnVivo(dato, huella, { intervaloMs: INTERVALO, habilitado, ahora: () => t }), {
    initialProps: { dato: inicial, habilitado: true },
  })
  const llega = (v: number, ms = INTERVALO) => { reloj.avanzar(ms); r.rerender({ dato: { v }, habilitado: true }) }
  return { ...r, llega }
}

describe('useActualizacionEnVivo', () => {
  it('abrir la pantalla: el dato al día y quieto, sin anterior', () => {
    const { result } = montar({ v: 1 })
    expect(result.current).toMatchObject({ actual: { v: 1 }, anterior: null, animar: false, version: 0 })
  })

  it('una jugada mientras se mira: anima, con el anterior para las flechas', () => {
    const { result, llega } = montar({ v: 1 })
    llega(2)
    expect(result.current).toMatchObject({ actual: { v: 2 }, anterior: { v: 1 }, animar: true, version: 1 })
  })

  it('la misma foto en otra respuesta no es una actualización: no cambia version ni anterior', () => {
    const { result, llega } = montar({ v: 1 })
    llega(2)
    llega(2)
    expect(result.current).toMatchObject({ anterior: { v: 1 }, version: 1 })
  })

  it('volver a la app: la primera respuesta se pone al día quieta; la siguiente vuelve a animarse', () => {
    const { result, llega } = montar({ v: 1 })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    llega(5)
    expect(result.current).toMatchObject({ actual: { v: 5 }, anterior: { v: 1 }, animar: false, version: 1 })
    llega(6)
    expect(result.current.animar).toBe(true)
  })

  it('volver a la app sin cambios: igual se consume el «ponerse al día»', () => {
    const { result, llega } = montar({ v: 1 })
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    llega(1)
    llega(2)
    expect(result.current.animar).toBe(true)
  })

  it('recuperar la señal (online / offline): quieto', () => {
    const { result, llega } = montar({ v: 1 })
    act(() => { window.dispatchEvent(new Event('online')) })
    llega(2)
    expect(result.current.animar).toBe(false)
    act(() => { window.dispatchEvent(new Event('offline')) })
    llega(3)
    expect(result.current.animar).toBe(false)
  })

  it('volver desde el bfcache (pageshow persisted): quieto', () => {
    const { result, llega } = montar({ v: 1 })
    act(() => {
      const e = new Event('pageshow') as Event & { persisted: boolean }
      Object.defineProperty(e, 'persisted', { value: true })
      window.dispatchEvent(e)
    })
    llega(2)
    expect(result.current.animar).toBe(false)
  })

  it('señal perdida sin aviso (hueco > 2,5 intervalos entre respuestas): quieto', () => {
    const { result, llega } = montar({ v: 1 })
    llega(2, INTERVALO * 3)
    expect(result.current.animar).toBe(false)
    llega(3, INTERVALO * 2)
    expect(result.current.animar).toBe(true)
  })

  it('deshabilitado (vista cerrada o portada): nunca anima, pero sigue el dato', () => {
    const r = renderHook(({ dato }) => useActualizacionEnVivo(dato, huella, { intervaloMs: INTERVALO, habilitado: false }), { initialProps: { dato: { v: 1 } } })
    r.rerender({ dato: { v: 2 } })
    expect(r.result.current).toMatchObject({ actual: { v: 2 }, animar: false })
  })

  it('una huella que revienta no rompe: el dato se muestra, quieto', () => {
    const rota = (d: Dato) => { if (d.v === 2) throw new Error('dato raro'); return String(d.v) }
    const r = renderHook(({ dato }) => useActualizacionEnVivo(dato, rota, { intervaloMs: INTERVALO }), { initialProps: { dato: { v: 1 } } })
    r.rerender({ dato: { v: 2 } })
    expect(r.result.current).toMatchObject({ actual: { v: 2 }, animar: false })
  })
})

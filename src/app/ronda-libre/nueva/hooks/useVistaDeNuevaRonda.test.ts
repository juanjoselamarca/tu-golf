// @vitest-environment jsdom
// Con el historial de verdad de jsdom: `back`, `forward` y `go` son asíncronos y avisan con `popstate`, como el navegador.
import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { conElHistorial } from './historial-de-prueba'
import { irALaPrimeraEntrada, useVistaDeNuevaRonda } from './useVistaDeNuevaRonda'

const RUTA = '/ronda-libre/nueva'
const url = () => window.location.pathname + window.location.search
const asentar = () => act(async () => { await new Promise(r => setTimeout(r, 30)) })
const montar = (opciones?: Parameters<typeof useVistaDeNuevaRonda>[0], strict = false) => {
  const { result, unmount } = renderHook(() => useVistaDeNuevaRonda(opciones), strict ? { wrapper: StrictMode } : undefined)
  return { v: () => result.current, donde: () => [result.current.vista, result.current.hoja], unmount }
}
type Montado = ReturnType<typeof montar>
const abrir = (p: Montado, ...vistas: Parameters<ReturnType<Montado['v']>['abrir']>[0][]) => {
  for (const vista of vistas) act(() => p.v().abrir(vista))
}
/** Espera el `popstate` y deja pasar un momento más, por si la pantalla se mueve de nuevo sin que corresponda. */
const telefono = async (mover: () => void, avisos = 1) => { await conElHistorial(mover, avisos); await asentar() }

beforeEach(() => { window.history.pushState(null, '', RUTA) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('useVistaDeNuevaRonda — atrás', () => {
  it('el atrás del teléfono desde la ficha recorre agregar, paso 2 y paso 1', async () => {
    const p = montar()
    abrir(p, 'paso2', 'agregar', 'ficha')
    expect([p.donde(), url()]).toEqual([['ficha', null], `${RUTA}?vista=ficha`])
    for (const [vista, query] of [['agregar', '?vista=agregar'], ['paso2', '?vista=paso2'], ['paso1', '']]) {
      await telefono(() => window.history.back())
      expect([p.v().vista, url()]).toEqual([vista, RUTA + query])
    }
  })

  it('el de la pantalla hace lo mismo, y la vista cambia recién cuando el historial se movió', async () => {
    const p = montar()
    abrir(p, 'paso2')
    const cerrando = telefono(() => p.v().cerrar())
    expect(p.v().vista).toBe('paso2')
    await cerrando
    expect([p.v().vista, url()]).toEqual(['paso1', RUTA])
  })

  it('con una hoja abierta solo la cierra, desde el teléfono o desde la pantalla', async () => {
    const p = montar()
    abrir(p, 'paso2')
    for (const cerrar of [() => window.history.back(), () => p.v().cerrar()]) {
      act(() => p.v().abrirHoja('ficha'))
      expect(p.donde()).toEqual(['paso2', 'ficha'])
      await telefono(cerrar)
      expect(p.donde()).toEqual(['paso2', null])
    }
  })

  it('un doble toque en «atrás» vuelve una sola vista', async () => {
    const p = montar()
    abrir(p, 'paso2', 'agregar')
    await telefono(() => { p.v().cerrar(); p.v().cerrar() })
    expect(p.v().vista).toBe('paso2')
  })

  it('un doble toque al abrir agrega una sola entrada', async () => {
    const p = montar()
    act(() => { p.v().abrir('cancha'); p.v().abrir('cancha') })
    await telefono(() => window.history.back())
    expect(p.v().vista).toBe('paso1')
  })

  it('en el paso 1 «cerrar» no saca de la pantalla', async () => {
    const ir = vi.spyOn(window.history, 'go')
    const p = montar()
    act(() => p.v().cerrar())
    await asentar()
    expect(ir).not.toHaveBeenCalled()
  })

  it('volver varias vistas de una: «Listo» de la Timba, y adelante la reabre', async () => {
    const p = montar()
    abrir(p, 'mas', 'timba')
    await telefono(() => p.v().volverA('paso1'))
    expect([p.v().vista, url()]).toEqual(['paso1', RUTA])
    await telefono(() => window.history.go(2))
    expect(p.v().vista).toBe('timba')
  })
})

describe('useVistaDeNuevaRonda — una hoja que la vista ya no puede mostrar', () => {
  const montarCon = (inicial: boolean) => {
    const { result, rerender } = renderHook(({ hay }) => useVistaDeNuevaRonda({ puedeMostrar: (_, h) => h !== 'salida' || hay }), { initialProps: { hay: inicial } })
    return { v: () => result.current, donde: () => [result.current.vista, result.current.hoja], poner: (hay: boolean) => rerender({ hay }) }
  }

  it('«adelante» hacia ella no deja la pantalla muerta: se abre otra hoja y se sigue al paso 2', async () => {
    const p = montarCon(true)
    act(() => p.v().abrirHoja('salida'))
    await telefono(() => window.history.back())
    p.poner(false)
    await telefono(() => window.history.forward(), 2) // y el «atrás» que da sola
    expect(p.donde()).toEqual(['paso1', null])
    act(() => p.v().abrirHoja('fecha'))
    expect(p.donde()).toEqual(['paso1', 'fecha'])
    await telefono(() => p.v().cerrar())
    act(() => p.v().abrir('paso2'))
    expect(p.v().vista).toBe('paso2')
  })

  it('no deja una entrada muerta: un solo «atrás» sale del paso 1, por más veces que se vaya «adelante»', async () => {
    window.history.replaceState(null, '', '/dashboard')
    window.history.pushState(null, '', RUTA)
    const p = montarCon(true)
    act(() => p.v().abrirHoja('salida'))
    await telefono(() => window.history.back())
    p.poner(false)
    await telefono(() => window.history.forward(), 2) // y el «atrás» que da sola
    await telefono(() => window.history.forward(), 2) // y el «atrás» que da sola
    await telefono(() => window.history.back())
    expect(url()).toBe('/dashboard')
  })

  it('si deja de corresponder mientras está abierta, se cierra; si vuelve a corresponder, «adelante» la reabre', async () => {
    const p = montarCon(true)
    act(() => p.v().abrirHoja('salida'))
    await telefono(() => p.poner(false))
    await asentar()
    expect(p.donde()).toEqual(['paso1', null])
    p.poner(true)
    await telefono(() => window.history.forward())
    expect(p.donde()).toEqual(['paso1', 'salida'])
  })
})

describe('useVistaDeNuevaRonda — entrar y recargar', () => {
  it('al montar con ?vista= limpia la URL, sin agregar entradas ni tocar los demás parámetros', () => {
    window.history.replaceState(null, '', `${RUTA}?pantalla=dos-pasos&vista=agregar`)
    const antes = window.history.length
    const p = montar()
    expect([p.donde(), url()]).toEqual([['paso1', null], `${RUTA}?pantalla=dos-pasos`])
    expect(window.history.length).toBe(antes)
    abrir(p, 'paso2')
    expect(url()).toBe(`${RUTA}?pantalla=dos-pasos&vista=paso2`)
  })

  it.each([false, true])('entrada directa al paso 2: atrás lleva al paso 1 (StrictMode: %s)', async strict => {
    const antes = window.history.length
    const p = montar({ entrada: 'paso2' }, strict)
    expect([p.v().vista, url(), window.history.length]).toEqual(['paso2', `${RUTA}?vista=paso2`, antes + 1])
    await telefono(() => window.history.back())
    expect([p.v().vista, url()]).toEqual(['paso1', RUTA])
  })

  it('la entrada puede llegar tarde (la última ronda se lee por red), y vale una sola vez', async () => {
    const { result, rerender } = renderHook(({ entrada }) => useVistaDeNuevaRonda({ entrada }), { initialProps: { entrada: 'paso1' as 'paso1' | 'paso2' } })
    expect(result.current.vista).toBe('paso1')
    rerender({ entrada: 'paso2' })
    expect(result.current.vista).toBe('paso2')
    await telefono(() => window.history.back())
    rerender({ entrada: 'paso2' })
    expect(result.current.vista).toBe('paso1')
  })

  it('si ya abrió algo mientras llegaba, no se lo mueve', () => {
    const { result, rerender } = renderHook(({ entrada }) => useVistaDeNuevaRonda({ entrada }), { initialProps: { entrada: 'paso1' as 'paso1' | 'paso2' } })
    act(() => result.current.abrir('cancha'))
    rerender({ entrada: 'paso2' })
    expect(result.current.vista).toBe('cancha')
  })

  it.each([undefined, 'paso2'] as const)('tras recargar en agregar no quedan «atrás» que no hacen nada (entrada: %s)', async entrada => {
    window.history.replaceState(null, '', '/dashboard')
    window.history.pushState(null, '', RUTA)
    const antes = montar()
    abrir(antes, 'paso2', 'agregar')
    antes.unmount()
    const p = montar({ entrada })
    expect(p.v().vista).toBe('paso1')
    await asentar()
    if (entrada) {
      expect([p.v().vista, url()]).toEqual(['paso2', `${RUTA}?vista=paso2`])
      await telefono(() => window.history.back())
    }
    expect([p.v().vista, url()]).toEqual(['paso1', RUTA])
    await telefono(() => window.history.back())
    expect(url()).toBe('/dashboard')
  })

  it('con la ronda creada, «adelante» desde el anotador no abre de nuevo su formulario', async () => {
    const creadora = montar()
    abrir(creadora, 'paso2')
    creadora.unmount()
    await irALaPrimeraEntrada()
    window.history.replaceState(null, '', '/ronda-libre/ABCD/score')
    await telefono(() => window.history.forward())
    expect(url()).toBe(`${RUTA}?vista=paso2`)
    montar()
    await asentar()
    expect(url()).toBe('/ronda-libre/ABCD/score')
  })

  it.each([
    ['sin nada en el estado', null],
    ['con lo de Next, pero sin la marca', { __NA: true }],
  ])('una entrada %s muestra el paso 1 y no su ?vista=: «volver» no puede saltar a ciegas', async (_, sinMarca) => {
    const p = montar()
    abrir(p, 'paso2')
    window.history.replaceState(sinMarca, '', `${RUTA}?vista=ficha`)
    abrir(p, 'agregar')
    await telefono(() => window.history.back())
    expect([p.donde(), url()]).toEqual([['paso1', null], RUTA])
    const ir = vi.spyOn(window.history, 'go')
    act(() => p.v().volverA('paso1'))
    expect(ir).not.toHaveBeenCalled()
    abrir(p, 'paso2')
    expect(p.v().vista).toBe('paso2')
  })

  it('al salir de «Nueva ronda» no toca la URL de la otra página', async () => {
    window.history.replaceState(null, '', '/dashboard?vista=algo')
    window.history.pushState(null, '', RUTA)
    montar()
    await telefono(() => window.history.back())
    expect(url()).toBe('/dashboard?vista=algo')
  })
})

describe('useVistaDeNuevaRonda — lo que no corresponde', () => {
  const montarSin = (cerrada: { hoja?: string; vista?: string }) => {
    const reglas = { puedeMostrar: (_: string, h: string) => h !== cerrada.hoja, puedeEstar: (v: string) => v !== cerrada.vista }
    const { result, rerender } = renderHook(() => useVistaDeNuevaRonda(reglas))
    return { v: () => result.current, donde: () => [result.current.vista, result.current.hoja], rerender }
  }

  it('abrir una hoja o una vista que no se puede dibujar no agrega una entrada', () => {
    const p = montarSin({ hoja: 'salida', vista: 'paso2' })
    const antes = window.history.length
    act(() => p.v().abrirHoja('salida'))
    act(() => p.v().abrir('paso2'))
    expect([p.donde(), window.history.length]).toEqual([['paso1', null], antes])
  })

  it('«adelante» hacia una vista que ya no corresponde vuelve a la de abajo, sin dejarla a la vista', async () => {
    const cerrada: { vista?: string } = {}
    const p = montarSin(cerrada)
    act(() => p.v().abrir('paso2'))
    act(() => p.v().abrir('agregar'))
    await telefono(() => window.history.back())
    cerrada.vista = 'agregar'
    p.rerender()
    await telefono(() => window.history.forward(), 2) // y el «atrás» que da sola
    expect(p.donde()).toEqual(['paso2', null])
    cerrada.vista = undefined
    p.rerender()
    act(() => p.v().abrir('agregar'))
    expect(p.v().vista).toBe('agregar')
    await telefono(() => p.v().volverA('paso1'))
    expect(p.donde()).toEqual(['paso1', null])
  })
})

describe('irALaPrimeraEntrada — antes de salir con la ronda creada', () => {
  it('desde el paso 2 (con una hoja también) deja la pantalla en su única entrada, y recién ahí sigue', async () => {
    const p = montar()
    abrir(p, 'paso2')
    act(() => p.v().abrirHoja('ficha'))
    p.unmount() // Con la ronda creada la pantalla ya no está: nadie más mueve el historial.
    const ir = vi.spyOn(window.history, 'go')
    await irALaPrimeraEntrada()
    expect(ir.mock.calls).toEqual([[-2]])
    expect(url()).toBe(RUTA)
  })

  it('tras recargar (una o más veces) pasa también por debajo de las entradas de las visitas anteriores', async () => {
    window.history.replaceState(null, '', '/dashboard')
    window.history.pushState(null, '', RUTA)
    for (const vistas of [['paso2', 'agregar'], ['paso2']] as const) {
      const vieja = montar()
      abrir(vieja, ...vistas)
      await asentar()
      vieja.unmount() // Recargar: la entrada de ahora queda con la marca de una visita que ya no existe.
    }
    const p = montar()
    await asentar()
    abrir(p, 'paso2')
    p.unmount()
    const ir = vi.spyOn(window.history, 'go')
    await irALaPrimeraEntrada()
    expect(ir.mock.calls).toEqual([[-1]])
    expect(url()).toBe(RUTA)
    await telefono(() => window.history.back())
    expect(url()).toBe('/dashboard')
  })

  it('tras recargar y volver con «atrás» a una entrada vieja, cuenta desde esa', async () => {
    window.history.replaceState(null, '', '/dashboard')
    window.history.pushState(null, '', RUTA)
    const vieja = montar()
    abrir(vieja, 'paso2')
    vieja.unmount()
    const p = montar()
    await telefono(() => window.history.back())
    abrir(p, 'paso2')
    p.unmount()
    const ir = vi.spyOn(window.history, 'go')
    await irALaPrimeraEntrada()
    expect(ir.mock.calls).toEqual([[-1]])
    await telefono(() => window.history.back())
    expect(url()).toBe('/dashboard')
  })

  it('pedida dos veces seguidas (StrictMode corre el efecto dos veces) mueve el historial una sola vez', async () => {
    const p = montar()
    abrir(p, 'paso2')
    p.unmount()
    const ir = vi.spyOn(window.history, 'go')
    await Promise.all([irALaPrimeraEntrada(), irALaPrimeraEntrada()])
    expect(ir.mock.calls).toEqual([[-1]])
    expect(url()).toBe(RUTA)
  })

  it('en la pantalla clásica, o ya en la primera, no se mueve', async () => {
    const ir = vi.spyOn(window.history, 'go')
    await irALaPrimeraEntrada()
    montar()
    await irALaPrimeraEntrada()
    expect(ir).not.toHaveBeenCalled()
  })

  it('si el navegador no avisa, sigue igual: la ronda ya está creada', async () => {
    vi.useFakeTimers()
    try {
      const p = montar()
      abrir(p, 'paso2')
      vi.spyOn(window.history, 'go').mockImplementation(() => {})
      const listo = vi.fn()
      void irALaPrimeraEntrada().then(listo)
      await vi.advanceTimersByTimeAsync(500)
      expect(listo).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1000)
      expect(listo).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

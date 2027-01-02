import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { useState } from 'react'
import type { SetupDeCancha } from '@/lib/data/ronda-libre-nueva'

const fetchSetupDeCancha = vi.fn()
vi.mock('@/lib/data/ronda-libre-nueva', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/data/ronda-libre-nueva')>()),
  fetchSetupDeCancha: (...args: unknown[]) => fetchSetupDeCancha(...args),
}))
vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))

import { nuevesAlLlegar, PLAZO_DE_LA_CANCHA_MS, useSetupDeCancha } from './useSetupDeCancha'
import { useTeesCoherentes } from './useTeesCoherentes'
import type { RivalDelCreador } from './useFormularioDeRonda'

function setupCon(tees: string[], loops: string[] = []): SetupDeCancha {
  return {
    details: null,
    tees: tees.map(nombre => ({ nombre, yardaje_total: null, rating: null, slope: null })),
    loops: loops.map(recorrido => ({ recorrido })) as SetupDeCancha['loops'],
  }
}

function rival(tees: string | null): RivalDelCreador {
  return { id: 'r1', tipo: 'invitado', nombre: 'Nico', telefono: '', handicap: null, tees, profileId: null }
}

/** Página mínima: cancha + tees del formulario, con los dos hooks como en `page.tsx`. */
function usePagina(inicial: { courseId: string | null; tee: string; rivalTee: string | null }) {
  const [courseId, setCourseId] = useState(inicial.courseId)
  const [tee, setTee] = useState(inicial.tee)
  const [rivales, setRivales] = useState([rival(inicial.rivalTee)])
  const [nuevesRepetidos, setNuevesRepetidos] = useState<{ courseId: string; recorridos: string[] } | null>(null)
  const setup = useSetupDeCancha({ courseId, nuevesRepetidos, hoyos: 18 })
  const onTeeGlobal = vi.fn(setTee)
  useTeesCoherentes({
    tees: setup.tees,
    recorridos: setup.recorridosElegidos,
    teeGlobal: tee,
    generoDelCreador: null,
    onTeeGlobal,
    rivales,
    onTeeDeRival: (idx, t) => setRivales(rs => rs.map((r, i) => (i === idx ? { ...r, tees: t } : r))),
  })
  /** Lo que hace "repetir ronda": cancha y tees en el mismo batch. */
  const repetir = (otra: string, t: string, rivalTee: string | null) => {
    setCourseId(otra)
    setTee(t)
    setRivales([rival(rivalTee)])
  }
  /** Repetir una ronda de la MISMA cancha (ya cargada): tee, rival y nueves en el mismo batch. */
  const repetirAca = (t: string, rivalTee: string | null, recorridos: string[]) => {
    setTee(t)
    setRivales([rival(rivalTee)])
    setNuevesRepetidos({ courseId: courseId ?? '', recorridos })
  }
  return { setup, tee, rivales, repetir, repetirAca }
}

// Con llaves: lo que devuelve un `beforeEach` corre como limpieza, y el mock devuelto sería una lectura que no contesta.
beforeEach(() => { fetchSetupDeCancha.mockReset() })

describe('useSetupDeCancha', () => {
  it('desde el render en que cambia la cancha no entrega los tees ni recorridos de la anterior', async () => {
    fetchSetupDeCancha.mockResolvedValueOnce(setupCon(['negras', 'blanco'], ['Norte', 'Sur']))
    const { result, rerender } = renderHook(({ id }) => useSetupDeCancha({ courseId: id }), {
      initialProps: { id: 'A' as string | null },
    })
    await waitFor(() => expect(result.current.tees).toHaveLength(2))
    expect(result.current.recorridosElegidos).toEqual(['Norte', 'Sur'])

    let resolverB: (s: SetupDeCancha) => void = () => {}
    fetchSetupDeCancha.mockReturnValueOnce(new Promise<SetupDeCancha>(r => { resolverB = r }))
    rerender({ id: 'B' })
    expect(result.current.tees).toEqual([])
    expect(result.current.recorridosElegidos).toEqual([])
    expect(result.current.cargando).toBe(true)

    await act(async () => resolverB(setupCon(['azul'])))
    expect(result.current.tees.map(t => t.nombre)).toEqual(['azul'])
    expect(result.current.cargando).toBe(false)
  })

  it('tampoco la ficha: el club de la cancha anterior no se ve mientras carga la nueva, ni si la nueva falla', async () => {
    const conFicha = (name: string): SetupDeCancha => ({ ...setupCon(['azul']), details: { has_holes: true, ficha: { nombre: name } } as unknown as SetupDeCancha['details'] })
    fetchSetupDeCancha.mockResolvedValueOnce(conFicha('C.G. Los Leones'))
    const vistos: (string | null | undefined)[] = []
    const { result, rerender } = renderHook(({ id }) => {
      const setup = useSetupDeCancha({ courseId: id })
      vistos.push(setup.details?.ficha?.nombre)
      return setup
    }, { initialProps: { id: 'A' as string | null } })
    await waitFor(() => expect(result.current.details?.ficha?.nombre).toBe('C.G. Los Leones'))

    vistos.length = 0
    fetchSetupDeCancha.mockRejectedValueOnce(new Error('sin señal'))
    rerender({ id: 'B' })
    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.details).toBeNull()
    expect(vistos.filter(Boolean)).toEqual([])
  })

  it('una respuesta tardía de la cancha anterior no se cuela', async () => {
    let resolverA: (s: SetupDeCancha) => void = () => {}
    fetchSetupDeCancha.mockReturnValueOnce(new Promise<SetupDeCancha>(r => { resolverA = r }))
    fetchSetupDeCancha.mockResolvedValueOnce(setupCon(['azul']))
    const { result, rerender } = renderHook(({ id }) => useSetupDeCancha({ courseId: id }), {
      initialProps: { id: 'A' as string | null },
    })
    rerender({ id: 'B' })
    await waitFor(() => expect(result.current.tees.map(t => t.nombre)).toEqual(['azul']))
    await act(async () => resolverA(setupCon(['negras'])))
    expect(result.current.tees.map(t => t.nombre)).toEqual(['azul'])
  })

  it('sin cancha no hay nada cargando', () => {
    const { result } = renderHook(() => useSetupDeCancha({ courseId: null }))
    expect(result.current.cargando).toBe(false)
    expect(result.current.tees).toEqual([])
  })

  it('si la lectura falla queda en error (no en una cancha sin tees) y «Reintentar» vuelve a leer', async () => {
    fetchSetupDeCancha.mockRejectedValueOnce(new Error('red'))
    const { result } = renderHook(() => useSetupDeCancha({ courseId: 'A' }))
    await waitFor(() => expect(result.current.error).toBe(true))
    expect(result.current.cargando).toBe(false)

    fetchSetupDeCancha.mockResolvedValueOnce(setupCon(['negras', 'blanco']))
    act(() => result.current.reintentar())
    expect(result.current.cargando).toBe(true)
    await waitFor(() => expect(result.current.tees.map(t => t.nombre)).toEqual(['negras', 'blanco']))
    expect(result.current.error).toBe(false)
    expect(fetchSetupDeCancha).toHaveBeenCalledTimes(2)
  })
})

describe('useSetupDeCancha — el plazo: «cargando» siempre termina', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })
  const pasar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  /** Cada lectura queda pendiente hasta que el test la contesta. */
  const lecturas = () => {
    const pedidas: { llega: (s: SetupDeCancha) => Promise<void>; falla: () => Promise<void> }[] = []
    fetchSetupDeCancha.mockImplementation(() => new Promise<SetupDeCancha>((si, no) => {
      pedidas.push({ llega: s => act(async () => si(s)), falla: () => act(async () => no(new Error('red'))) })
    }))
    return pedidas
  }
  const montar = (id: string | null = 'A') => renderHook(p => useSetupDeCancha({ courseId: p.id }), { initialProps: { id } })

  it('vencido el plazo queda en error, con «Reintentar»; antes no', async () => {
    lecturas()
    const { result } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS - 1)
    expect(result.current).toMatchObject({ cargando: true, error: false })
    await pasar(1)
    expect(result.current).toMatchObject({ cargando: false, error: true, tees: [] })
    act(() => result.current.reintentar())
    expect(result.current).toMatchObject({ cargando: true, error: false, reintentando: true })
  })

  it('a tiempo, el plazo no vuelve después a tapar los tees', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pedidas[0].llega(setupCon(['azul']))
    await pasar(PLAZO_DE_LA_CANCHA_MS * 2)
    expect(result.current).toMatchObject({ error: false, cargando: false, reintentando: false })
    expect(result.current.tees).toHaveLength(1)
  })

  it('con señal muy lenta, lo que llega pasado el plazo sirve igual si nadie reintentó', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    await pedidas[0].llega(setupCon(['azul'], ['Norte', 'Sur']))
    expect(result.current.error).toBe(false)
    expect(result.current.recorridosElegidos).toEqual(['Norte', 'Sur'])
  })

  it('«Reintentar» no descarta la lectura que estaba por llegar: una cancha que tarda 15 s carga igual', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    act(() => result.current.reintentar())
    await pasar(3000)
    await pedidas[0].llega(setupCon(['viejo'], ['Norte', 'Sur', 'Este']))
    expect(result.current).toMatchObject({ cargando: false, error: false, reintentando: false })
    expect(result.current.tees.map(t => t.nombre)).toEqual(['viejo'])
    // Ya listo: ni el plazo del segundo intento, ni su fallo, ni su respuesta tocan lo cargado (ni los nueves ya elegidos).
    act(() => result.current.setRecorridosElegidos(['Este', 'Norte']))
    await pasar(PLAZO_DE_LA_CANCHA_MS * 2)
    await pedidas[1].llega(setupCon(['otro'], ['Norte', 'Sur', 'Este']))
    expect(result.current.tees.map(t => t.nombre)).toEqual(['viejo'])
    expect(result.current.error).toBe(false)
    expect(result.current.recorridosElegidos).toEqual(['Este', 'Norte'])
  })

  it('ya listo por el primer intento, el fallo del segundo no lo tapa', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    act(() => result.current.reintentar())
    await pedidas[0].llega(setupCon(['viejo']))
    await pedidas[1].falla()
    expect(result.current).toMatchObject({ cargando: false, error: false })
    expect(result.current.tees.map(t => t.nombre)).toEqual(['viejo'])
  })

  it('el fallo de un intento viejo no corta el que está en curso; un éxito viejo saca de error al último', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    act(() => result.current.reintentar())
    await pedidas[0].falla()
    expect(result.current).toMatchObject({ cargando: true, error: false })
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    act(() => result.current.reintentar())
    await pedidas[2].falla()
    expect(result.current.error).toBe(true)
    await pedidas[1].llega(setupCon(['azul']))
    expect(result.current).toMatchObject({ cargando: false, error: false })
    expect(result.current.tees.map(t => t.nombre)).toEqual(['azul'])
  })

  it('un toque en «Reintentar» que cae justo cuando ya llegó no vuelve a cargar', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    const reintentar = result.current.reintentar
    await pedidas[0].llega(setupCon(['azul']))
    act(() => reintentar())
    expect(result.current).toMatchObject({ cargando: false, error: false })
    expect(pedidas).toHaveLength(1)
  })

  it('cambiar de cancha cancela el plazo de la anterior: la nueva tiene el suyo entero', async () => {
    const pedidas = lecturas()
    const { result, rerender } = montar()
    await pasar(PLAZO_DE_LA_CANCHA_MS - 1000)
    rerender({ id: 'B' })
    await pedidas[1].llega(setupCon(['azul']))
    // Vence el plazo de A con B ya cargada: si corriera, B quedaría «cargando» para siempre.
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    expect(result.current).toMatchObject({ cargando: false, error: false })
    expect(result.current.tees.map(t => t.nombre)).toEqual(['azul'])
    await pedidas[0].llega(setupCon(['viejo']))
    expect(result.current.tees.map(t => t.nombre)).toEqual(['azul'])
    rerender({ id: 'C' })
    await pasar(PLAZO_DE_LA_CANCHA_MS - 1)
    expect(result.current).toMatchObject({ cargando: true, error: false })
    rerender({ id: null })
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    expect(result.current).toMatchObject({ cargando: false, error: false })
  })

  it('el plazo de un intento viejo no corta el que está en curso, aunque la limpieza no lo haya apagado', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pasar(1000)
    const sinApagar = vi.spyOn(globalThis, 'clearTimeout').mockImplementation(() => {})
    // Falla antes de su plazo y se reintenta: el segundo tiene sus 12 s enteros, no los que le quedaban al primero.
    await pedidas[0].falla()
    act(() => result.current.reintentar())
    await pasar(PLAZO_DE_LA_CANCHA_MS - 1)
    sinApagar.mockRestore()
    expect(result.current).toMatchObject({ cargando: true, error: false })
    await pasar(1)
    expect(result.current).toMatchObject({ cargando: false, error: true })
  })

  it('volver a una cancha que se había reintentado es una carga normal, sin el aviso de «Reintentar»', async () => {
    const pedidas = lecturas()
    const { result, rerender } = montar()
    await pedidas[0].falla()
    act(() => result.current.reintentar())
    expect(result.current.reintentando).toBe(true)
    await pedidas[1].llega(setupCon(['azul']))
    rerender({ id: 'B' })
    await pedidas[2].llega(setupCon(['blanco']))
    rerender({ id: 'A' })
    expect(result.current).toMatchObject({ cargando: true, reintentando: false })
  })

  it('volver a una cancha ya cargada la relee entera: nada se da por listo ni los nueves cambian después', async () => {
    const pedidas = lecturas()
    const { result, rerender } = montar('A')
    await pedidas[0].llega(setupCon(['azul'], ['Norte', 'Sur', 'Este']))
    act(() => result.current.setRecorridosElegidos(['Este', 'Sur']))
    expect(result.current).toMatchObject({ cargando: false, recorridosElegidos: ['Este', 'Sur'] })

    rerender({ id: 'B' })
    rerender({ id: 'A' })
    expect(pedidas).toHaveLength(3)
    expect(result.current).toMatchObject({ cargando: true, error: false, tees: [], recorridosElegidos: [] })
    await pedidas[2].llega(setupCon(['azul'], ['Norte', 'Sur', 'Este']))
    expect(result.current).toMatchObject({ cargando: false, recorridosElegidos: ['Norte', 'Sur'] })
  })

  it('tampoco si se cambió de cancha con el reintento todavía en curso', async () => {
    const pedidas = lecturas()
    const { result, rerender } = montar()
    await pedidas[0].falla()
    act(() => result.current.reintentar())
    rerender({ id: 'B' })
    expect(result.current.reintentando).toBe(false)
    rerender({ id: 'A' })
    expect(result.current).toMatchObject({ cargando: true, reintentando: false })
  })

  it('«Reintentar» por el rojo de damas: lo que llegó sigue vigente, conserva los nueves y otro fallo no lo tapa', async () => {
    const pedidas = lecturas()
    const { result } = montar('A')
    const sinRojo = { ...setupCon(['azul'], ['Norte', 'Sur', 'Este']), rojoSinLeer: true as const }
    await pedidas[0].llega(sinRojo)
    expect(result.current).toMatchObject({ cargando: false, error: false, rojoSinLeer: true, releyendo: false })
    act(() => result.current.setRecorridosElegidos(['Este', 'Sur']))

    act(() => result.current.reintentar())
    expect(result.current).toMatchObject({ cargando: false, releyendo: true, reintentando: false, recorridosElegidos: ['Este', 'Sur'] })
    await pedidas[1].falla()
    expect(result.current).toMatchObject({ error: false, releyendo: false, rojoSinLeer: true, recorridosElegidos: ['Este', 'Sur'] })

    act(() => result.current.reintentar())
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    expect(result.current).toMatchObject({ error: false, releyendo: false, rojoSinLeer: true })

    act(() => result.current.reintentar())
    await pedidas[3].llega(setupCon(['azul', 'rojo'], ['Norte', 'Sur', 'Este']))
    expect(result.current).toMatchObject({ releyendo: false, recorridosElegidos: ['Este', 'Sur'] })
    expect(result.current.rojoSinLeer).toBeUndefined()
    expect(result.current.tees.map(t => t.nombre)).toEqual(['azul', 'rojo'])
  })

  it('una cancha que no publica tees no es un error ni queda cargando', async () => {
    const pedidas = lecturas()
    const { result } = montar()
    await pedidas[0].llega(setupCon([]))
    await pasar(PLAZO_DE_LA_CANCHA_MS)
    expect(result.current).toMatchObject({ cargando: false, error: false, tees: [] })
  })
})

describe('repetir una ronda en otra cancha (useSetupDeCancha + useTeesCoherentes)', () => {
  it('el tee de la ronda repetida no se corrige contra la cancha anterior', async () => {
    // Cancha A no tiene azul; la ronda repetida en B salió de azules.
    fetchSetupDeCancha.mockResolvedValueOnce(setupCon(['negras', 'blanco', 'rojo']))
    const { result } = renderHook(() => usePagina({ courseId: 'A', tee: 'blanco', rivalTee: null }))
    await waitFor(() => expect(result.current.setup.tees).toHaveLength(3))

    let resolverB: (s: SetupDeCancha) => void = () => {}
    fetchSetupDeCancha.mockReturnValueOnce(new Promise<SetupDeCancha>(r => { resolverB = r }))
    act(() => result.current.repetir('B', 'azul', 'dorado'))
    expect(result.current.tee).toBe('azul')
    expect(result.current.rivales[0].tees).toBe('dorado')

    await act(async () => resolverB(setupCon(['azul', 'blanco', 'dorado'])))
    expect(result.current.tee).toBe('azul')
    expect(result.current.rivales[0].tees).toBe('dorado')
  })

  it('un tee que no existe en la cancha nueva se corrige una vez y se estabiliza', async () => {
    fetchSetupDeCancha.mockResolvedValueOnce(setupCon(['blanco_roja_azul', 'azul_roja_azul'], ['Roja', 'Azul']))
    const { result } = renderHook(() => usePagina({ courseId: 'A', tee: 'azul', rivalTee: 'blanco' }))
    await waitFor(() => expect(result.current.tee).toBe('azul_roja_azul'))
    expect(result.current.rivales[0].tees).toBe('blanco_roja_azul')
    // Estable: otro render no vuelve a corregir nada.
    const antes = { tee: result.current.tee, rival: result.current.rivales[0].tees }
    await act(async () => {})
    expect({ tee: result.current.tee, rival: result.current.rivales[0].tees }).toEqual(antes)
  })
})

describe('nuevesAlLlegar — repetir una ronda en una cancha de recorridos', () => {
  const catalogo = ['Este', 'Norte', 'Sur']

  it('sin ronda repetida, o de otra cancha: los dos primeros del catálogo', () => {
    expect(nuevesAlLlegar(catalogo, 'c1', null)).toEqual(['Este', 'Norte'])
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c2', recorridos: ['Sur'] })).toEqual(['Este', 'Norte'])
  })

  it('la ronda repetida de esta cancha trae sus nueves, en su orden (un 9 en Sur no queda en Este)', () => {
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c1', recorridos: ['Sur'] }, 9)).toEqual(['Sur'])
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c1', recorridos: ['Sur'] }, 18)).toEqual(['Sur', 'Este'])
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c1', recorridos: ['Sur', 'Este'] })).toEqual(['Sur', 'Este'])
  })

  it('nueves que la cancha ya no tiene o repetidos no pasan; si no queda ninguno, el catálogo', () => {
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c1', recorridos: ['Oeste', 'Sur', 'Sur'] }, 9)).toEqual(['Sur'])
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c1', recorridos: ['Oeste'] })).toEqual(['Este', 'Norte'])
    expect(nuevesAlLlegar(catalogo, 'c1', { courseId: 'c1', recorridos: [] })).toEqual(['Este', 'Norte'])
  })

  it('con menos de dos recorridos no hay nada que elegir', () => {
    expect(nuevesAlLlegar(['Único'], 'c1', { courseId: 'c1', recorridos: ['Único'] })).toEqual([])
  })
})

describe('useSetupDeCancha — la ronda repetida elige sus nueves al llegar la cancha', () => {
  it('9 hoyos en Sur: al cargar quedan [Sur], no los dos primeros', async () => {
    fetchSetupDeCancha.mockResolvedValue(setupCon(['blanco_sur_este'], ['Este', 'Norte', 'Sur']))
    // Estable entre renders, como el estado del formulario: cada objeto nuevo es un «repetir» nuevo.
    const sur = { courseId: 'c1', recorridos: ['Sur'] }
    const { result } = renderHook(() => useSetupDeCancha({ courseId: 'c1', nuevesRepetidos: sur, hoyos: 9 }))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.recorridosElegidos).toEqual(['Sur'])
  })
})

describe('useSetupDeCancha — repetir en la cancha ya cargada y pasar a 18 antes de que llegue', () => {
  it('cancha ya cargada (por defecto Este + Norte): repetir una ronda de esa cancha aplica sus nueves, una sola vez', async () => {
    fetchSetupDeCancha.mockResolvedValue(setupCon(['blanco_sur_este'], ['Este', 'Norte', 'Sur']))
    const { result, rerender } = renderHook(
      (p: { rep: { courseId: string; recorridos: string[] } | null; hoyos: 9 | 18 }) =>
        useSetupDeCancha({ courseId: 'c1', nuevesRepetidos: p.rep, hoyos: p.hoyos }),
      { initialProps: { rep: null, hoyos: 18 } },
    )
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.recorridosElegidos).toEqual(['Este', 'Norte'])

    const rep = { courseId: 'c1', recorridos: ['Sur'] }
    rerender({ rep, hoyos: 9 })
    expect(result.current.recorridosElegidos).toEqual(['Sur'])

    // Después manda el usuario: lo que toque no lo pisa la misma ronda repetida.
    act(() => result.current.setRecorridosElegidos(['Norte']))
    rerender({ rep, hoyos: 9 })
    expect(result.current.recorridosElegidos).toEqual(['Norte'])
    expect(fetchSetupDeCancha).toHaveBeenCalledTimes(1)
  })

  it('una ronda de 9 repetida y el usuario ya en 18 cuando llega la cancha: se completa con el siguiente nueve', async () => {
    fetchSetupDeCancha.mockResolvedValue(setupCon(['blanco_sur_este'], ['Este', 'Norte', 'Sur']))
    // Estable entre renders, como el estado del formulario: cada objeto nuevo es un «repetir» nuevo.
    const norte = { courseId: 'c1', recorridos: ['Norte'] }
    const { result } = renderHook(() => useSetupDeCancha({ courseId: 'c1', nuevesRepetidos: norte, hoyos: 18 }))
    await waitFor(() => expect(result.current.cargando).toBe(false))
    expect(result.current.recorridosElegidos).toEqual(['Norte', 'Este'])
  })
})

describe('repetir una ronda en la cancha ya cargada (useSetupDeCancha + useTeesCoherentes)', () => {
  it('el tee de la ronda repetida no se corrige contra los nueves de antes (Norte-Este no tiene negro)', async () => {
    fetchSetupDeCancha.mockResolvedValueOnce(
      setupCon(['blanco_norte_este', 'negro_sur_oeste', 'blanco_sur_oeste', 'azul_sur_oeste'], ['Este', 'Norte', 'Oeste', 'Sur']),
    )
    const { result } = renderHook(() => usePagina({ courseId: 'A', tee: 'blanco_norte_este', rivalTee: null }))
    await waitFor(() => expect(result.current.setup.recorridosElegidos).toEqual(['Este', 'Norte']))

    act(() => result.current.repetirAca('negro_sur_oeste', 'azul_sur_oeste', ['Sur', 'Oeste']))
    expect(result.current.setup.recorridosElegidos).toEqual(['Sur', 'Oeste'])
    expect(result.current.tee).toBe('negro_sur_oeste')
    expect(result.current.rivales[0].tees).toBe('azul_sur_oeste')
    expect(fetchSetupDeCancha).toHaveBeenCalledTimes(1)
  })
})

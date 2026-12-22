// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

let query = ''
const router = { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/organizador/lb-open/jugadores',
  useSearchParams: () => new URLSearchParams(query),
}))

import { pestanaInicial, pestanaVigente, usePestanaDelPanel, PESTANAS_DEL_PANEL } from './usePestanaDelPanel'

describe('pestanaInicial', () => {
  it('abre la pestaña del trabajo que toca según el estado', () => {
    expect(pestanaInicial('draft')).toBe('preparar')
    expect(pestanaInicial('open')).toBe('preparar')
    expect(pestanaInicial('in_progress')).toBe('en_juego')
    expect(pestanaInicial('closed')).toBe('cierre')
    expect(pestanaInicial('published')).toBe('cierre')
  })

  it('un estado desconocido o vacío abre Preparar', () => {
    expect(pestanaInicial('cancelled')).toBe('preparar')
    expect(pestanaInicial(null)).toBe('preparar')
    expect(pestanaInicial(undefined)).toBe('preparar')
  })
})

describe('pestanaVigente', () => {
  it('la de la URL manda si es válida', () => {
    expect(pestanaVigente('grupos', 'draft')).toBe('grupos')
  })
  it('una pestaña inventada cae a la inicial', () => {
    expect(pestanaVigente('hackeo', 'in_progress')).toBe('en_juego')
    expect(pestanaVigente('', 'closed')).toBe('cierre')
  })
})

describe('usePestanaDelPanel', () => {
  beforeEach(() => {
    query = ''
    Object.values(router).forEach((f) => f.mockClear())
    window.history.replaceState(null, '', '/organizador/lb-open/jugadores')
  })

  it('sin ?paso= usa la inicial', () => {
    const { result } = renderHook(() => usePestanaDelPanel('in_progress'))
    expect(result.current.pestana).toBe('en_juego')
  })

  it('cambiar reemplaza la URL sin ir al servidor, conserva otros parámetros y no apila historial', () => {
    query = 'x=1&paso=preparar'
    window.history.replaceState(null, '', '/organizador/lb-open/jugadores?x=1&paso=preparar')
    const largo = window.history.length
    const { result } = renderHook(() => usePestanaDelPanel('draft'))
    expect(result.current.pestana).toBe('preparar')
    act(() => result.current.irA('grupos'))
    expect(window.location.pathname + window.location.search).toBe('/organizador/lb-open/jugadores?x=1&paso=grupos')
    expect(window.history.length).toBe(largo)
    // Ni replace ni push ni refresh: una navegación del router vuelve a correr la página en el servidor.
    expect(router.replace).not.toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it('no le pasa a Next su propio estado (__NA): si no, Next ignora el cambio y la pestaña no se mueve', () => {
    // Next parcha replaceState y NO sincroniza useSearchParams cuando el estado trae __NA o _N (lo cree suyo).
    window.history.replaceState({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: {} }, '', '/organizador/lb-open/jugadores?paso=preparar')
    const espia = vi.spyOn(window.history, 'replaceState')
    const { result } = renderHook(() => usePestanaDelPanel('draft'))
    act(() => result.current.irA('grupos'))
    const estado = espia.mock.calls.at(-1)?.[0] as { __NA?: unknown; _N?: unknown } | null
    expect(estado?.__NA).toBeUndefined()
    expect(estado?._N).toBeUndefined()
    espia.mockRestore()
  })

  it('son cinco pestañas en el orden de armar un torneo', () => {
    expect(PESTANAS_DEL_PANEL.map((p) => p.etiqueta)).toEqual(['Preparar', 'Inscritos', 'Grupos', 'En juego', 'Cierre'])
  })
})

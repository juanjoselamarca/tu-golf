import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

vi.mock('@/lib/error-tracking', () => ({ captureError: vi.fn() }))
import { useProfileSearch } from './useProfileSearch'

function respuesta(results: unknown[]) {
  return { ok: true, json: async () => ({ results }) } as Response
}

// Revisión 09-dic (simulación LB Open, comité inscribiendo desde el teléfono).
describe('useProfileSearch', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => { vi.useFakeTimers(); fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock) })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('una letra suelta no llama a la API (no gasta el límite de 30 por minuto)', async () => {
    const { result } = renderHook(() => useProfileSearch())
    act(() => result.current.setSearch('J'))
    await act(async () => { await vi.advanceTimersByTimeAsync(400) })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(result.current.searching).toBe(false)
  })

  it('una respuesta vieja que llega tarde no pisa la búsqueda actual', async () => {
    let soltarVieja: (r: Response) => void = () => {}
    fetchMock
      .mockImplementationOnce(() => new Promise<Response>(r => { soltarVieja = r }))
      .mockImplementationOnce(async () => respuesta([{ id: 'p1', name: 'Juan Sim', email: '', indice: 8.4 }]))
    const { result } = renderHook(() => useProfileSearch())

    act(() => result.current.setSearch('Juan Simx'))
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    act(() => result.current.setSearch('Juan Sim'))
    // La vieja («Juan Simx», sin nadie) llega mientras la nueva espera su turno: no debe decir «sin resultados».
    await act(async () => { soltarVieja(respuesta([])); await Promise.resolve() })
    expect(result.current.searching).toBe(true)

    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(result.current.searching).toBe(false)
    expect(result.current.results.map(p => p.name)).toEqual(['Juan Sim'])
  })
})

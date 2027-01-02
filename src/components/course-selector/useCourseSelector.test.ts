// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { CourseRow } from './catalogo'

const fila = (id: string, nombre: string): CourseRow => ({
  id, nombre, par_total: 72, fuente: 'fedegolf', datos_verificados: true, fedegolf_club_id: 17, parent_id: null, loop_nombre: null,
})
const ROCAS = 'C.G. Rocas De Santo Domingo'
const CATALOGO: CourseRow[] = [fila('antigua', `${ROCAS} - Antigua (VARONES)`), fila('ab', `${ROCAS} - Azul - Blanca (VARONES)`), fila('ba', `${ROCAS} - Blanca - Azul (VARONES)`)]

const buscar = vi.hoisted(() => vi.fn<(q: string) => Promise<unknown[]>>(async () => []))
vi.mock('@/lib/data/catalogo-de-canchas', () => ({
  fetchCatalogoFedegolf: async () => CATALOGO,
  buscarCanchasDelCatalogo: (q: string) => buscar(q),
}))
vi.mock('@/lib/supabase', () => ({ createClient: () => ({}) }))

import { useCourseSelector } from './useCourseSelector'

const RECIENTES = 'golfers_recent_courses'

async function conRocas(elegirClub?: (ids: string[]) => boolean) {
  const onSelect = vi.fn()
  const { result } = renderHook(() => useCourseSelector({ onSelect, elegirClub }))
  await waitFor(() => expect(result.current.sortedClubGroups.length).toBe(1))
  return { result, onSelect, rocas: result.current.sortedClubGroups[0] }
}

beforeEach(() => localStorage.clear())

describe('useCourseSelector — atajo de club del paso «Cancha»', () => {
  it('si el paso ofrece todas las fichas del club, tocarlo elige su primera ficha y no la guarda en recientes', async () => {
    const elegirClub = vi.fn(() => true)
    const { result, onSelect, rocas } = await conRocas(elegirClub)
    act(() => result.current.handleClubClick(rocas))
    expect(elegirClub).toHaveBeenCalledWith(expect.arrayContaining(['antigua', 'ab', 'ba']))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(result.current.expandedClubKey).toBeNull()
    // La ficha final la guarda el paso al salir (`recordarCanchaReciente`), no la elegida de paso.
    expect(JSON.parse(localStorage.getItem(RECIENTES) ?? '[]')).toEqual([])
  })

  it('si el paso no ofrece alguna ficha del club, el club se abre con su lista, como antes', async () => {
    const { result, onSelect, rocas } = await conRocas(() => false)
    act(() => result.current.handleClubClick(rocas))
    expect(onSelect).not.toHaveBeenCalled()
    expect(result.current.expandedClubKey).not.toBeNull()
  })

  it('sin atajo (ronda libre, otras pantallas): el club se abre', async () => {
    const { result, onSelect, rocas } = await conRocas()
    act(() => result.current.handleClubClick(rocas))
    expect(onSelect).not.toHaveBeenCalled()
    expect(result.current.expandedClubKey).not.toBeNull()
  })

  it('elegir una ficha de la lista sí la guarda en recientes', async () => {
    const { result, rocas } = await conRocas()
    act(() => result.current.doSelect(rocas.courses[0], 'M'))
    expect(JSON.parse(localStorage.getItem(RECIENTES) ?? '[]')).toHaveLength(1)
  })
})

describe('useCourseSelector — la ficha que entrega', () => {
  it('sin elegir género, siempre la de varones: «Vuelve a elegir la cancha» saca a un varón de la carta de damas (El Alba)', async () => {
    buscar.mockResolvedValueOnce([fila('alba-d', 'C.G. El Alba - El Alba (DAMAS)'), fila('alba-v', 'C.G. El Alba - El Alba (VARONES)')])
    const { result, onSelect } = await conRocas()
    act(() => result.current.onSearchInput('alba'))
    await waitFor(() => expect(result.current.searchClubGroups).toHaveLength(1))
    act(() => result.current.handleClubClick(result.current.searchClubGroups[0]))
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'alba-v' }))
  })
})

describe('useCourseSelector — buscar', () => {
  it('mientras la búsqueda no responde no dice que no hay canchas', async () => {
    buscar.mockResolvedValueOnce([])
    const { result } = await conRocas()
    act(() => result.current.onSearchInput('leones'))
    expect(result.current.searchLoading).toBe(true)
    expect(result.current.noSearchMatch).toBe(false)
    await waitFor(() => expect(result.current.noSearchMatch).toBe(true))
  })

  it('la respuesta tardía de una búsqueda anterior no pisa a la vigente', async () => {
    let soltar: (v: unknown[]) => void = () => {}
    buscar.mockImplementationOnce(() => new Promise(r => { soltar = r })).mockResolvedValueOnce([CATALOGO[0]])
    const { result } = await conRocas()
    act(() => result.current.onSearchInput('le'))
    await waitFor(() => expect(buscar).toHaveBeenCalledWith('le'))
    act(() => result.current.onSearchInput('rocas'))
    await waitFor(() => expect(result.current.searchClubGroups).toHaveLength(1))
    await act(async () => { soltar([]) })
    expect(result.current.searchClubGroups).toHaveLength(1)
  })
})

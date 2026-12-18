// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { CourseRow } from './catalogo'

const fila = (id: string, nombre: string): CourseRow => ({
  id, nombre, par_total: 72, fuente: 'fedegolf', datos_verificados: true, fedegolf_club_id: 17, parent_id: null, loop_nombre: null,
})
const ROCAS = 'C.G. Rocas De Santo Domingo'
const CATALOGO: CourseRow[] = [fila('antigua', `${ROCAS} - Antigua (VARONES)`), fila('ab', `${ROCAS} - Azul - Blanca (VARONES)`), fila('ba', `${ROCAS} - Blanca - Azul (VARONES)`)]

vi.mock('@/lib/data/catalogo-de-canchas', () => ({
  fetchCatalogoFedegolf: async () => CATALOGO,
  buscarCanchasDelCatalogo: async () => [],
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

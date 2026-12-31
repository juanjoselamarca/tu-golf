import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { EstadoDeCancha } from '../../hooks/useSetupDeCancha'

const selector = vi.hoisted(() => ({ busqueda: '' }))
vi.mock('@/components/course-selector/useCourseSelector', () => ({
  useCourseSelector: () => ({
    allCourses: [], loading: false, selectedName: '', selectedCourse: null, gender: 'M', setGender: vi.fn(),
    searchQuery: selector.busqueda, searchLoading: false, favorites: [], recents: [], expandedClubKey: null,
    sortedClubGroups: [], searchClubGroups: [], onSearchInput: vi.fn(), doSelect: vi.fn(), toggleFavorite: vi.fn(),
    isFavorite: () => false, selectCustom: vi.fn(), deseleccionar: vi.fn(), handleClubClick: vi.fn(),
    hasSearch: selector.busqueda !== '', noSearchMatch: false,
  }),
}))

import { CabeceraDeLaCancha } from './CabeceraDeLaCancha'

const ronda = {
  fecha: '2026-12-27', course_name: 'C.G. Los Leones', holes: 18, formato_juego: 'stroke_play', modo_juego: 'gross',
  cancha: { club: 'C.G. Los Leones', recorrido: null }, jugadores: [{}, {}],
} as unknown as RondaReciente
const setup = { error: false, details: null, reintentar: vi.fn() } as unknown as EstadoDeCancha

const pintar = (onRepetir = vi.fn()) => {
  render(
    <CabeceraDeLaCancha cancha="C.G. Lomas De La Dehesa" cargando={false} setup={setup} onElegirCancha={vi.fn()}
      rondasRecientes={[ronda]} onRepetir={onRepetir} />,
  )
  return onRepetir
}

afterEach(() => { cleanup(); selector.busqueda = ''; vi.restoreAllMocks() })

describe('CabeceraDeLaCancha al tocar «Cambiar»', () => {
  it('el buscador va antes que «Tus últimas rondas» y sube a la vista (el teclado tapa media pantalla)', () => {
    const subir = vi.fn()
    Element.prototype.scrollIntoView = subir
    pintar()
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    const buscador = screen.getByLabelText('Buscar cancha')
    const rondas = screen.getByText('Tus últimas rondas')
    expect(buscador.compareDocumentPosition(rondas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.activeElement).toBe(buscador)
    expect(subir).toHaveBeenCalled()
  })

  it('al escribir quedan solo los resultados', () => {
    selector.busqueda = 'leones'
    pintar()
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    expect(screen.queryByText('Tus últimas rondas')).toBeNull()
  })

  it('repetir una ronda desde ahí la carga y cierra el buscador', () => {
    const onRepetir = pintar()
    fireEvent.click(screen.getByRole('button', { name: /^Cambiar la cancha/ }))
    fireEvent.click(screen.getByRole('button', { name: /C\.G\. Los Leones/ }))
    expect(onRepetir).toHaveBeenCalledWith(ronda)
    expect(screen.queryByLabelText('Buscar cancha')).toBeNull()
  })
})

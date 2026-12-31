'use client'

// src/components/course-selector/useCourseSelector.ts
//
// Estado y acciones del selector de canchas: catálogo, búsqueda con espera de 300 ms, cancha elegida, género,
// favoritas y recientes, y el club abierto. Movido tal cual desde CourseSelector.tsx al ordenarlo (PR 6 crear torneo
// v4); la vista solo pinta lo que devuelve.

import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useCanchasGuardadas, saveToStorage, conReciente, RECENTS_KEY } from '@/hooks/useCanchasGuardadas'
import { buscarCanchasDelCatalogo, fetchCatalogoFedegolf } from '@/lib/data/catalogo-de-canchas'
import {
  claveDelClub, clubesConRecorridosOrdenados, esClubFedegolf, idYParDelGenero, mergeCourses, ordenarPorPopularidad,
  type ClubGroup, type CourseRow, type FavoriteCourse, type Gender, type MergedCourse,
} from './catalogo'

const FAVORITES_KEY = 'golfers_favorite_courses'
const MAX_FAVORITES = 5

/** Lo que el selector le entrega a quien lo usa al elegir una cancha. */
export interface CanchaDelSelector {
  id: string | null
  nombre: string
  par_total: number | null
  fuente: string | null
}

export function useCourseSelector({ onSelect, initialValue, elegirClub }: {
  onSelect: (course: CanchaDelSelector) => void
  initialValue?: string
  /**
   * Si devuelve true para las fichas de un club de varios recorridos, tocarlo elige su primera ficha (la cancha se
   * precisa después, fuera del selector); si no, el club se abre con su lista, como siempre.
   */
  elegirClub?: (fichaIds: string[]) => boolean
}) {
  const [allCourses, setAllCourses] = useState<MergedCourse[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedName, setSelectedName] = useState(initialValue ?? '')
  const [selectedCourse, setSelectedCourse] = useState<MergedCourse | null>(null)
  const [gender, setGender] = useState<Gender>('M')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<CourseRow[]>([])
  const [searchLoading, setSearchLoading] = useState(false)
  // Al montar, cada entrada guardada se lleva a su ficha vigente (LB-21: la manual archivada → FedeGolf).
  const [favorites, setFavorites] = useCanchasGuardadas(FAVORITES_KEY)
  const [recents, setRecents] = useCanchasGuardadas(RECENTS_KEY)
  const [expandedClubKey, setExpandedClubKey] = useState<string | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Lo último que se escribió: la respuesta de una búsqueda anterior que llega tarde no pisa a la vigente. */
  const vigenteRef = useRef('')

  // Load all fedegolf courses on mount (parents + children for loop info)
  useEffect(() => {
    async function load() {
      setLoading(true)
      const data = await fetchCatalogoFedegolf()
      if (data) {
        setAllCourses(mergeCourses(data))
      }
      setLoading(false)
    }
    load()
  }, [])

  // Group by club and sort by popularity
  const sortedClubGroups = useMemo(() => ordenarPorPopularidad(clubesConRecorridosOrdenados(allCourses)), [allCourses])

  // Search handler — fetch parents + their children for loop info
  const handleSearch = useCallback(async (query: string) => {
    if (query.length < 2) {
      setSearchResults([])
      return
    }
    const encontradas = await buscarCanchasDelCatalogo(query)
    if (vigenteRef.current !== query) return
    setSearchResults(encontradas)
    setSearchLoading(false)
  }, [])

  const onSearchInput = (value: string) => {
    setSearchQuery(value)
    vigenteRef.current = value
    // Desde la primera letra, no desde que parte la búsqueda: en esa espera se leía «No se encontraron canchas».
    setSearchLoading(value.length >= 2)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => handleSearch(value), 300)
  }

  const mergedSearchResults = useMemo(() => mergeCourses(searchResults), [searchResults])

  const searchClubGroups = useMemo(() => clubesConRecorridosOrdenados(mergedSearchResults), [mergedSearchResults])

  // Select a course
  // `recordar: false` = elegida de paso (el atajo de club): la ficha final la guarda quien la precisa.
  const doSelect = useCallback((course: MergedCourse, g: Gender, recordar = true) => {
    const { id, par } = idYParDelGenero(course, g)

    setSelectedName(course.displayName)
    setSelectedCourse(course)
    setGender(g)

    // Add to recents
    const asFav: FavoriteCourse = {
      displayName: course.displayName,
      clubName: course.clubName,
      clubId: course.clubId,
      varonesId: course.varonesId,
      damasId: course.damasId,
      varonesParTotal: course.varonesParTotal,
      damasParTotal: course.damasParTotal,
      fuente: course.fuente,
    }
    if (recordar) {
      setRecents(prev => {
        const updated = conReciente(prev, asFav)
        saveToStorage(RECENTS_KEY, updated)
        return updated
      })
    }

    onSelect({
      id,
      nombre: course.displayName,
      par_total: par,
      fuente: course.fuente,
    })
  }, [onSelect, setRecents])

  // Toggle favorite
  const toggleFavorite = useCallback((course: MergedCourse | FavoriteCourse) => {
    setFavorites(prev => {
      const exists = prev.some(f => f.displayName === course.displayName && f.clubId === course.clubId)
      let updated: FavoriteCourse[]
      if (exists) {
        updated = prev.filter(f => !(f.displayName === course.displayName && f.clubId === course.clubId))
      } else {
        if (prev.length >= MAX_FAVORITES) return prev
        const asFav: FavoriteCourse = {
          displayName: course.displayName,
          clubName: course.clubName,
          clubId: course.clubId,
          varonesId: 'varonesId' in course ? course.varonesId : null,
          damasId: 'damasId' in course ? course.damasId : null,
          varonesParTotal: 'varonesParTotal' in course ? course.varonesParTotal : null,
          damasParTotal: 'damasParTotal' in course ? course.damasParTotal : null,
          fuente: course.fuente,
        }
        updated = [...prev, asFav]
      }
      saveToStorage(FAVORITES_KEY, updated)
      return updated
    })
  }, [setFavorites])

  const isFavorite = useCallback((displayName: string, clubId: number | null) => {
    return favorites.some(f => f.displayName === displayName && f.clubId === clubId)
  }, [favorites])

  // Select custom course from search
  const selectCustom = () => {
    if (!searchQuery.trim()) return
    setSelectedName(searchQuery.trim())
    onSelect({
      id: null,
      nombre: searchQuery.trim(),
      par_total: null,
      fuente: null,
    })
  }

  /** «Cambiar»: vuelve a la lista. */
  const deseleccionar = () => {
    setSelectedName('')
    setSelectedCourse(null)
  }

  const handleClubClick = (group: ClubGroup) => {
    // Solo un club FedeGolf: sus fichas son las que el paso sabe ofrecer como recorridos (`recorridosDelClub`).
    if (group.courses.length === 1) {
      doSelect(group.courses[0], gender)
      return
    }
    const fichaIds = group.courses.map(c => c.varonesId ?? c.damasId).filter((id): id is string => !!id)
    if (elegirClub && esClubFedegolf(group) && fichaIds.length === group.courses.length && elegirClub(fichaIds)) {
      doSelect(group.courses[0], gender, false)
      return
    }
    const key = claveDelClub(group)
    setExpandedClubKey(prev => (prev === key ? null : key))
  }

  const hasSearch = searchQuery.length >= 2
  const noSearchMatch = hasSearch && !searchLoading && mergedSearchResults.length === 0

  return {
    allCourses, loading, selectedName, selectedCourse, gender, setGender, searchQuery, searchLoading, favorites, recents,
    expandedClubKey, sortedClubGroups, searchClubGroups, onSearchInput, doSelect, toggleFavorite, isFavorite,
    selectCustom, deseleccionar, handleClubClick, hasSearch, noSearchMatch,
  }
}

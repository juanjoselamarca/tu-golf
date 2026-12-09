import { useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { PROFILE_SEARCH_MIN_CHARS } from '@/lib/profile-search'

export interface Profile {
  id: string
  name: string
  email: string
  indice: number | null
}

/**
 * Búsqueda con debounce de perfiles para inscribir jugadores + manejo del
 * dropdown de resultados (cierre por click afuera). Extraído verbatim de
 * JugadoresPanel — sin cambio de comportamiento.
 */
export function useProfileSearch() {
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Profile[]>([])
  const [searching, setSearching] = useState(false)
  const [failed, setFailed] = useState(false)
  const [showResults, setShowResults] = useState(false)
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null)

  // Debounced search. Bajo el mínimo no se llama a la API: el servidor descuenta cada pedido de su límite de 30 por
  // minuto, y con 28 altas seguidas las letras sueltas lo agotaban (revisión 09-dic). `vigente` descarta la respuesta
  // de una búsqueda ya reemplazada: con 4G lento, la vieja llegaba tarde y mostraba «Nadie con cuenta se llama…» del
  // texto anterior, y el comité podía agregar a mano a alguien que sí tiene cuenta.
  useEffect(() => {
    const consulta = search.trim()
    if (consulta.length < PROFILE_SEARCH_MIN_CHARS) { setResults([]); setSearching(false); setFailed(false); return }
    let vigente = true
    setSearching(true)
    const timer = setTimeout(async () => {
      // La búsqueda por email vive en el servidor (API autenticada): el email de
      // profiles ya no es legible por el cliente público (RLS column-level).
      try {
        const res = await fetch(`/api/profiles/search?q=${encodeURIComponent(consulta)}`)
        const json = res.ok ? await res.json() : { results: [] }
        if (!vigente) return
        setResults((json.results as Profile[]) || [])
        setFailed(!res.ok)
      } catch (err) {
        if (!vigente) return
        captureError(err, { context: 'useProfileSearch.search', meta: { query: consulta } })
        setResults([])
        setFailed(true)
      }
      setSearching(false)
      setShowResults(true)
    }, 300)
    return () => { vigente = false; clearTimeout(timer) }
  }, [search])

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowResults(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  /** Resetea búsqueda + selección (tras inscribir). */
  function reset() {
    setSelectedProfile(null)
    setSearch('')
    setResults([])
  }

  return {
    dropdownRef,
    search, setSearch,
    results, searching, failed,
    showResults, setShowResults,
    selectedProfile, setSelectedProfile,
    reset,
  }
}

'use client'

import type { CSSProperties } from 'react'
import { PROFILE_SEARCH_MIN_CHARS } from '@/lib/profile-search'
import { FONT_SIZE } from '@/lib/font-size'

const texto: CSSProperties = { margin: '6px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)', lineHeight: 1.45 }

interface Props {
  search: string
  searching: boolean
  failed: boolean
  /** El dropdown está abierto (no se eligió a nadie todavía). */
  abierto: boolean
  cantidad: number
  /** Qué hacer cuando no aparece nadie. Sin él: «Sin resultados para «…».». */
  sinResultados?: string
}

/**
 * Lo que dice la búsqueda de perfiles mientras no hay resultados que mostrar: buscando, falló (p. ej. el tope de 30
 * búsquedas por minuto) o nadie con ese nombre. Sin esto la hoja quedaba en silencio y el comité no sabía si esperar,
 * reintentar o agregarlo a mano (simulación LB Open, 09-dic).
 */
export function EstadoBusquedaPerfil({ search, searching, failed, abierto, cantidad, sinResultados }: Props) {
  const consulta = search.trim()
  if (consulta.length < PROFILE_SEARCH_MIN_CHARS) return null
  let mensaje: string | null = null
  if (searching) mensaje = 'Buscando…'
  else if (abierto && failed) mensaje = 'No se pudo buscar. Inténtalo de nuevo en un momento.'
  else if (abierto && cantidad === 0) mensaje = sinResultados ?? `Sin resultados para «${consulta}».`
  return (
    <p style={texto} aria-live="polite" role="status">
      {mensaje}
    </p>
  )
}

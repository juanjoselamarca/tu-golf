'use client'

// Capitán de cada equipo de la copa (inbox 10-dic-2026): el organizador elige UN jugador por equipo; la C va junto a
// ese jugador en el tablero. No cambia el puntaje y se puede cambiar en cualquier momento.

import { useCallback, useEffect, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import type { EquipoConCapitan } from '@/lib/data/tournaments/capitanes-de-copa'

interface Respuesta { equipos: EquipoConCapitan[]; disponible: boolean }

export const ERROR_AL_LEER_CAPITANES = 'No se pudieron leer los capitanes.'
export const ERROR_AL_GUARDAR_CAPITAN = 'No se pudo guardar el capitán. Intenta de nuevo.'

export interface CapitanesDeLaCopa {
  cargando: boolean
  equipos: EquipoConCapitan[]
  /** La migración está aplicada (si no, no se puede designar). */
  disponible: boolean
  guardando: boolean
  error: string | null
  reintentar: () => void
  /** Designa al capitán del equipo; `null` lo quita. */
  designar: (categoriaId: string, playerId: string | null) => void
}

/** `clave`: cambia cuando cambian los inscritos o sus equipos (se releen los equipos). */
export function useCapitanesDeLaCopa(slug: string, clave: string): CapitanesDeLaCopa {
  const [datos, setDatos] = useState<Respuesta | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const url = `/api/torneos/${encodeURIComponent(slug)}/capitanes`
  const vigente = useRef(0)

  /** `conservarError`: la relectura tras un rechazo no borra el motivo que el organizador tiene que ver. */
  const leer = useCallback(async (conservarError = false) => {
    const pedido = ++vigente.current
    try {
      const res = await fetch(url, { cache: 'no-store' })
      if (!res.ok) throw new Error(`capitanes GET ${res.status}`)
      const json = (await res.json()) as Respuesta
      if (pedido === vigente.current) { setDatos(json); if (!conservarError) setError(null) }
    } catch (err) {
      void captureError(err, { context: 'organizador.capitanes.leer', meta: { slug } })
      if (pedido === vigente.current) setError(ERROR_AL_LEER_CAPITANES)
    }
  }, [url, slug])

  useEffect(() => { void leer() }, [leer, clave])

  const designar = useCallback(async (categoriaId: string, playerId: string | null) => {
    if (!datos || !datos.disponible || guardando) return
    const equipo = datos.equipos.find((e) => e.id === categoriaId)
    if (!equipo || equipo.capitanId === playerId) return
    const antes = datos
    setGuardando(true)
    setError(null)
    setDatos({ ...datos, equipos: datos.equipos.map((e) => (e.id === categoriaId ? { ...e, capitanId: playerId } : e)) })
    try {
      const res = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ categoriaId, playerId }) })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string }
        setDatos(antes)
        setError(json.error ?? ERROR_AL_GUARDAR_CAPITAN)
        if (res.status === 409 || res.status === 404) void leer(true)
        return
      }
      void leer()
    } catch (err) {
      void captureError(err, { context: 'organizador.capitanes.guardar', meta: { slug } })
      setDatos(antes)
      setError(ERROR_AL_GUARDAR_CAPITAN)
    } finally {
      setGuardando(false)
    }
  }, [datos, guardando, url, slug, leer])

  return {
    cargando: datos == null && error == null,
    equipos: datos?.equipos ?? [],
    disponible: datos?.disponible ?? false,
    guardando,
    error,
    reintentar: () => { void leer() },
    designar: (categoriaId, playerId) => { void designar(categoriaId, playerId) },
  }
}

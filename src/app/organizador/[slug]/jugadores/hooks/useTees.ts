// hooks/useTees.ts
//
// Estado + handler para asignar tee_id a jugadores (feature bug #6 inbox).
// Carga course_tees del course del torneo y dispara PATCH al API route. También el catálogo de hoyos de la cancha: el
// HCP visible del inscrito mide contra el par de 18 del motor (`hcpVisibleDelInscrito`), no contra la ficha.

import { useState, useCallback, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { getTeesElegiblesDelTorneo } from '@/lib/data/course-tees'
import { fetchCourseHolesOLanza, type Client } from '@/lib/data/tournaments/leaderboard'
import type { CatalogoDeHoyos } from '@/golf/core/hcp-visible-del-inscrito'
import { captureError } from '@/lib/error-tracking'
import { useContextoDelPanel } from './contextoDelPanel'

export function useTees({
  slug,
  courseId,
}: {
  slug: string
  courseId: string | null
}) {
  const [courseTees, setCourseTees] = useState<CourseTeeRow[]>([])
  const [catalogo, setCatalogo] = useState<CatalogoDeHoyos>([])
  // La lectura de la cancha falló: sin esto el HCP quedaría en «--» para siempre, sin decir por qué.
  const [errorAlCargar, setErrorAlCargar] = useState(false)
  const [intento, setIntento] = useState(0)
  const reintentar = useCallback(() => { setErrorAlCargar(false); setIntento((n) => n + 1) }, [])
  const [loading, setLoading] = useState<Set<string>>(new Set())
  const [errors, setErrors] = useState<Map<string, string>>(new Map())
  // Los tees de la cancha ya se leyeron: antes, un HCP calculado caería a los ratings de la cancha y no al tee del
  // jugador (sin cancha no hay nada que leer).
  const [cargados, setCargados] = useState(!courseId)

  useEffect(() => {
    if (!courseId) return
    let cancelled = false
    ;(async () => {
      try {
        const supabase = createClient()
        // El mismo catálogo que lee el inicio del torneo (`fetchContextoHcpDeEquipos`), ordenado por número.
        const [todos, hoyos] = await Promise.all([
          getTeesElegiblesDelTorneo(supabase, courseId),
          fetchCourseHolesOLanza(supabase as unknown as Client, courseId),
        ])
        if (!cancelled) {
          setCourseTees(todos)
          setCatalogo(hoyos)
          setErrorAlCargar(false)
          setCargados(true)
        }
      } catch (err) {
        if (!cancelled) setErrorAlCargar(true)
        void captureError(err, {
          context: 'useTees.loadTees',
          meta: { courseId },
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [courseId, intento])

  // Con error no se espera: el panel ofrece reintentar y agregar la lista no puede quedar trabado.
  const publicarLectura = useContextoDelPanel()?.setLeyendoTees
  useEffect(() => { publicarLectura?.(!cargados && !errorAlCargar) }, [publicarLectura, cargados, errorAlCargar])

  const assignTee = useCallback(
    async (playerId: string, teeId: string | null) => {
      setLoading(prev => {
        const s = new Set(prev)
        s.add(playerId)
        return s
      })
      setErrors(prev => {
        const m = new Map(prev)
        m.delete(playerId)
        return m
      })
      try {
        const res = await fetch(`/api/torneos/${slug}/players/${playerId}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ tee_id: teeId }),
        })
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string }
          throw new Error(body.error ?? `HTTP ${res.status}`)
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'unknown'
        setErrors(prev => new Map(prev).set(playerId, msg))
        setTimeout(() => {
          setErrors(prev => {
            const m = new Map(prev)
            m.delete(playerId)
            return m
          })
        }, 3000)
        void captureError(err, {
          context: 'useTees.assignTee',
          meta: { playerId, teeId, slug },
        })
        throw err
      } finally {
        setLoading(prev => {
          const s = new Set(prev)
          s.delete(playerId)
          return s
        })
      }
    },
    [slug]
  )

  return { courseTees, catalogo, cargados, errorAlCargar, reintentar, loading, errors, assignTee }
}

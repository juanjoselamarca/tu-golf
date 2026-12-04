// hooks/useTees.ts
//
// Estado + handler para asignar tee_id a jugadores (feature bug #6 inbox).
// Carga course_tees del course del torneo y dispara PATCH al API route.

import { useState, useCallback, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { getTeesElegiblesDelTorneo } from '@/lib/data/course-tees'
import { captureError } from '@/lib/error-tracking'

export function useTees({
  slug,
  courseId,
}: {
  slug: string
  courseId: string | null
}) {
  const [courseTees, setCourseTees] = useState<CourseTeeRow[]>([])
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
        const todos = await getTeesElegiblesDelTorneo(createClient(), courseId)
        if (!cancelled) {
          setCourseTees(todos)
          setCargados(true)
        }
      } catch (err) {
        void captureError(err, {
          context: 'useTees.loadTees',
          meta: { courseId },
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [courseId])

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

  return { courseTees, cargados, loading, errors, assignTee }
}

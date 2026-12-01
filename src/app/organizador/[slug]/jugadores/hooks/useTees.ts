// hooks/useTees.ts
//
// Estado + handler para asignar tee_id a jugadores (feature bug #6 inbox).
// Carga course_tees del course del torneo y dispara PATCH al API route.

import { useState, useCallback, useEffect } from 'react'
import { createClient } from '@/lib/supabase'
import { COURSE_TEE_COLUMNS, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { COURSE_VARIANT_COLUMNS, getTeesWithGenderVariants } from '@/lib/data/course-tees'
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

  useEffect(() => {
    if (!courseId) return
    let cancelled = false
    ;(async () => {
      try {
        const supabase = createClient()
        const [{ data, error }, { data: course, error: cErr }] = await Promise.all([
          supabase
            .from('course_tees')
            .select(COURSE_TEE_COLUMNS)
            .eq('course_id', courseId)
            .order('yardaje_total', { ascending: false }),
          supabase.from('courses').select(COURSE_VARIANT_COLUMNS).eq('id', courseId).maybeSingle(),
        ])
        if (error || cErr) throw error ?? cErr
        const propios = (data ?? []) as unknown as CourseTeeRow[]
        // LB-24: también los tees de la carta hermana (FedeGolf publica DAMAS y VARONES aparte), para que el
        // organizador pueda asignar «rojo · Damas». Los propios van primero (los busca así resolvePlayerTee).
        const todos = course ? await getTeesWithGenderVariants(supabase, course as never, propios) : propios
        if (!cancelled) setCourseTees(todos)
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

  return { courseTees, loading, errors, assignTee }
}

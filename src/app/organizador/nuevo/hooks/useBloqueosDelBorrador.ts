// src/app/organizador/nuevo/hooks/useBloqueosDelBorrador.ts
//
// Lo que impide apretar «Crear torneo», en el orden del formulario (nombre y fecha, cancha, cómo juegan). Única fuente
// del botón y de la línea «Falta: …» de cada paso (sacado de `DraftFooter` al partir el editor en tres pasos).

import { useMemo } from 'react'
import type { TournamentConfig } from '@/lib/draft/types'
import { validateGolfRules, type ValidationError } from '@/golf/tournament-config-validator'
import type { CourseOption } from '../types'
import { bloqueosDeCanchasNoAptas } from '../lo-que-falta'

export interface BloqueosDelBorrador {
  bloqueos: ValidationError[]
  /** Sin ningún bloqueo: «Crear torneo» se puede apretar. */
  listo: boolean
}

export function useBloqueosDelBorrador(config: TournamentConfig | null, courses: readonly CourseOption[]): BloqueosDelBorrador {
  // Sin borrador cargado todavía (pantalla de inicio o cargando) no hay nada que validar.
  const validation = useMemo(() => (config ? validateGolfRules(config) : null), [config])
  // Guardarrail de rating: espeja el gate duro del servidor (`api/torneos/draft/[id]/create-tournament`) para que el
  // organizador vea el motivo ANTES de apretar «Crear torneo», no como error después.
  const canchasNoAptas = useMemo(() => (config ? bloqueosDeCanchasNoAptas(config.rounds, courses) : []), [config, courses])

  return useMemo(() => {
    if (!config || !validation) return { bloqueos: [], listo: false }
    const out: ValidationError[] = []
    if (!config.name?.trim()) out.push({ code: 'name_required', field: 'name', message: 'Falta el nombre del torneo' })
    if (!config.date_start) out.push({ code: 'date_required', field: 'date_start', message: 'Falta la fecha de inicio' })
    config.rounds.forEach((r, idx) => {
      if (!r.date) {
        out.push({ code: 'round_date_required', field: `rounds[${idx}].date`, message: `Falta fecha en la ronda ${r.round_number}` })
      }
      if (!r.course_id) {
        out.push({ code: 'round_course_required', field: `rounds[${idx}].course_id`, message: `Falta cancha en la ronda ${r.round_number}` })
      }
    })
    out.push(...validation.errors, ...canchasNoAptas)
    const listo = validation.isReadyToCreate && validation.errors.length === 0 && canchasNoAptas.length === 0 && out.length === 0
    return { bloqueos: out, listo }
  }, [config, validation, canchasNoAptas])
}

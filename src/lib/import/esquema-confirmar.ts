/**
 * Esquema zod del body de `POST /api/import/confirm`. Vive fuera de la ruta para poder
 * probarlo con un `safeParse` real (una ruta de Next sólo puede exportar sus handlers).
 */
import { z } from 'zod'
import { paresValidosDelImport } from '@/golf/core/holes'

// ── Zod schema for request validation ────────────────────────
export const ImportRoundSchema = z.object({
  tempId: z.string().min(1).max(100),
  played_at: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Fecha inválida'),
  course_name: z.string().min(1).max(200),
  total_gross: z.number().int().min(9).max(200),
  holes_played: z.union([z.literal(9), z.literal(18)]),
  scores: z.record(z.string(), z.number().int().min(1).max(20)),
  // Mismo criterio que `parPerHoleArray` (par 3..6), pero por hoyo: un par mal leído en la
  // foto pierde sólo ese hoyo (lo rellena el catálogo), nunca la ronda ni el lote entero.
  par_per_hole: z.record(z.string(), z.unknown()).optional().nullable().transform(paresValidosDelImport),
  course_rating: z.number().min(50).max(90).optional().nullable(),
  slope_rating: z.number().int().min(55).max(155).optional().nullable(),
  course_id: z.string().uuid().optional().nullable(),
  tee_color: z.string().max(50).optional().nullable(),
  formato_juego: z.enum(['stroke_play', 'stableford', 'match_play', 'best_ball', 'scramble', 'foursome']).optional(),
  modo_juego: z.enum(['gross', 'neto']).optional(),
  metadata: z.object({
    putts: z.number().int().min(0).optional(),
    putts_per_hole: z.record(z.string(), z.number().int().min(0).max(10)).optional(),
    fairways: z.number().int().min(0).optional(),
    gir: z.number().int().min(0).optional(),
    gir_per_hole: z.record(z.string(), z.number().int().min(0).max(1)).optional(),
    reconstruction_method: z.literal('color_bar').optional(),
    ambiguous_holes: z.array(z.number().int().min(1).max(18)).optional(),
    garmin_scorecard_id: z.string().optional(),
    penalties: z.number().int().min(0).optional(),
    tee_box: z.string().optional(),
    course_rating: z.number().optional(),
    slope_rating: z.number().optional(),
    distance_walked: z.number().optional(),
    import_source: z.enum(['garmin_zip', 'csv', 'photo_scan', 'fit']).optional(),
    is_duplicate: z.boolean().optional(),
    existing_id: z.boolean().optional(),
    // Loops de un club de 27h (`fetchHoyosDeLaRonda`).
    recorridos: z.array(z.string().max(100)).max(3).nullable().optional(),
  }).passthrough().optional(),
  import_confidence: z.number().min(0).max(1),
  validation: z.object({
    valid: z.boolean(),
    holesPlayed: z.number().int().min(1).max(18),
    issues: z.array(z.object({
      type: z.enum(['missing_score', 'score_out_of_range', 'unknown_course', 'incomplete_round']),
      holeNumber: z.number().int().optional(),
      message: z.string(),
      canFix: z.boolean(),
    })),
  }),
})

export const ConfirmBodySchema = z.object({
  job_id: z.string().uuid(),
  rounds: z.array(ImportRoundSchema).min(1).max(200),
})

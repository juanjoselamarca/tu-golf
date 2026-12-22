/**
 * buildPlayerContext — construye el contexto completo del jugador para tAIger+.
 *
 * Usado por:
 * - /api/taiger/context (endpoint legacy, lo expone via HTTP)
 * - /api/taiger/chat (consumo directo, sin fetch HTTP server-to-server)
 *
 * Procesa el 100% de las rondas del jugador (sin .limit) para que stats agregados
 * reflejen toda la historia. El detalle hoyo-por-hoyo se incluye solo para las
 * ultimas 10 rondas — el resto el coach lo consulta via tools (get_round_by_date,
 * get_round_by_id) cuando el jugador las menciona.
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import { rondasDelCoach } from '@/lib/data/historical-rounds-filters'
import type { TaigerContext } from './prompts'
import { parJugadoDeLaRonda, parsPorPosicion } from './hole-pars'
import { inferHoles } from '@/golf/core/holes'
import { numerosDeLasPosiciones, tieneGolpes } from '@/golf/core/hoyos-jugados'

/** Número real de cada posición de la tarjeta (`metadata.hoyos`), o null si no viene. */
function metadataHoyos(r: unknown): number[] | null {
  const hoyos = (r as { metadata?: { hoyos?: unknown } | null }).metadata?.hoyos
  return Array.isArray(hoyos) && hoyos.every(h => Number.isInteger(h)) ? (hoyos as number[]) : null
}

/** Lo que el coach necesita de una ronda para el resumen hoyo a hoyo. */
export interface RondaHoyoAHoyo {
  scores: unknown
  par_per_hole?: unknown
  metadata?: unknown
}

/**
 * Birdies, eagles e ida/vuelta de todas las rondas. Un hoyo sin par no cuenta para
 * birdies/eagles (nunca se supone par 4); un golpe en 0 o null es un hoyo sin jugar
 * (`tieneGolpes`, el mismo predicado de `hoyosConGolpes`), no un eagle. Ida y vuelta van
 * por el NÚMERO REAL de hoyo: una ronda de 9 desde el 10 suma en la vuelta, no en la ida.
 */
export function resumenHoyoAHoyo(rondas: readonly RondaHoyoAHoyo[]) {
  let totalBirdies = 0, totalEagles = 0
  let front9Sum = 0, front9Count = 0
  let back9Sum = 0, back9Count = 0
  for (const r of rondas) {
    const scores = r.scores
    if (!Array.isArray(scores)) continue
    const hoyosReales = metadataHoyos(r)
    const numeros = numerosDeLasPosiciones(scores.length, hoyosReales)
    // par_per_hole denormalizado en la ronda (el parser lo guarda al importar).
    const pares = parsPorPosicion(r.par_per_hole ?? null, null, hoyosReales, scores.length)
    scores.forEach((s: unknown, i: number) => {
      if (typeof s !== 'number' || !tieneGolpes(s)) return
      const par = pares[i]
      if (par != null) {
        const diff = s - par
        if (diff <= -2) totalEagles++
        else if (diff === -1) totalBirdies++
      }
      if (numeros[i] <= 9) { front9Sum += s; front9Count++ }
      else                 { back9Sum  += s; back9Count++ }
    })
  }
  return { totalBirdies, totalEagles, front9Sum, front9Count, back9Sum, back9Count }
}

/**
 * Pares hoyo a hoyo para el LLM, POR POSICIÓN (clave i + 1 = scores[i]), igual que los
 * golpes: la tarjeta manda y el catálogo (por número real de hoyo, vía metadata.hoyos)
 * rellena. Una ronda de 9 desde el 10 recibe los pares del 10..18, no los del 1..9. Un
 * hoyo sin par queda fuera (nunca par 4). null si no hay ningún par.
 */
export function paresParaElCoach(
  scores: readonly unknown[],
  parPerHole: unknown,
  catalogoPorNumero: Readonly<Record<number, number>> | null | undefined,
  hoyos: readonly number[] | null,
): Record<number, number> | null {
  if (scores.length === 0) return null
  const pares = parsPorPosicion(parPerHole, catalogoPorNumero, hoyos, scores.length)
  const conPar = pares.flatMap((p, i) => (p != null ? [[i + 1, p] as const] : []))
  return conPar.length > 0 ? Object.fromEntries(conPar) : null
}

// PlayerContext es un alias de TaigerContext (definido en prompts.ts) para
// que buildContextString pueda consumir directo el output de buildPlayerContext.
export type PlayerContext = TaigerContext

function getHandicapRange(handicap: number | null): string {
  if (handicap == null) return '20-30'
  if (handicap <= 5) return '0-5'
  if (handicap <= 10) return '5-10'
  if (handicap <= 15) return '10-15'
  if (handicap <= 20) return '15-20'
  if (handicap <= 30) return '20-30'
  return '30+'
}

export async function buildPlayerContext(
  supabase: SupabaseClient,
  userId: string,
): Promise<PlayerContext> {
  const profileRes = await supabase.from('profiles').select('name, indice, indice_golfers, nivel').eq('id', userId).single()
  const profile = profileRes.data
  const handicapRange = getHandicapRange(profile?.indice ?? null)

  const [roundsRes, patternsRes, sessionsRes, recommendationsRes, insightsRes, activePlanRes, recentOutcomesRes, planHistoryRes] = await Promise.all([
    // 100% de las rondas — el bug previo de .limit(50) capeaba stats agregados.
    rondasDelCoach(supabase.from('historical_rounds')
      .select('id, course_id, course_name, played_at, scores, total_gross, holes_played, par_per_hole, metadata, courses(par_total)')
      .eq('user_id', userId)),
    supabase.from('player_patterns')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active'),
    supabase.from('taiger_sessions')
      .select('id, session_type, created_at, next_focus, techniques_assigned, messages')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('taiger_recommendations')
      .select('*')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(10),
    supabase.from('collective_insights')
      .select('*')
      .eq('handicap_range', handicapRange)
      .order('computed_at', { ascending: false })
      .limit(5),
    // Cerebro v2 §5.6 — memoria longitudinal sobre plan activo
    supabase.from('coach_plans')
      .select('id, pattern_id, hypothesis, rule, metric, target_value, target_op, baseline_value, duration_days, created_at')
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle(),
    supabase.from('plan_outcomes')
      .select('played_at, metric_value, delta_vs_baseline, target_reached, compliance, plan_id')
      .eq('user_id', userId)
      .order('played_at', { ascending: false })
      .limit(5),
    supabase.from('coach_plans')
      .select('pattern_id, resolution_reason, created_at, resolved_at')
      .eq('user_id', userId)
      .in('status', ['resolved', 'expired', 'superseded', 'cancelled'])
      .order('resolved_at', { ascending: false })
      .limit(3),
  ])

  const rounds = roundsRes.data || []
  const patterns = patternsRes.data || []
  const sessions = sessionsRes.data || []
  const recommendations = recommendationsRes.data || []
  const collectiveInsights = insightsRes.data || []
  const activePlan = activePlanRes.data ?? null
  const recentOutcomesRaw = recentOutcomesRes.data ?? []
  const planHistoryRaw = (planHistoryRes.data ?? []) as Array<{
    pattern_id: string
    resolution_reason: string | null
    created_at: string
    resolved_at: string | null
  }>

  const activePlanId = (activePlan as { id?: string } | null)?.id ?? null
  const recentOutcomes = activePlanId
    ? (recentOutcomesRaw as Array<{
        played_at: string
        metric_value: number
        delta_vs_baseline: number | null
        target_reached: boolean
        compliance: 'full' | 'partial' | 'none' | 'unknown'
        plan_id: string
      }>)
        .filter(o => o.plan_id === activePlanId)
        .map(o => ({
          played_at: o.played_at,
          metric_value: o.metric_value,
          delta_vs_baseline: o.delta_vs_baseline,
          target_reached: o.target_reached,
          compliance: o.compliance,
        }))
    : []

  const planHistory = planHistoryRaw.map(p => ({
    pattern_id: p.pattern_id,
    resolution_reason: p.resolution_reason,
    created_at: p.created_at,
    resolved_at: p.resolved_at,
    total_outcomes: 0,
    full_compliance_count: 0,
  }))

  const validRounds = rounds.filter(r => r.total_gross != null)
  const totalRounds = validRounds.length

  // Modelo híbrido (15-may-2026): normalizar cada ronda a equivalente 18h
  // usando proyección lineal (alineado con WHS chileno: federación ingresa
  // rondas 9h × 2 al historial). El avg primario que ve el LLM es sobre
  // TODAS las rondas en esta escala unificada — coherente con el handicap
  // que el user ya conoce desde su perfil.
  //
  // Mantenemos los avgs reales por bucket (no normalizados) como métricas
  // secundarias para que el coach pueda calcular `mental_fatigue_delta` y
  // comentar la diferencia entre lo que el user proyectaría desde sus 9h
  // y lo que realmente hace en 18h reales (donde sí pega el cansancio).
  const validRounds18 = validRounds.filter(r => inferHoles(r) === 18)
  const validRounds9 = validRounds.filter(r => inferHoles(r) === 9)

  const { totalBirdies, totalEagles, front9Sum, front9Count, back9Sum, back9Count } = resumenHoyoAHoyo(validRounds)

  // Equivalente 18h por ronda: gross × (18 / holes_played).
  // Si holes_played es inválido o desconocido para una ronda específica
  // (no debería pasar tras migration 20260514, pero defensivo), la
  // skipeamos del cálculo normalizado.
  const equivScores18: number[] = []
  for (const r of validRounds) {
    const holes = inferHoles(r)
    if (holes === 9 || holes === 18) {
      equivScores18.push(r.total_gross * (18 / holes))
    }
  }
  const avgScore = equivScores18.length > 0
    ? Math.round(equivScores18.reduce((a, n) => a + n, 0) / equivScores18.length * 10) / 10
    : null
  const bestScore = equivScores18.length > 0 ? Math.round(Math.min(...equivScores18) * 10) / 10 : null

  // Métricas reales por bucket — NO normalizadas. Sirven para el delta de
  // cansancio mental y para que el coach pueda hablar de "tu 18h real" o
  // "tu 9h real" sin recurrir a proyecciones.
  const realAvg18h = validRounds18.length > 0
    ? Math.round(validRounds18.reduce((a, r) => a + r.total_gross, 0) / validRounds18.length * 10) / 10
    : null
  const realAvg9h = validRounds9.length > 0
    ? Math.round(validRounds9.reduce((a, r) => a + r.total_gross, 0) / validRounds9.length * 10) / 10
    : null

  // Delta de cansancio mental: si el jugador proyectara linealmente su 9h
  // a 18h, debería puntuar (realAvg9h × 2). Lo que realmente hace en 18h
  // (realAvg18h) menos esa proyección es lo que pierde por cansancio mental
  // / fatiga / pérdida de foco después del hoyo 9. Solo es estadísticamente
  // útil con ≥3 rondas en cada bucket; sino, lo dejamos en null.
  const mentalFatigueDelta = (realAvg18h != null && realAvg9h != null && validRounds18.length >= 3 && validRounds9.length >= 3)
    ? Math.round((realAvg18h - realAvg9h * 2) * 10) / 10
    : null
  const front9Avg = front9Count > 0 ? Math.round(front9Sum / front9Count * 9 * 10) / 10 : null
  const back9Avg = back9Count > 0 ? Math.round(back9Sum / back9Count * 9 * 10) / 10 : null

  // Detalle hoyo-por-hoyo de las ultimas 10 rondas (era 3, lo expandimos para
  // que el coach tenga mas contexto inmediato sin necesidad de tool calls).
  const top10CourseIds = Array.from(new Set(validRounds.slice(0, 10).map(r => r.course_id).filter(Boolean)))
  const courseParsMap: Record<string, Record<number, number>> = {}
  if (top10CourseIds.length > 0) {
    const { data: courseHoles } = await supabase
      .from('course_holes')
      .select('course_id, numero, par')
      .in('course_id', top10CourseIds)
      .order('numero')
    for (const h of courseHoles ?? []) {
      if (!courseParsMap[h.course_id]) courseParsMap[h.course_id] = {}
      courseParsMap[h.course_id][h.numero] = h.par
    }
  }

  const recentRounds = validRounds.slice(0, 10).map((r, idx) => {
    const scoresArr = Array.isArray(r.scores) ? (r.scores as (number | null)[]) : []
    const playedScores = scoresArr.filter(s => s != null && s > 0).length
    const expectedHoles = r.holes_played ?? (scoresArr.length || 18)
    const playedHoles = playedScores > 0 ? playedScores : expectedHoles
    const roundParPerHole = (r as { par_per_hole?: Record<string, number> | null }).par_per_hole ?? null
    const coursePars = r.course_id ? courseParsMap[r.course_id] : null
    const coursePar = (r as { courses?: { par_total?: number | null } | null })?.courses?.par_total ?? null

    // Regla del golf: vsPar = gross - par REAL de hoyos jugados (fuente: parJugadoDeLaRonda,
    // que nunca supone par 4). Sin par conocido no hay over_under.
    const hoyosReales = metadataHoyos(r)
    const parPlayed = parJugadoDeLaRonda(
      { scores: scoresArr, par_per_hole: roundParPerHole, hoyos: hoyosReales, hoyosDeLaRonda: expectedHoles },
      coursePars,
      coursePar,
    )

    // Pares por posición para el LLM (`paresParaElCoach`); `hoyos` le da al prompt el número real.
    const coursePartsForLLM = idx < 10 ? paresParaElCoach(scoresArr, roundParPerHole, coursePars, hoyosReales) : null
    const numerosReales = numerosDeLasPosiciones(scoresArr.length, hoyosReales)

    return {
      course_name: r.course_name,
      course_id: r.course_id,
      played_at: r.played_at,
      total_gross: r.total_gross,
      holes_played: playedHoles,
      over_under: parPlayed != null ? r.total_gross - parPlayed : undefined,
      scores: idx < 10 ? scoresArr : undefined,
      course_pars: coursePartsForLLM ?? undefined,
      hoyos: idx < 10 && numerosReales.some((h, i) => h !== i + 1) ? numerosReales : undefined,
    }
  })

  const lastSession = sessions.length > 0 ? sessions[0] : null

  return {
    player: {
      name: profile?.name || '',
      handicap: profile?.indice ?? null,
      indice: profile?.indice ?? null,
      // Índice Golfers+ computado desde las rondas (proxy del WHS). Fallback para
      // mostrar stats cuando el jugador aún no registró índice oficial — si no, un
      // usuario con 125 rondas importadas veía "Sin suficientes datos estadísticos".
      indice_golfers: profile?.indice_golfers ?? null,
      total_rounds: totalRounds,
    },
    stats: {
      avg_score: avgScore,
      best_score: bestScore,
      real_avg_18h: realAvg18h,
      real_avg_9h: realAvg9h,
      rounds_18h: validRounds18.length,
      rounds_9h: validRounds9.length,
      mental_fatigue_delta: mentalFatigueDelta,
      total_birdies: totalBirdies,
      total_eagles: totalEagles,
      front9_avg: front9Avg,
      back9_avg: back9Avg,
    },
    patterns: patterns as PlayerContext['patterns'],
    recent_rounds: recentRounds.map(r => ({
      played_at: r.played_at ?? undefined,
      course_name: r.course_name ?? undefined,
      course_id: r.course_id ?? undefined,
      total_gross: r.total_gross,
      over_under: r.over_under,
      scores: r.scores,
      course_pars: r.course_pars,
      hoyos: r.hoyos,
    })),
    last_session: lastSession as PlayerContext['last_session'],
    recent_sessions: sessions as PlayerContext['recent_sessions'],
    active_recommendations: recommendations as PlayerContext['active_recommendations'],
    collective_insights: collectiveInsights as PlayerContext['collective_insights'],
    active_plan: activePlan as PlayerContext['active_plan'],
    recent_outcomes: recentOutcomes,
    plan_history: planHistory,
  }
}

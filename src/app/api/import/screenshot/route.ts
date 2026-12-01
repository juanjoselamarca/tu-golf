import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { validarRonda } from '@/golf/stats/cpi'
import { ERROR_IMPORT_IA_NO_DISPONIBLE, ERROR_IMPORT_LECTURA_FALLIDA, type ImportRoundData } from '@/lib/import-types'
import { normalizeGarminColor, colorToDiff, isAmbiguousColor } from '@/golf/core/colors'
import { extractTeeColor } from '@/golf/courses/tee-resolver'
import { matchCourseInDB } from '@/golf/courses/matching'
import { leerGeneroDelPerfil } from '@/lib/data/perfil'
import { checkRateLimit } from '@/lib/rate-limit'
import { captureError } from '@/lib/error-tracking'
export const dynamic = 'force-dynamic'

// Vercel Hobby: max 60s. Needed because Claude Vision can take 10-30s per image.
export const maxDuration = 60

// ============================================================
// VISION PROMPT — Garmin Golf specific
// Color system verified against real Garmin Golf screenshots:
//   Scorecard: azul oscuro=eagle, celeste=birdie, sin borde=par,
//              dorado/naranja=bogey, rojo=doble bogey+
//   Activity:  azul oscuro=eagle, celeste=birdie, verde=par,
//              dorado/naranja=bogey, rojo=doble bogey+
// ============================================================
const VISION_PROMPT = `You are an expert at reading Garmin Golf app screenshots. There are TWO formats:

**FORMAT 1 — SCORECARD (detailed view of ONE round)**
Shows: club name, tees, date, player name, total score (+/- par), and a grid with:
- Row of hole numbers (1-9 + "Out", then 10-18 + "In")
- Row of par values per hole
- Row of player scores per hole
- Scores have colored borders indicating performance:
  - Dark blue circle = Eagle or better (-2 or less vs par)
  - Light blue / celeste circle = Birdie (-1 vs par)
  - No border = Par (even with par)
  - Gold / orange / amber square = Bogey (+1 vs par)
  - Red square = Double bogey or worse (+2 or more vs par)

For this format, extract EXACT scores from the numbers shown. Also read the par row.

**FORMAT 2 — ACTIVITY LIST (multiple rounds summary)**
Shows a scrollable list of round cards, each with:
- Club name, date, total score, +/- par number
- A small color bar below each round where each colored segment = 1 hole:
  - Dark blue segment = Eagle or better (-2+)
  - Light blue / celeste segment = Birdie (-1)
  - Green segment = Par (0)
  - Gold / orange / amber segment = Bogey (+1)
  - Red segment = Double bogey or worse (+2+)

For this format, extract each round visible. Read the color bar LEFT TO RIGHT.

Respond EXCLUSIVELY with valid JSON (no markdown, no backticks):

For FORMAT 1:
{
  "format": "scorecard",
  "course_name": "string",
  "tees": "string or null",
  "played_at": "YYYY-MM-DD or null",
  "holes_played": 9 or 18,
  "scores": { "1": exact_score, "2": exact_score, ... },
  "total_gross": number,
  "vs_par": number,
  "par_per_hole": { "1": par, "2": par, ... },
  "confidence": 0.0 to 1.0
}

For FORMAT 2:
{
  "format": "activity_list",
  "rounds": [
    {
      "course_name": "string",
      "played_at": "YYYY-MM-DD or null",
      "total_gross": number,
      "vs_par": number,
      "holes_played": 9 or 18,
      "color_sequence": ["gold","green","light_blue","red",...],
      "confidence": 0.0 to 1.0
    }
  ]
}

Rules:
- If you can't read a score number, use null
- If you can't read a date, use null
- confidence reflects how certain you are of the reading
- For FORMAT 2, read ALL rounds visible in the image
- For color_sequence use ONLY: "dark_blue", "light_blue", "green", "gold", "red"
- IMPORTANT: In the activity bar, green = PAR, light_blue = BIRDIE, gold/orange = BOGEY
- If image is NOT a Garmin Golf screenshot, respond: {"error": "not_a_scorecard"}
- Respond ONLY with JSON, nothing else`

// ============================================================
// Score reconstruction from color-bar segments
// Uses garmin-colors.ts as single source of truth
// ============================================================
interface ReconstructionResult {
  scores: Record<string, number>
  confidence: number
  ambiguousHoles: number[]
}

function reconstructScores(
  colorSequence: string[],
  totalGross: number,
  vsPar: number,
  holesPlayed: number,
  coursePars?: Record<number, number>
): ReconstructionResult {
  const holes = colorSequence.length || holesPlayed

  // --- Par distribution via checksum ---
  // parTotal = totalGross - vsPar (e.g. 52 - 16 = 36)
  const parTotal = totalGross - vsPar
  // Build per-hole pars: start all at 4, adjust to match parTotal
  const holePars: number[] = new Array(holes).fill(4)
  if (coursePars) {
    for (let i = 0; i < holes; i++) {
      holePars[i] = coursePars[i + 1] ?? 4
    }
  } else {
    // Distribute to match parTotal
    let currentTotal = holes * 4
    if (currentTotal > parTotal) {
      // Need some par-3s — place at holes 3, 9, 18 (or equivalent)
      const deficit = currentTotal - parTotal
      const par3Positions = holes === 18
        ? [2, 5, 8, 11, 14, 17] // 0-indexed: holes 3,6,9,12,15,18
        : [2, 5, 8]              // 0-indexed: holes 3,6,9
      for (let d = 0; d < deficit && d < par3Positions.length; d++) {
        const pos = par3Positions[d]
        if (pos < holes) {
          holePars[pos] = 3
          currentTotal--
        }
      }
    } else if (currentTotal < parTotal) {
      // Need some par-5s — place at holes 2, 7, 13, 16 (or equivalent)
      const surplus = parTotal - currentTotal
      const par5Positions = holes === 18
        ? [1, 6, 9, 12, 15, 17]
        : [1, 4, 7]
      for (let s = 0; s < surplus && s < par5Positions.length; s++) {
        const pos = par5Positions[s]
        if (pos < holes) {
          holePars[pos] = 5
          currentTotal++
        }
      }
    }
  }

  const parForHole = (h: number) => holePars[h - 1] ?? 4

  // --- Build base scores from colors ---
  const baseScores: Record<string, number> = {}
  const redHoles: number[] = []
  const goldHoles: number[] = []
  let baseTotal = 0

  for (let i = 0; i < holes; i++) {
    const holeNum = i + 1
    const par = parForHole(holeNum)
    const rawColor = colorSequence[i] || 'green'
    const normalized = normalizeGarminColor(rawColor)
    const diff = colorToDiff(rawColor)

    const score = Math.max(1, par + diff)
    baseScores[String(holeNum)] = score
    baseTotal += score

    if (normalized === 'red') {
      redHoles.push(holeNum)
    } else if (normalized === 'gold') {
      goldHoles.push(holeNum)
    }
  }

  // --- Pre-fix: if baseTotal > totalGross, Gemini over-counted reds ---
  // Downgrade reds to golds until baseTotal <= totalGross
  let residual = totalGross - baseTotal
  if (residual < 0 && redHoles.length > 0) {
    // Sort red holes by score descending — downgrade the highest first
    const sortedReds = [...redHoles].sort((a, b) => baseScores[String(b)] - baseScores[String(a)])
    for (const h of sortedReds) {
      if (residual >= 0) break
      // Downgrade from double bogey to bogey (-1 stroke)
      baseScores[String(h)] -= 1
      baseTotal -= 1
      residual += 1
      // Move from red to gold tracking
      const idx = redHoles.indexOf(h)
      if (idx !== -1) redHoles.splice(idx, 1)
      goldHoles.push(h)
    }
  }

  const ambiguousHoles: number[] = []
  const extraAdded: Record<number, number> = {} // track extra per hole
  const MAX_EXTRA_PER_HOLE = 2

  if (residual > 0) {
    // Sort gold holes by base score descending (highest par first)
    goldHoles.sort((a, b) => baseScores[String(b)] - baseScores[String(a)])

    // Pass 1: add +1 to all red holes
    for (const h of redHoles) {
      if (residual <= 0) break
      baseScores[String(h)] += 1
      extraAdded[h] = (extraAdded[h] || 0) + 1
      residual--
    }

    // Pass 2: add +1 to gold holes (highest base score first)
    if (residual > 0) {
      for (const h of goldHoles) {
        if (residual <= 0) break
        if ((extraAdded[h] || 0) >= MAX_EXTRA_PER_HOLE) continue
        baseScores[String(h)] += 1
        extraAdded[h] = (extraAdded[h] || 0) + 1
        residual--
      }
    }

    // Pass 3: another +1 to red holes
    if (residual > 0) {
      for (const h of redHoles) {
        if (residual <= 0) break
        if ((extraAdded[h] || 0) >= MAX_EXTRA_PER_HOLE) continue
        baseScores[String(h)] += 1
        extraAdded[h] = (extraAdded[h] || 0) + 1
        residual--
      }
    }

    // Pass 4: another +1 to gold holes
    if (residual > 0) {
      for (const h of goldHoles) {
        if (residual <= 0) break
        if ((extraAdded[h] || 0) >= MAX_EXTRA_PER_HOLE) continue
        baseScores[String(h)] += 1
        extraAdded[h] = (extraAdded[h] || 0) + 1
        residual--
      }
    }

    // Pass 5 (safety): if still residual, spread +1 across ALL holes that haven't maxed out
    if (residual > 0) {
      for (let i = 0; i < holes && residual > 0; i++) {
        const h = i + 1
        if ((extraAdded[h] || 0) >= MAX_EXTRA_PER_HOLE) continue
        baseScores[String(h)] += 1
        extraAdded[h] = (extraAdded[h] || 0) + 1
        residual--
      }
    }

    // Cap: no score exceeds par + 5 (i.e. max 9 for par 4)
    for (let i = 0; i < holes; i++) {
      const h = i + 1
      const maxScore = parForHole(h) + 5
      if (baseScores[String(h)] > maxScore) {
        baseScores[String(h)] = maxScore
      }
    }

    // Mark all holes that received extra strokes as ambiguous
    for (const h of Object.keys(extraAdded)) {
      if (extraAdded[Number(h)] > 0) {
        ambiguousHoles.push(Number(h))
      }
    }
  } else if (residual < 0) {
    // Negative residual (defensive): subtract from highest scores first
    const allHolesSorted = Array.from({ length: holes }, (_, i) => i + 1)
      .sort((a, b) => baseScores[String(b)] - baseScores[String(a)])

    for (const h of allHolesSorted) {
      if (residual >= 0) break
      const minScore = Math.max(1, parForHole(h) - 2) // don't go below eagle
      const canSubtract = baseScores[String(h)] - minScore
      if (canSubtract > 0) {
        const sub = Math.min(canSubtract, -residual)
        baseScores[String(h)] -= sub
        residual += sub
        ambiguousHoles.push(h)
      }
    }
  }

  const originalResidual = totalGross - baseTotal - residual // how much we actually distributed
  const conf = originalResidual === 0 && residual === 0 ? 0.95
    : ambiguousHoles.length === 0 ? 0.90
    : ambiguousHoles.length <= 3 ? 0.85
    : 0.70

  return { scores: baseScores, confidence: conf, ambiguousHoles }
}

// ---------------------------------------------------------------------------
// Types for Claude vision responses
// ---------------------------------------------------------------------------
interface VisionScorecard {
  format: 'scorecard'
  course_name: string
  tees?: string | null
  played_at: string | null
  holes_played: number
  scores: Record<string, number>
  total_gross: number
  vs_par: number
  par_per_hole?: Record<string, number> | null
  confidence: number
}

interface VisionActivityRound {
  course_name: string
  played_at: string | null
  total_gross: number
  vs_par: number
  holes_played: number
  color_sequence: string[]
  confidence: number
}

interface VisionActivityList {
  format: 'activity_list'
  rounds: VisionActivityRound[]
}

interface VisionError {
  error: string
}

// ---------------------------------------------------------------------------
// Post-processing: fix common Gemini mistakes
// ---------------------------------------------------------------------------
function fixActivityRound(r: VisionActivityRound): VisionActivityRound {
  // Fix 1: Correct holes_played based on score total
  // A 9-hole round rarely exceeds 60 strokes for an amateur
  // An 18-hole round is almost always > 60
  if (r.total_gross > 60 && r.holes_played === 9) {
    r.holes_played = 18
  } else if (r.total_gross <= 60 && r.holes_played === 18) {
    r.holes_played = 9
  }

  // Fix 2: Recalculate vs_par from standard par
  const standardPar = r.holes_played === 9 ? 36 : 72
  r.vs_par = r.total_gross - standardPar

  // Fix 3: If color_sequence length doesn't match holes_played, fix it
  if (r.color_sequence && r.color_sequence.length !== r.holes_played) {
    // If sequence is double what expected (Gemini counted wrong), take first half
    if (r.color_sequence.length === r.holes_played * 2) {
      r.color_sequence = r.color_sequence.slice(0, r.holes_played)
    }
    // If sequence is half what expected, it's probably correct and holes_played is wrong
    else if (r.color_sequence.length * 2 === r.holes_played) {
      r.holes_played = r.color_sequence.length
      r.vs_par = r.total_gross - (r.holes_played === 9 ? 36 : 72)
    }
    // Otherwise truncate or pad with 'gold' (most common color) to match
    else if (r.color_sequence.length > r.holes_played) {
      r.color_sequence = r.color_sequence.slice(0, r.holes_played)
    } else {
      // Pad with 'gold' — most common color for amateurs
      while (r.color_sequence.length < r.holes_played) {
        r.color_sequence.push('gold')
      }
    }
  }

  return r
}

type VisionResponse = VisionScorecard | VisionActivityList | VisionError

// ---------------------------------------------------------------------------
// Main handler
// ---------------------------------------------------------------------------

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    // Rate limit: 20 requests por hora por usuario (protege costos Gemini)
    const rl = checkRateLimit(`screenshot:${user.id}`, 20, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Demasiadas importaciones. Intenta de nuevo en una hora.' },
        { status: 429, headers: { 'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
      )
    }

    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return NextResponse.json({ error: 'No se recibió contenido válido (se espera multipart/form-data)' }, { status: 400 })
    }

    const files: File[] = []
    const entries = formData.getAll('images')
    for (const value of entries) {
      if (value instanceof File) {
        files.push(value)
      }
    }

    if (files.length === 0) {
      return NextResponse.json({ error: 'No se recibieron imágenes' }, { status: 400 })
    }
    if (files.length > 20) {
      return NextResponse.json({ error: 'Máximo 20 imágenes por importación' }, { status: 400 })
    }

    const MAX_IMAGE_SIZE = 5 * 1024 * 1024
    for (const file of files) {
      if (file.size > MAX_IMAGE_SIZE) {
        return NextResponse.json(
          { error: `La imagen ${file.name} supera 5MB. Reduce la resolución.` },
          { status: 413 }
        )
      }
    }

    // Create import job
    const { data: job, error: jobError } = await supabase
      .from('import_jobs')
      .insert({
        user_id: user.id,
        source: 'photo_scan',
        status: 'processing',
        total_detected: files.length,
      })
      .select()
      .single()

    if (jobError || !job) {
      return NextResponse.json({ error: 'Error creando job de importación' }, { status: 500 })
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY
    if (!geminiKey) {
      return NextResponse.json({ error: 'El reconocimiento de fotos no está disponible. Usa importación manual o Garmin.' }, { status: 503 })
    }

    const genAI = new GoogleGenerativeAI(geminiKey)
    const model = genAI.getGenerativeModel({ model: 'gemini-3.7-flash' })
    const rounds: ImportRoundData[] = []
    const errors: Array<{ index: number; error: string }> = []

    // -------------------------------------------------------------------
    // Helper: look up course pars from DB
    // -------------------------------------------------------------------
    const lookupCoursePars = async (courseName: string): Promise<{ courseId?: string; pars?: Record<number, number> }> => {
      try {
        const searchTerms = courseName.split(' ').slice(-2).join(' ')
        const { data: course } = await supabase
          .from('courses')
          .select('id, par_total')
          .ilike('nombre', `%${searchTerms}%`)
          .limit(1)
          .single()

        if (!course) return {}

        const { data: holes } = await supabase
          .from('course_holes')
          .select('numero, par')
          .eq('course_id', course.id)
          .order('numero')

        if (!holes || holes.length === 0) return { courseId: course.id }

        const pars: Record<number, number> = {}
        for (const h of holes) {
          pars[h.numero] = h.par
        }
        return { courseId: course.id, pars }
      } catch {
        return {}
      }
    }

    // -------------------------------------------------------------------
    // Cache: avoid repeated course lookups + hole fetches across images
    // -------------------------------------------------------------------
    const courseMatchCache = new Map<string, { id: string } | null>()
    const courseHolesCache = new Map<string, Array<{ numero: number; par: number }>>()

    // Género del jugador: la vista previa usa la misma ficha (VARONES o DAMAS) que después vincula el confirm
    // (import-tarjeta pasa el mismo género a resolve_and_link_course). LB-21.
    const generoJugador = await leerGeneroDelPerfil(supabase, user.id)
    const cachedMatchCourse = async (courseName: string) => {
      if (courseMatchCache.has(courseName)) return courseMatchCache.get(courseName)!
      const match = await matchCourseInDB(courseName, supabase, { genero: generoJugador })
      courseMatchCache.set(courseName, match)
      if (match && !courseHolesCache.has(match.id)) {
        const { data: holes } = await supabase
          .from('course_holes')
          .select('numero, par')
          .eq('course_id', match.id)
          .order('numero')
        courseHolesCache.set(match.id, holes ?? [])
      }
      return match
    }

    const getCachedHoles = (courseId: string) => {
      return courseHolesCache.get(courseId) ?? []
    }

    // -------------------------------------------------------------------
    // Helper: build ImportRoundData from a scorecard response
    // -------------------------------------------------------------------
    const buildScorecardRound = async (parsed: VisionScorecard): Promise<ImportRoundData> => {
      // El tee aparece en la tarjeta Garmin; el OCR ya lo lee (parsed.tees).
      // Lo extraemos como color para que confirm/importRound resuelva el CR/slope
      // del catálogo (antes se descartaba → fotos sin diferencial).
      const teeColor = extractTeeColor(parsed.tees)
      const round: ImportRoundData = {
        tempId: crypto.randomUUID(),
        played_at: parsed.played_at || new Date().toISOString().split('T')[0],
        course_name: parsed.course_name || 'Cancha desconocida',
        total_gross: parsed.total_gross || 0,
        holes_played: parsed.holes_played === 9 ? 9 : 18,
        scores: parsed.scores || {},
        tee_color: teeColor,
        metadata: parsed.tees ? { tee_box: parsed.tees } : {},
        import_confidence: parsed.confidence ?? 0.5,
        validation: { valid: false, holesPlayed: 0, issues: [] },
      }

      // Save par_per_hole from Gemini if available
      if (parsed.par_per_hole) {
        round.par_per_hole = parsed.par_per_hole
      }

      // If Gemini didn't return pars, look up from DB (cached)
      if (!round.par_per_hole && round.course_name !== 'Cancha desconocida') {
        const match = await cachedMatchCourse(round.course_name)
        if (match) {
          const holes = getCachedHoles(match.id)
          if (holes.length > 0) {
            const pars: Record<string, number> = {}
            for (const h of holes) {
              pars[String(h.numero)] = h.par
            }
            round.par_per_hole = pars
          }
        }
      }

      if (!round.total_gross) {
        const scoreValues = Object.values(round.scores).filter((v): v is number => typeof v === 'number')
        round.total_gross = scoreValues.reduce((a, b) => a + b, 0)
      }

      round.validation = validarRonda(round)
      return round
    }

    // -------------------------------------------------------------------
    // Helper: build ImportRoundData from an activity-list round
    // -------------------------------------------------------------------
    const buildActivityRound = async (actRound: VisionActivityRound): Promise<ImportRoundData> => {
      // Use cached course matching
      let dbPars: Record<number, number> | undefined
      let dbParPerHole: Record<string, number> | undefined

      if (actRound.course_name) {
        const match = await cachedMatchCourse(actRound.course_name)
        if (match) {
          const holes = getCachedHoles(match.id)

          if (holes.length > 0) {
            // If course has multiple recorridos (e.g. 27 holes), try to match combo
            // by checking if the course name hints at a specific 9-hole loop
            let filteredHoles = holes
            if (holes.length > actRound.holes_played) {
              // Try to take first N holes matching holes_played
              filteredHoles = holes.slice(0, actRound.holes_played)
            }

            dbPars = {}
            dbParPerHole = {}
            for (const h of filteredHoles) {
              dbPars[h.numero] = h.par
              dbParPerHole[String(h.numero)] = h.par
            }
          }
        }
      }

      const { scores, confidence, ambiguousHoles } = reconstructScores(
        actRound.color_sequence,
        actRound.total_gross,
        actRound.vs_par,
        actRound.holes_played,
        dbPars
      )

      const finalConfidence = Math.min(actRound.confidence ?? 0.5, confidence)

      const round: ImportRoundData = {
        tempId: crypto.randomUUID(),
        played_at: actRound.played_at || new Date().toISOString().split('T')[0],
        course_name: actRound.course_name || 'Cancha desconocida',
        total_gross: actRound.total_gross || 0,
        holes_played: actRound.holes_played === 9 ? 9 : 18,
        scores,
        par_per_hole: dbParPerHole,
        metadata: {
          reconstruction_method: 'color_bar',
          ambiguous_holes: ambiguousHoles.length > 0 ? ambiguousHoles : undefined,
        },
        import_confidence: finalConfidence,
        validation: { valid: false, holesPlayed: 0, issues: [] },
      }

      if (!round.total_gross) {
        const scoreValues = Object.values(round.scores).filter((v): v is number => typeof v === 'number')
        round.total_gross = scoreValues.reduce((a, b) => a + b, 0)
      }

      round.validation = validarRonda(round)
      return round
    }

    // -------------------------------------------------------------------
    // Helper: process a single image → one or more rounds
    // -------------------------------------------------------------------
    type ProcessResult =
      | { type: 'rounds'; rounds: ImportRoundData[] }
      | { type: 'error'; index: number; error: string }

    const processImage = async (file: File, index: number): Promise<ProcessResult> => {
      try {
        const arrayBuffer = await file.arrayBuffer()
        const base64 = Buffer.from(arrayBuffer).toString('base64')

        // HEIC/HEIF (iPhone) llega tal cual si el navegador no pudo convertirla a JPEG
        // (Chrome/Android no la decodifica): declararla como JPEG hacía fallar la lectura.
        const MIMES_SOPORTADOS = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif']
        const extension = file.name.toLowerCase().split('.').pop()
        const mimeType = MIMES_SOPORTADOS.includes(file.type)
          ? file.type
          : extension === 'heic' || extension === 'heif' ? `image/${extension}` : 'image/jpeg'

        const result = await model.generateContent([
          { inlineData: { mimeType, data: base64 } },
          { text: VISION_PROMPT },
        ])

        const responseText = result.response.text()
        if (!responseText) {
          return { type: 'error', index, error: ERROR_IMPORT_LECTURA_FALLIDA }
        }

        // Clean response: Gemini sometimes wraps in markdown code blocks
        const cleanJson = responseText.replace(/^```json?\s*/i, '').replace(/\s*```$/i, '').trim()
        const parsed: VisionResponse = JSON.parse(cleanJson)

        if ('error' in parsed) {
          // El prompt solo define 'not_a_scorecard'; cualquier otro texto de la IA no es para el jugador.
          return { type: 'error', index, error: parsed.error === 'not_a_scorecard' ? parsed.error : ERROR_IMPORT_LECTURA_FALLIDA }
        }

        if (parsed.format === 'scorecard') {
          const round = await buildScorecardRound(parsed)
          return { type: 'rounds', rounds: [round] }
        }

        if (parsed.format === 'activity_list') {
          // Post-process: fix Gemini mistakes in holes/colors
          const fixedRounds = parsed.rounds
            .filter(r => r && r.total_gross > 0)
            .map(r => fixActivityRound(r))
          const actRounds = await Promise.all(
            fixedRounds.map(r => buildActivityRound(r))
          )
          return { type: 'rounds', rounds: actRounds }
        }

        // Fallback: try treating as legacy scorecard (no format field)
        const legacy = parsed as unknown as VisionScorecard
        if (legacy.scores && legacy.total_gross) {
          const round = await buildScorecardRound({ ...legacy, format: 'scorecard' })
          return { type: 'rounds', rounds: [round] }
        }

        return { type: 'error', index, error: ERROR_IMPORT_LECTURA_FALLIDA }
      } catch (err) {
        // Falla del servicio de IA (503 saturado, 429 cuota, red con Google): código
        // estable para el cliente; el detalle técnico va a error tracking, no al jugador.
        if (err instanceof Error && err.message.includes('GoogleGenerativeAI')) {
          void captureError(err, { context: 'import.screenshot.gemini', userId: user.id })
          return { type: 'error', index, error: ERROR_IMPORT_IA_NO_DISPONIBLE }
        }
        void captureError(err, { context: 'import.screenshot.lectura', userId: user.id })
        return { type: 'error', index, error: ERROR_IMPORT_LECTURA_FALLIDA }
      }
    }

    // Process images in parallel chunks of 5
    const CHUNK_SIZE = 5
    for (let i = 0; i < files.length; i += CHUNK_SIZE) {
      const chunk = files.slice(i, i + CHUNK_SIZE)
      const results = await Promise.all(
        chunk.map((file, chunkIdx) => processImage(file, i + chunkIdx))
      )
      for (const result of results) {
        if (result.type === 'rounds') {
          rounds.push(...result.rounds)
        } else {
          errors.push({ index: result.index, error: result.error })
        }
      }
    }

    // -------------------------------------------------------------------
    // Duplicate detection: check against existing historical_rounds
    // -------------------------------------------------------------------
    let totalDuplicates = 0
    if (rounds.length > 0) {
      const { data: existingRounds } = await supabase
        .from('historical_rounds')
        .select('course_name, played_at, total_gross')
        .eq('user_id', user.id)

      if (existingRounds && existingRounds.length > 0) {
        const existingSet = new Set(
          existingRounds.map(r => `${r.course_name}|${r.played_at}|${r.total_gross}`)
        )

        for (const round of rounds) {
          const key = `${round.course_name}|${round.played_at}|${round.total_gross}`
          if (existingSet.has(key)) {
            round.metadata = {
              ...round.metadata,
              is_duplicate: true,
            }
            totalDuplicates++
          }
        }
      }
    }

    const totalValid = rounds.filter(r => r.validation.valid).length

    // Update job
    await supabase
      .from('import_jobs')
      .update({
        status: 'review_required',
        total_detected: rounds.length,
        total_valid: totalValid,
        total_excluded: files.length - (files.length - errors.length),
        mapped_data: rounds,
        errors: errors.length > 0 ? errors : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', job.id)

    return NextResponse.json({
      job_id: job.id,
      total_detected: rounds.length,
      total_valid: totalValid,
      total_duplicates: totalDuplicates,
      total_errors: errors.length,
      rounds,
      errors: errors.length > 0 ? errors : undefined,
    })
  } catch (err) {
    void captureError(err, { context: 'import.screenshot' })
    return NextResponse.json(
      { error: 'Error interno en importación de screenshot' },
      { status: 500 }
    )
  }
}

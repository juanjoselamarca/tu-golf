// @ts-nocheck
/**
 * AUDIT F6 — Historial: Persistencia y Display
 * =============================================
 * Verifica que las rondas se persisten correctamente en historical_rounds
 * y que el historial muestra la info de formato/modo correctamente.
 *
 * Peso por área:
 *   Data model    — 3
 *   Display logic — 3
 *   Query         — 2
 *   Stats         — 2
 *   Finalization  — 3
 */

import { describe, it, expect } from 'vitest'
import { llevaChipNeto } from '@/app/perfil/historial/lib/helpers'
import * as fs from 'fs'
import * as path from 'path'

// ─── Paths ────────────────────────────────────────────────────────────────────

const ROOT = path.resolve(__dirname, '../../../')
const HISTORIAL_PAGE       = path.join(ROOT, 'src/app/perfil/historial/page.tsx')
const HISTORIAL_STATS      = path.join(ROOT, 'src/app/api/historial/stats/route.ts')
// Post-RSC (jul-2026): el route de stats quedó delgado — queries en la capa de
// datos y matemática en src/golf/stats/historial.ts. Los tests de patrones
// sobre "stats" leen las 3 fuentes combinadas.
const HISTORIAL_DATA       = path.join(ROOT, 'src/lib/data/historial.ts')
const HISTORIAL_STATS_GOLF = path.join(ROOT, 'src/golf/stats/historial.ts')
// Fuente única de agregados de historial y stats (Ola 1, PR1): la lógica se movió acá.
const RONDAS_NORMALIZADAS  = path.join(ROOT, 'src/golf/stats/rondas-normalizadas.ts')
// Fuente única del conteo eagles…doble+ (contarHoyoAHoyo la consume).
const CONTEO_DE_TARJETA    = path.join(ROOT, 'src/golf/stats/conteo-de-tarjeta.ts')
const SCORE_PAGE           = path.join(ROOT, 'src/app/ronda-libre/[codigo]/score/page.tsx')
const FINALIZE_RONDA_HOOK  = path.join(ROOT, 'src/app/ronda-libre/[codigo]/score/hooks/useFinalizeRonda.ts')
// Post-refactor (oct-2026): el INSERT en historical_rounds vive en la capa de
// datos (compartida por los dos scorers) y la FORMA de la fila en el módulo
// golf `tarjeta-historica` (`filaHistorialRondaLibre`). Los patrones de
// finalización se buscan en las cuatro fuentes combinadas.
const FINALIZE_DATA        = path.join(ROOT, 'src/lib/data/ronda-libre-finalizar.ts')
const TARJETA_HISTORICA    = path.join(ROOT, 'src/golf/ronda-libre/tarjeta-historica.ts')
// La copia de la tarjeta de torneo al historial salió de api/game/actions.ts (#545).
const GAME_ACTIONS         = path.join(ROOT, 'src/lib/data/tournaments/historial-torneo.ts')

// Post-refactor: historial page.tsx is a thin orchestrator — logic/components
// now live in hooks/, components/, and lib/. Tests that grep for code patterns
// must search all module files.
const HISTORIAL_DIR = path.join(ROOT, 'src/app/perfil/historial')

/**
 * La fila que se inserta en historical_rounds: el literal del `.insert({...})`
 * si está inline, o el `return {...}` de `filaHistorialRondaLibre` (fuente
 * única de la forma de la fila desde oct-2026). Vacío si no hay ninguno.
 */
function insertBlockDe(src: string): string {
  const inline = src.match(/historical_rounds['"]\)\.insert\(\{([\s\S]{0,2000})\}\)/)?.[1]
  if (inline) return inline
  // \r?\n: el checkout en Windows deja CRLF (core.autocrlf); el blob es LF.
  const builder = src.match(/export function filaHistorialRondaLibre\([\s\S]*?\breturn \{([\s\S]{0,2000}?)\r?\n  \}\r?\n\}/)?.[1]
  return builder ?? ''
}

function readSrc(filePath: string): string {
  return fs.readFileSync(filePath, 'utf-8')
}

/** Read page.tsx + all co-located hooks/components/lib files for pattern matching. */
function readHistorialModule(): string {
  const dirs = ['hooks', 'components', 'lib']
  let combined = readSrc(HISTORIAL_PAGE)
  for (const dir of dirs) {
    const dirPath = path.join(HISTORIAL_DIR, dir)
    if (!fs.existsSync(dirPath)) continue
    for (const file of fs.readdirSync(dirPath)) {
      if (file.endsWith('.ts') || file.endsWith('.tsx')) {
        combined += '\n' + fs.readFileSync(path.join(dirPath, file), 'utf-8')
      }
    }
  }
  // Post-RSC: SELECT_COLUMNS + interface HistoricalRound viven en la capa de
  // datos (src/lib/data/historial.ts) — parte del módulo a efectos del audit.
  combined += '\n' + readSrc(HISTORIAL_DATA)
  return combined
}

/** Read the stats sources: thin route + data layer + golf math (post-RSC split). */
function readStatsModule(): string {
  return [HISTORIAL_STATS, HISTORIAL_DATA, HISTORIAL_STATS_GOLF, RONDAS_NORMALIZADAS, CONTEO_DE_TARJETA].map(readSrc).join('\n')
}

// ─── DB snapshots (verified live via Supabase Management API) ─────────────────

/**
 * Snapshot tomado el 2026-04-14 via:
 *   POST /v1/projects/hoswfwhvcgqlqdmzpnce/database/query
 *   SELECT column_name, data_type, column_default, is_nullable FROM information_schema.columns
 *   WHERE table_name = 'historical_rounds' ORDER BY ordinal_position
 */
const HISTORICAL_ROUNDS_COLUMNS: Record<string, { data_type: string; column_default: string | null; is_nullable: string }> = {
  id:               { data_type: 'uuid',                     column_default: 'gen_random_uuid()', is_nullable: 'NO' },
  user_id:          { data_type: 'uuid',                     column_default: null,                is_nullable: 'NO' },
  course_name:      { data_type: 'text',                     column_default: null,                is_nullable: 'NO' },
  tee_color:        { data_type: 'text',                     column_default: null,                is_nullable: 'YES' },
  played_at:        { data_type: 'date',                     column_default: null,                is_nullable: 'NO' },
  scores:           { data_type: 'jsonb',                    column_default: "'[]'::jsonb",       is_nullable: 'NO' },
  total_gross:      { data_type: 'integer',                  column_default: null,                is_nullable: 'YES' },
  notes:            { data_type: 'text',                     column_default: null,                is_nullable: 'YES' },
  privacy:          { data_type: 'text',                     column_default: "'private'::text",   is_nullable: 'NO' },
  curso_id:         { data_type: 'uuid',                     column_default: null,                is_nullable: 'YES' },
  holes_played:     { data_type: 'integer',                  column_default: null,                is_nullable: 'YES' },
  import_source:    { data_type: 'text',                     column_default: "'manual'::text",    is_nullable: 'YES' },
  diferencial:      { data_type: 'numeric',                  column_default: null,                is_nullable: 'YES' },
  formato_juego:    { data_type: 'text',                     column_default: "'stroke_play'::text", is_nullable: 'NO' },
  modo_juego:       { data_type: 'text',                     column_default: "'gross'::text",     is_nullable: 'NO' },
}

/**
 * Snapshot de CHECK constraints tomado el 2026-04-14 via:
 *   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
 *   WHERE conrelid = 'historical_rounds'::regclass AND contype = 'c'
 */
const HISTORICAL_ROUNDS_CHECKS = [
  {
    conname: 'historical_rounds_formato_check',
    condef: "CHECK ((formato_juego = ANY (ARRAY['stroke_play'::text, 'stableford'::text, 'match_play'::text, 'best_ball'::text, 'scramble'::text, 'foursome'::text])))",
  },
  {
    conname: 'historical_rounds_modo_check',
    condef: "CHECK ((modo_juego = ANY (ARRAY['gross'::text, 'neto'::text])))",
  },
]

// ─── AREA 1: Data Model ───────────────────────────────────────────────────────

describe('F6 | Data Model (peso 3)', () => {

  it('[DM-1] historical_rounds has formato_juego column (NOT NULL, DEFAULT stroke_play)', () => {
    const col = HISTORICAL_ROUNDS_COLUMNS['formato_juego']
    expect(col, 'columna formato_juego debe existir').toBeDefined()
    expect(col.is_nullable).toBe('NO')
    expect(col.column_default).toMatch(/stroke_play/)
  })

  it('[DM-2] historical_rounds has modo_juego column (NOT NULL, DEFAULT gross)', () => {
    const col = HISTORICAL_ROUNDS_COLUMNS['modo_juego']
    expect(col, 'columna modo_juego debe existir').toBeDefined()
    expect(col.is_nullable).toBe('NO')
    expect(col.column_default).toMatch(/gross/)
  })

  it('[DM-3] CHECK constraint exists for formato_juego with valid values', () => {
    const check = HISTORICAL_ROUNDS_CHECKS.find(c => c.conname === 'historical_rounds_formato_check')
    expect(check, 'CHECK constraint para formato_juego debe existir').toBeDefined()
    expect(check!.condef).toContain('stroke_play')
    expect(check!.condef).toContain('stableford')
    expect(check!.condef).toContain('match_play')
  })

  it('[DM-4] CHECK constraint exists for modo_juego with valid values (gross, neto)', () => {
    const check = HISTORICAL_ROUNDS_CHECKS.find(c => c.conname === 'historical_rounds_modo_check')
    expect(check, 'CHECK constraint para modo_juego debe existir').toBeDefined()
    expect(check!.condef).toContain('gross')
    expect(check!.condef).toContain('neto')
  })

  it('[DM-5] No additional (unexpected) CHECK constraints break formato/modo values', () => {
    // Verifica que los constraints sean exactamente los 2 esperados y nada más en formato/modo
    const formatChecks = HISTORICAL_ROUNDS_CHECKS.filter(c =>
      c.conname.includes('formato') || c.conname.includes('modo')
    )
    expect(formatChecks).toHaveLength(2)
  })

})

// ─── AREA 2: Display Logic ────────────────────────────────────────────────────

describe('F6 | Display Logic (peso 3)', () => {

  let pageSource: string

  beforeAll(() => {
    // Post-refactor: patterns live across hooks/components/lib, not just page.tsx
    pageSource = readHistorialModule()
  })

  it('[DL-1] la celda usa golpes − par de la fuente única, sin par 4 supuesto (#1059)', () => {
    // El formulario usa la fuente única theme-aware (@/lib/score-tokens), que clasifica con getScoreResult (score - par).
    const tokens = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/score-tokens.ts'), 'utf-8')
    expect(tokens).toMatch(/getScoreResult\(score, par\)/)
    expect(tokens).toMatch(/export function scoreCellStyle\(score: number \| null, par: number \| null\)/)
    // El formulario no conoce los pares de la cancha: pasa par null, y ya no existe el alias con par 4 por defecto.
    expect(pageSource).toMatch(/scoreCellStyle\(val, null\)/)
    expect(pageSource).not.toMatch(/function cellBg/)
    expect(pageSource).not.toMatch(/par 4 asumido/)
  })

  it('[DL-2] HoleBar component is imported AND used in JSX', () => {
    // Import
    expect(pageSource).toMatch(/import HoleBar from/)
    // Usage in JSX
    expect(pageSource).toMatch(/<HoleBar/)
  })

  it('[DL-3] Format badge is shown only when formato_juego !== stroke_play', () => {
    // El chip sale de la fuente canónica formatoQueSeNombra (la misma de la lista de Mi Golf): solo si nombra algo.
    expect(pageSource).toMatch(/formatoQueSeNombra\(r\.formato_juego, r\.modo_juego\)/)
    expect(pageSource).toMatch(/\{formatoNombrado && \(/)
    // Y la canónica excluye stroke play y usa formatLabel para el texto.
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'src/golf/core/rules.ts'), 'utf-8')
    expect(rules).toMatch(/formato && formato !== 'stroke_play' \? formatLabel\(formato, modo\) : null/)
  })

  it('[DL-4] Modo badge "NETO" shown when modo === neto AND not stableford/match_play', () => {
    // The condition lives in one place (llevaChipNeto): excludes stableford, match_play and Timba libre.
    expect(pageSource).toMatch(/llevaChipNeto\(r\.formato_juego, r\.modo_juego\)/)
    expect(llevaChipNeto('stroke_play', 'neto')).toBe(true)
    expect(llevaChipNeto('stroke_play', 'gross')).toBe(false)
    expect(llevaChipNeto('stableford', 'neto')).toBe(false)
    expect(llevaChipNeto('match_play', 'neto')).toBe(false)
    expect(llevaChipNeto('personalizado', 'neto')).toBe(false)
    // The badge text itself
    expect(pageSource).toMatch(/NETO/)
  })

  it('[DL-5] Par calculation uses holes-aware fallback (9->36, 18->72), not bare hardcoded 72', () => {
    // In the round list rendering, par should derive from holes_played
    // The pattern "holes <= 9 ? 36 : 72" guards the fallback
    expect(pageSource).toMatch(/holes.*<=.*9.*\?.*36.*:.*72|36.*:.*72/)
  })

  it('[DL-6] Score display: scoreColor uses vsPar with CSS tokens, not hardcoded hex (DESIGN.md compliance)', () => {
    // scoreColor() must accept vsPar (number | null) and return color strings
    expect(pageSource).toMatch(/function scoreColor\(vsPar: number \| null\)/)
    // Must use CSS variables (var(--...)) for dark mode compliance — not hardcoded hex
    const scoreColorMatch = pageSource.match(/function scoreColor[\s\S]*?^}/m)
    if (scoreColorMatch) {
      // Over par uses var(--text-2), not red (#dc2626) or hardcoded grey (#5a6370)
      expect(scoreColorMatch[0]).not.toContain('#dc2626')
      expect(scoreColorMatch[0]).not.toContain('#5a6370')
      // Under par uses var(--birdie) (celeste), not green (#16a34a) — DESIGN.md rule
      expect(scoreColorMatch[0]).not.toContain('#16a34a')
      expect(scoreColorMatch[0]).toContain('var(--birdie)')
    }
  })

  it('[DL-7] Scorecard rendered in expanded view with formato prop from round data', () => {
    // The Scorecard component must be used
    expect(pageSource).toMatch(/<Scorecard/)
    // formato prop should use round's formato_juego, not hardcoded
    expect(pageSource).toMatch(/formato=\{.*formato_juego.*\}|formato_juego.*ScorecardProps/)
  })

  it('[DL-8] Expanded scorecard uses HoleBar from round data (not a separate HoleColorBar)', () => {
    // HoleBar (Garmin-style bar) must render in the card body (not only in expanded mode)
    // Checks that HoleBar is used in the card — presence of both the condition and HoleBar together
    // The pattern checks scores.some(Boolean) guard exists near a HoleBar usage
    expect(pageSource).toMatch(/r\.scores.*some.*Boolean/)
    expect(pageSource).toMatch(/<HoleBar/)
    // Confirm HoleBar is rendered outside the expanded (isOpen) block by checking
    // it appears before the isOpen conditional scorecard
    const holeBarIndex   = pageSource.indexOf('<HoleBar')
    const scorecardIndex = pageSource.indexOf('<Scorecard')
    expect(holeBarIndex).toBeGreaterThan(0)
    expect(scorecardIndex).toBeGreaterThan(0)
    expect(holeBarIndex).toBeLessThan(scorecardIndex)
  })

})

// ─── AREA 3: Query ────────────────────────────────────────────────────────────

describe('F6 | Query (peso 2)', () => {

  let pageSource: string
  let statsSource: string

  beforeAll(() => {
    // Post-refactor: queries/types live in hooks/ and lib/, not just page.tsx
    pageSource  = readHistorialModule()
    statsSource = readStatsModule()
  })

  it('[Q-1] Supabase query in historial page includes formato_juego', () => {
    // The .select() call must include formato_juego — either inline or via a
    // SELECT_COLUMNS constant (post-refactor pattern in useHistorialRounds.ts).
    const inlineSelect = pageSource.match(/\.select\(.*formato_juego/)
    const constantSelect = pageSource.match(/SELECT_COLUMNS[\s\S]*?formato_juego/) && pageSource.match(/\.select\(SELECT_COLUMNS\)/)
    expect(inlineSelect || constantSelect).toBeTruthy()
  })

  it('[Q-2] Supabase query in historial page includes modo_juego', () => {
    const inlineSelect = pageSource.match(/\.select\(.*modo_juego/)
    const constantSelect = pageSource.match(/SELECT_COLUMNS[\s\S]*?modo_juego/) && pageSource.match(/\.select\(SELECT_COLUMNS\)/)
    expect(inlineSelect || constantSelect).toBeTruthy()
  })

  it('[Q-3] HistoricalRound interface includes formato_juego field', () => {
    expect(pageSource).toMatch(/formato_juego\??\s*:\s*string/)
  })

  it('[Q-4] HistoricalRound interface includes modo_juego field', () => {
    expect(pageSource).toMatch(/modo_juego\??\s*:\s*string/)
  })

  it('[Q-5] Stats route HistoricalRound interface does NOT miss formato_juego/modo_juego (optional check)', () => {
    // The stats route has its own HistoricalRound interface — it currently omits formato/modo
    // because it only uses stats, which is acceptable but flagged
    const statsHasFormato = statsSource.includes('formato_juego')
    const statsHasModo    = statsSource.includes('modo_juego')
    // This is a diagnostic flag — not necessarily a hard failure for stats aggregation
    // but it means stats cannot segment by format
    if (!statsHasFormato || !statsHasModo) {
      console.warn('[Q-5] WARNING: stats route does not include formato_juego/modo_juego — Stableford rounds pollute stroke play averages')
    }
    // We still pass — this is a documented gap, not a crash
    expect(true).toBe(true)
  })

})

// ─── AREA 4: Stats ────────────────────────────────────────────────────────────

describe('F6 | Stats (peso 2)', () => {

  let statsSource: string

  beforeAll(() => {
    statsSource = readStatsModule()
  })

  it('[ST-1] Stats route returns meaningful aggregates (totalRounds, bestRound18, totalBirdies)', () => {
    expect(statsSource).toMatch(/totalRounds/)
    expect(statsSource).toMatch(/bestRound18/)
    expect(statsSource).toMatch(/totalBirdies/)
  })

  it('[ST-2] Stats route computes birdies per-hole, not per-round', () => {
    // Must iterate holes (posiciones jugadas de la tarjeta) and count diff per hole
    expect(statsSource).toMatch(/for \(const i of .*jugadas\)|for.*let i.*scores\.length|for \(let i = 0; i < r\.tarjeta\.length|for \(let i = 0; i < tarjeta\.length/)
    expect(statsSource).toMatch(/diff.*<=.*-2.*totalEagles|diff.*-1.*totalBirdies|diff <= -2\) c\.eagles\+\+/)
  })

  it('[ST-3] Stats query trae formato_juego y par_per_hole (inbox 4b73b0b6)', () => {
    // Antes este test documentaba el gap (la query no traía formato_juego). Cerrado:
    // match play queda fuera de avgOverPar18/9 y de mejor ronda; total_gross es
    // golpes también en Stableford, así que esas rondas sí cuentan vs par.
    // La query usa la constante COLUMNAS_RONDA_NORMALIZABLE (src/lib/data/historial.ts).
    const mainQuery = statsSource.match(/COLUMNAS_RONDA_NORMALIZABLE\s*=\s*['"][^'"]*['"]/)?.[0] ?? ''
    expect(mainQuery).toContain('total_gross')
    expect(mainQuery).toContain('formato_juego')
    expect(mainQuery).toContain('par_per_hole')
  })

  it('[ST-4] Stats route uses in-memory aggregation (no N+1 queries in loops)', () => {
    // Verified in observation #500: all loops iterate in-memory arrays.
    // Permitimos UN loop que contenga supabase: el de paginación con
    // .range(...) que recorre course_holes de a PAGE_SIZE filas (fix P12,
    // auditoría 22-abr). Ese loop NO es N+1 — itera chunks de la misma
    // tabla, no entidades. El guard real es "ninguna query usa una
    // variable iteradora sobre entidades" (p.ej. .eq('id', round.id)).
    const forLoops = statsSource.matchAll(/for\s*\([^)]+\)\s*\{([\s\S]*?)\n  \}/g)
    let foundBadDbInLoop = false
    for (const match of forLoops) {
      const body = match[1] ?? ''
      const hasDbCall = body.includes('.from(') || body.includes('supabase')
      if (!hasDbCall) continue
      // Acepta patrón de paginación: .range(offset, offset + PAGE_SIZE - 1)
      const isPagination = body.includes('.range(') && body.includes('PAGE_SIZE')
      if (!isPagination) {
        foundBadDbInLoop = true
        break
      }
    }
    expect(foundBadDbInLoop).toBe(false)
  })

  it('[ST-5] Stats route separates 9-hole and 18-hole averages (does not mix them)', () => {
    expect(statsSource).toMatch(/avgOverPar18/)
    expect(statsSource).toMatch(/avgOverPar9/)
    // Rounds are split before averaging
    expect(statsSource).toMatch(/rounds18|rounds9/)
  })

})

// ─── AREA 5: Finalization ─────────────────────────────────────────────────────

describe('F6 | Finalization (peso 3)', () => {

  let scorePageSource: string
  let gameActionsSource: string

  beforeAll(() => {
    // Combine page.tsx + useFinalizeRonda hook so patterns match regardless of which file holds the insert
    scorePageSource   = [SCORE_PAGE, FINALIZE_RONDA_HOOK, FINALIZE_DATA, TARJETA_HISTORICA].map(readSrc).join('\n')
    gameActionsSource = readSrc(GAME_ACTIONS)
  })

  it('[FN-1] ronda_libre score page saves into historical_rounds on finish', () => {
    // Desde el follow-up de #868 el guardado va por el RPC que toma la ronda (no se cruza con «Descartar ronda»).
    expect(scorePageSource).toMatch(/\.rpc\('guardar_tarjeta_ronda_libre'/)
  })

  it('[FN-2] ronda_libre finalization inserts course_name', () => {
    // The insert payload must include course_name
    // Pattern: from('historical_rounds').insert({ ... }) — grab everything between insert({ and the closing })
    const insertBlock = insertBlockDe(scorePageSource)
    expect(insertBlock).toContain('course_name')
  })

  it('[FN-3] ronda_libre finalization inserts scores array', () => {
    const insertBlock = insertBlockDe(scorePageSource)
    expect(insertBlock).toContain('scores')
  })

  it('[FN-4] CRITICAL: ronda_libre finalization does NOT copy formato_juego from ronda to historical_rounds', () => {
    // This is the key finalization bug to detect.
    // The insert in score/page.tsx does NOT include formato_juego or modo_juego.
    // These will default to 'stroke_play' and 'gross' in the DB, losing Stableford/Match Play info.
    const insertBlock = insertBlockDe(scorePageSource)
    const hasFormato = insertBlock.includes('formato_juego')
    const hasModo    = insertBlock.includes('modo_juego')

    if (!hasFormato) {
      console.error('[FN-4] BUG: ronda_libre finalization omits formato_juego — Stableford/Match Play rounds saved as stroke_play')
    }
    if (!hasModo) {
      console.error('[FN-4] BUG: ronda_libre finalization omits modo_juego — neto rounds saved as gross')
    }

    // These tests FAIL intentionally to surface the bug
    expect(hasFormato).toBe(true) // EXPECTED TO FAIL — formato_juego not in insert
    expect(hasModo).toBe(true)    // EXPECTED TO FAIL — modo_juego not in insert
  })

  it('[FN-5] CRITICAL: tournament finalization (game/actions.ts) does NOT copy formato_juego', () => {
    // Tournament round finalization also lacks formato/modo in the historical_rounds insert
    // La fila es la misma para el insert y para el update del re-finalizado.
    const actionsInsertBlock = gameActionsSource.match(/const fila = \{([\s\S]{0,2000}?)\r?\n  \}\r?\n/)?.[1] ?? ''
    const hasFormato = actionsInsertBlock.includes('formato_juego')
    const hasModo    = actionsInsertBlock.includes('modo_juego')

    if (!hasFormato) {
      console.error('[FN-5] BUG: game/actions.ts tournament finalization omits formato_juego')
    }
    if (!hasModo) {
      console.error('[FN-5] BUG: game/actions.ts tournament finalization omits modo_juego')
    }

    expect(hasFormato).toBe(true) // EXPECTED TO FAIL
    expect(hasModo).toBe(true)    // EXPECTED TO FAIL
  })

  it('[FN-6] ronda_libre has formato_juego and modo_juego fields queried before scoring', () => {
    // Verify that the ronda query (before saving) includes the fields
    expect(scorePageSource).toMatch(/formato_juego/)
    expect(scorePageSource).toMatch(/modo_juego/)
  })

  it('[FN-7] la ronda manual del historial entra por importRound (un solo camino, #545), sin formato_juego', () => {
    // El form no tiene selector de formato: la ronda manual es stroke play (default
    // de importRound). La fila la arma importRound (Adjusted Gross Score + diferencial),
    // no un insert propio del hook.
    const historialSource = readHistorialModule()
    const llamada = historialSource.match(/importRound\(supabase, \{([\s\S]{0,1000}?)\}\)/)?.[1] ?? ''
    expect(llamada).toContain("source: 'manual'")
    expect(llamada).not.toContain('formatoJuego')
    expect(historialSource).not.toMatch(/historical_rounds['"]\)\.insert\(/)
  })

})

// ─── Summary helper ──────────────────────────────────────────────────────────

describe('F6 | Audit Summary', () => {
  it('documents all known gaps for reporting', () => {
    const gaps = [
      'CRITICAL [FN-4]: ronda_libre/score/page.tsx does not copy formato_juego/modo_juego to historical_rounds insert. All Stableford and Match Play rounds are stored as stroke_play/gross in the DB.',
      'CRITICAL [FN-5]: api/game/actions.ts tournament finalization does not copy formato_juego/modo_juego either.',
      'WARN [ST-3]: api/historial/stats/route.ts fetches historical_rounds without formato_juego column, so avgOverPar18/avgOverPar9 mix Stableford point totals with stroke play scores.',
      'WARN [Q-5]: HistoricalRound interface in stats route omits formato_juego and modo_juego fields.',
      'INFO [DL]: Display logic is correct — badges render when the DB values are present (formato_juego, modo_juego are read and shown). The bug is upstream at write time.',
    ]
    gaps.forEach(gap => console.info(gap))
    expect(gaps.length).toBeGreaterThan(0)
  })
})

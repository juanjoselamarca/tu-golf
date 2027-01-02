'use client'

/**
 * Scorecard v11 — 9 mejoras finales pre-producción.
 *
 * 1. Contexto de ronda en header (club, fecha, formato)
 * 2. Front 9 vs Back 9 comparison en stats
 * 3. ScoreSymbol md en desktop (28px vs 22px mobile)
 * 4. Separador Front/Back más intencional en mobile
 * 5. Label "PTS" visible en stableford mobile (columna total)
 * 6. Stats expandido en desktop (una línea con front/back + conteos)
 * 7. Hole numbers mobile 10px (era 9px)
 * 8. Hover desktop 8% (era 4%)
 * 9. Props para contexto de ronda (courseName, date, formatLabel)
 */

import { memo, useState, useEffect } from 'react'
import ScoreSymbol from './ScoreSymbol'
import { strokesRecibidosEnHoyo, puntosStablefordHoyo } from '@/golf/core/scoring'
import { handicapQueJuega } from '@/golf/core/rules'
import type { TablaStableford } from '@/golf/core/stableford-score'
import { normalizedStrokeIndexByHole } from '@/golf/core/stroke-index'
import { etiquetaDeMitad } from '@/golf/core/hoyos-jugados'
import { GuionSinIndice } from '@/components/GuionSinIndice'
import { SIN_INDICE, type HcpMostrado } from '@/lib/data/ronda-libre-live-api'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { K, SOBRE_LA_TABLA, MONO, SANS } from './scorecard/tokens'
import ScorecardStats from './scorecard/ScorecardStats'


// ═══════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════

export interface ScorecardHole {
  numero: number
  par: number | null
  stroke_index: number
  yardaje?: number | null
}

export interface ScorecardProps {
  holes: ScorecardHole[]
  scores: Record<string, number>
  /** Course handicap de SCORING — reparte strokes/dots y calcula el neto.
   *  En rondas de 9h es el de 9h (mitad). NO cambiar para display. */
  courseHandicap: number
  /** Course handicap COMPLETO (18h) SOLO para la etiqueta "HCP" del header. Si se
   *  omite, el header cae a `courseHandicap`. En 9h evita mostrar la mitad. */
  displayHandicap?: HcpMostrado
  modo: 'gross' | 'neto'
  formato: 'stroke_play' | 'stableford' | 'match_play' | 'best_ball' | 'scramble' | 'foursome'
  playerName?: string
  avatarUrl?: string
  /** Tarjeta de un equipo (no de una persona): sin círculo de inicial («Los Lamarca» y «Los Ross» darían «L» los dos). */
  sinInicial?: boolean
  showExtendedInfo?: boolean
  /** Contexto de ronda — mejora #1 */
  courseName?: string
  date?: string
  formatLabel?: string
  /**
   * Dentro de otra tarjeta que ya muestra el club, el score y el conteo (la última ronda de
   * Mi Golf): sin encabezado ni conteo propio, y en móvil la letra de la tabla a 13 px
   * (DESIGN.md §4). Las demás pantallas siguen igual.
   */
  incrustada?: boolean
  /**
   * La tarjeta que se abre con el «+» de la tabla de la ronda (#1294): como `incrustada` (la fila ya dice quién y
   * cuánto), con el rótulo de cada renglón (Hoyo, Par, Score…), todo a 13 px o más y las dos vueltas una sobre otra.
   */
  rotulos?: boolean
  /** Foursome: quién sale en cada hoyo («A» o «B»). Solo con `rotulos`. */
  salidas?: Readonly<Record<number, string>>
  /** Los puntos Stableford del torneo o la ronda (`tablaStablefordDelTorneo` / de la ronda). Ausente = la oficial. */
  tablaStableford?: TablaStableford
}

// ═══════════════════════════════════════════════════════════
// HOOKS
// ═══════════════════════════════════════════════════════════

function useIsWide(bp = 768): boolean {
  const [w, setW] = useState(false)
  useEffect(() => {
    const ck = () => setW(window.innerWidth >= bp)
    ck()
    window.addEventListener('resize', ck)
    return () => window.removeEventListener('resize', ck)
  }, [bp])
  return w
}

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════

function fmtOu(n: number): string {
  return n === 0 ? 'E' : n > 0 ? `+${n}` : String(n)
}

interface HS {
  hole: ScorecardHole; score: number | null; strokes: number
  neto: number | null; stabPts: number | null; diff: number
}

function buildStats(h: ScorecardHole[], sc: Record<string, number>, ch: number, tH: number, fmt: string, tabla?: TablaStableford): HS[] {
  // SI normalizado a permutación 1..N sólo para ALOCAR golpes (Σ == course
  // handicap aunque el SI sea 18h-impar en 9h). El SI que se MUESTRA usa
  // hole.stroke_index crudo (data de catálogo). No-op si el SI ya es válido.
  // Rankea los hoyos QUE TRAE la tarjeta (un 9h desde el 10 son los 10-18): con sólo
  // `tH` el helper filtraba `numero <= 9` y el neto perdía los golpes de esos hoyos.
  const siAlloc = normalizedStrokeIndexByHole(h, tH, h.map(x => x.numero))
  return h.map(hole => {
    const raw = sc[String(hole.numero)]
    const score = typeof raw === 'number' && raw > 0 ? raw : null
    const siA = siAlloc[hole.numero] ?? hole.stroke_index
    const strokes = strokesRecibidosEnHoyo(ch, siA, tH)
    const neto = score != null ? score - strokes : null
    const stabPts = score != null && fmt === 'stableford' && hole.par != null
      ? puntosStablefordHoyo(score, hole.par, ch, siA, tH, tabla) : null
    return { hole, score, strokes, neto, stabPts, diff: score != null && hole.par != null ? score - hole.par : 0 }
  })
}

interface Tot { g: number; n: number; p: number; pp: number; s: number; hasUnknownPar: boolean }
function sumT(st: HS[]): Tot {
  const hasUnknownPar = st.some(s => s.hole.par == null)
  return st.reduce<Tot>((a, s) => ({
    g: a.g + (s.score ?? 0), n: a.n + (s.neto ?? 0),
    p: a.p + (s.hole.par ?? 0),
    pp: a.pp + (s.score != null ? (s.hole.par ?? 0) : 0),
    s: a.s + (s.stabPts ?? 0),
    hasUnknownPar,
  }), { g: 0, n: 0, p: 0, pp: 0, s: 0, hasUnknownPar })
}



// ═══════════════════════════════════════════════════════════
// SHARED COMPONENTS
// ═══════════════════════════════════════════════════════════

function StrokeDots({ count, rotulos = false, enNumero = false }: { count: number; rotulos?: boolean; enNumero?: boolean }) {
  // Hándicap plus: no recibe, devuelve. Se dice con «+1», el golpe que se le suma en ese hoyo.
  if (count < 0 && rotulos) return <span role="img" aria-label={`Devuelve ${count === -1 ? '1 palo' : `${-count} palos`}`} style={{ fontSize: 13, fontWeight: 600, color: K.ts }}>+{-count}</span>
  if (count <= 0) return null
  const dice = count === 1 ? '1 palo' : `${count} palos`
  if (enNumero) return <span role="img" aria-label={dice} style={{ fontSize: 13, fontWeight: 600, color: K.ts }}>{count}</span>
  // Con rótulos es el dato de la fila: más grande.
  const tam = !rotulos ? K.dotSize : count > 1 ? 6 : 8
  return (
    <span role="img" aria-label={dice} style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} style={{ width: tam, height: tam, borderRadius: '50%', background: K.dotColor, display: 'inline-block' }} />
      ))}
    </span>
  )
}

function TX({ t, sz, c, w = 400, it = false }: { t: string; sz: number; c: string; w?: number; it?: boolean }) {
  return <span style={{ fontSize: sz, color: c, fontWeight: w, fontStyle: it ? 'italic' : 'normal', fontFamily: MONO }}>{t}</span>
}

function Cell({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 0, height: '100%', fontFamily: MONO, ...style }}>{children}</div>
}

function TotCellVsPar({ gross, par, parPlayed, hasUnknownPar = false, bg = K.bgH, leg = false }: { gross: number; par: number; parPlayed?: number; hasUnknownPar?: boolean; bg?: string; leg?: boolean }) {
  const ou = gross - (parPlayed ?? par)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, height: '100%', borderLeft: `1px solid ${K.line}`, background: bg }}>
      <span style={{ fontSize: leg ? 16 : 14, fontWeight: 700, color: K.tp }}>{gross > 0 ? gross : ''}</span>
      {gross > 0 && !hasUnknownPar && <span style={{ fontSize: leg ? 13 : 9, color: K.ts, marginTop: -1 }}>{fmtOu(ou)}</span>}
    </div>
  )
}

function TotCell({ children, bg = K.bgH, borderW = 1 }: { children: React.ReactNode; bg?: string; borderW?: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, height: '100%', width: '100%', borderLeft: `${borderW}px solid ${borderW > 1 ? K.lineBold : K.line}`, background: bg }}>
      {children}
    </div>
  )
}

function GR({ cols, children, h, bg, bb = true, bt = false, bbColor = K.line, bbW = 1 }: {
  cols: string; children: React.ReactNode; h: number; bg: string
  bb?: boolean; bt?: boolean; bbColor?: string; bbW?: number
}) {
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: cols, background: bg, minHeight: h,
      borderBottom: bb ? `${bbW}px solid ${bbColor}` : 'none',
      borderTop: bt ? `1px solid ${K.line}` : 'none',
    }}>
      {children}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════
// MOBILE HALF
// ═══════════════════════════════════════════════════════════

const MobileHalf = memo(function MobileHalf({ label, st, tot, modo, fmt, ext, leg = false, rotulos = false, palosEnNumero = false, salidas }: {
  label: string; st: HS[]; tot: Tot; modo: string; fmt: string; ext: boolean
  /** Legible (`incrustada`): hoyo, par y vs par a 13 px y el símbolo a 13 px en caja de 24. */
  leg?: boolean
  rotulos?: boolean
  /** La tarjeta entera en números, no solo esta vuelta: si no, el OUT sale en números y el IN en puntos. */
  palosEnNumero?: boolean
  salidas?: Readonly<Record<number, string>>
}) {
  const isN = modo === 'neto'
  const isSt = fmt === 'stableford'
  const cols = rotulos ? '40px repeat(9, minmax(0, 1fr)) 40px' : `repeat(9, 1fr) 46px`
  /** El rótulo del renglón, a la izquierda. */
  const rot = (t: string) => rotulos && <div style={{ display: 'flex', alignItems: 'center', fontFamily: SANS, fontSize: 13, color: K.ts }}>{t}</div>
  // Una vuelta con menos de nueve hoyos no corre su total hacia la izquierda.
  const relleno = rotulos && st.length < 9 ? <div style={{ gridColumn: `span ${9 - st.length}` }} /> : null
  const szMin = (sz: number) => (rotulos ? Math.max(sz, 13) : sz)
  const szCab = leg ? 13 : 10
  const hCab = leg ? 32 : 22

  return (
    <>
      {/* HOLE — mejora #7: 10px */}
      <GR cols={cols} h={hCab} bg={K.bgH}>
        {rot('Hoyo')}
        {st.map(s => <Cell key={s.hole.numero}><TX t={String(s.hole.numero)} sz={szCab} c={K.tm} w={600} /></Cell>)}
        {relleno}
        <TotCell><TX t={label} sz={szCab} c={K.ts} w={700} /></TotCell>
      </GR>

      {/* PAR — separador grueso debajo */}
      <GR cols={cols} h={hCab} bg={K.bgH} bbColor={K.lineBold} bbW={2}>
        {rot('Par')}
        {st.map(s => <Cell key={s.hole.numero}><TX t={s.hole.par != null ? String(s.hole.par) : '—'} sz={szCab} c={K.tm} w={500} /></Cell>)}
        {relleno}
        <TotCell><TX t={tot.hasUnknownPar ? '—' : String(tot.p)} sz={szCab} c={K.tm} w={600} /></TotCell>
      </GR>

      {/* Extended: yardaje con total */}
      {ext && (() => {
        const ydsT = st.reduce((a, s) => a + (s.hole.yardaje ?? 0), 0)
        return (
          <GR cols={cols} h={20} bg={K.bgH}>
            {rot('')}
            {st.map(s => <Cell key={s.hole.numero}><TX t={s.hole.yardaje ? String(s.hole.yardaje) : ''} sz={9} c={K.tm} /></Cell>)}
            {relleno}
            <TotCell><TX t={ydsT > 0 ? String(ydsT) : ''} sz={9} c={K.tm} w={600} /></TotCell>
          </GR>
        )
      })()}

      {/* Extended: Hdcp — mejora #6 mobile: label "Hdcp" en total */}
      {ext && (
        <GR cols={cols} h={20} bg={K.bgH} bbColor={K.lineBold} bbW={2}>
          {rot('')}
          {st.map(s => <Cell key={s.hole.numero}><TX t={String(s.hole.stroke_index)} sz={9} c={K.tm} /></Cell>)}
          {relleno}
          <TotCell><TX t="Hdcp" sz={7} c={K.ts} w={600} /></TotCell>
        </GR>
      )}

      {/* SCORE — sin border bottom (el separador front/back o stats lo marca) */}
      <GR cols={cols} h={leg ? 48 : 38} bg={K.bgS} bb={false}>
        {rot('Score')}
        {st.map(s => <Cell key={s.hole.numero}><ScoreSymbol score={s.score} par={s.hole.par} size={leg ? 'incrustada' : 'sm'} theme="auto" /></Cell>)}
        {relleno}
        <TotCellVsPar gross={tot.g} par={tot.p} parPlayed={tot.pp} hasUnknownPar={tot.hasUnknownPar} leg={leg} />
      </GR>

      {salidas && (
        <GR cols={cols} h={28} bg={K.bgS}>
          {rot('Sale')}
          {st.map(s => <Cell key={s.hole.numero}><TX t={salidas[s.hole.numero] ?? ''} sz={13} c={K.ts} w={600} /></Cell>)}
          {relleno}
          <TotCell bg={K.bgS}><TX t="" sz={0} c="transparent" /></TotCell>
        </GR>
      )}

      {/* DOTS */}
      {isN && (!rotulos || st.some(s => s.strokes !== 0)) && (
        <GR cols={cols} h={rotulos ? 24 : 16} bg={K.bgS} bb={false}>
          {rot('Palos')}
          {st.map(s => <Cell key={s.hole.numero}><StrokeDots count={s.strokes} rotulos={rotulos} enNumero={palosEnNumero} /></Cell>)}
          {relleno}
          <TotCell><TX t="" sz={0} c="transparent" /></TotCell>
        </GR>
      )}

      {/* NETO hoyo a hoyo: no va en la tarjeta que se abre en la tabla (Juanjo, 1-ene-2027): basta con los palos. */}
      {isN && !isSt && !rotulos && (
        <GR cols={cols} h={24} bg={K.bgS}>
          {st.map(s => <Cell key={s.hole.numero}><TX t={s.neto != null ? String(s.neto) : ''} sz={10} c={K.ts} w={500} it /></Cell>)}
          <TotCell bg={K.bgS}><TX t={tot.n > 0 ? String(tot.n) : ''} sz={11} c={K.ts} w={700} it /></TotCell>
        </GR>
      )}

      {/* STABLEFORD — mejora #5: label "PTS" en total cell */}
      {isSt && (
        <>
          {!rotulos && (
            <GR cols={cols} h={24} bg={K.bgS} bb={false}>
              {st.map(s => <Cell key={s.hole.numero}><TX t={s.neto != null ? String(s.neto) : ''} sz={10} c={K.ts} w={500} it /></Cell>)}
              <TotCell bg={K.bgS}><TX t={tot.n > 0 ? String(tot.n) : ''} sz={10} c={K.ts} w={600} it /></TotCell>
            </GR>
          )}
          <GR cols={cols} h={28} bg={K.bgS}>
            {rot('Puntos')}
            {st.map(s => <Cell key={s.hole.numero}><TX t={s.stabPts != null ? String(s.stabPts) : ''} sz={szMin(12)} c={K.gold} w={700} /></Cell>)}
            {relleno}
            <TotCell bg={K.bgS}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                <TX t={tot.s > 0 ? String(tot.s) : ''} sz={14} c={K.gold} w={800} />
                {tot.s > 0 && !rotulos && <span style={{ fontSize: 7, color: K.gold, fontWeight: 600, fontFamily: SANS, letterSpacing: '0.08em' }}>PTS</span>}
              </div>
            </TotCell>
          </GR>
        </>
      )}
    </>
  )
})

// ═══════════════════════════════════════════════════════════
// DESKTOP TABLE — mejoras #3 (md icons), #8 (hover 8%)
// ═══════════════════════════════════════════════════════════

const DesktopTable = memo(function DesktopTable({ f, b, ft, bt, gt, modo, fmt, ext }: {
  f: HS[]; b: HS[]; ft: Tot; bt: Tot; gt: Tot; modo: string; fmt: string; ext: boolean
}) {
  const isN = modo === 'neto'
  const isSt = fmt === 'stableford'
  const [hoverCol, setHoverCol] = useState<number | null>(null)

  const cols = `38px repeat(9, 1fr) 46px repeat(9, 1fr) 46px 50px`

  function R({ lbl, fCells, fTot, bCells, bTot, grand, h, bg, bb = true, bbt = false, bbColor = K.line, bbW = 1 }: {
    lbl: React.ReactNode; fCells: React.ReactNode[]; fTot: React.ReactNode
    bCells: React.ReactNode[]; bTot: React.ReactNode; grand: React.ReactNode
    h: number; bg: string; bb?: boolean; bbt?: boolean; bbColor?: string; bbW?: number
  }) {
    return (
      <GR cols={cols} h={h} bg={bg} bb={bb} bt={bbt} bbColor={bbColor} bbW={bbW}>
        <Cell style={{ justifyContent: 'flex-start', paddingLeft: 6 }}>{lbl}</Cell>
        {fCells.map((c, i) => (
          <Cell key={`f${i}`} style={{ background: hoverCol === i ? K.hoverBg : 'transparent', transition: 'background 0.1s' }}>
            <div onMouseEnter={() => setHoverCol(i)} onMouseLeave={() => setHoverCol(null)}
                 style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>{c}</div>
          </Cell>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: MONO, height: '100%', borderLeft: `1px solid ${K.line}`, borderRight: `1px solid ${K.line}`, background: K.bgH }}>
          {fTot}
        </div>
        {bCells.map((c, i) => (
          <Cell key={`b${i}`} style={{ background: hoverCol === i + 9 ? K.hoverBg : 'transparent', transition: 'background 0.1s' }}>
            <div onMouseEnter={() => setHoverCol(i + 9)} onMouseLeave={() => setHoverCol(null)}
                 style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>{c}</div>
          </Cell>
        ))}
        <TotCell>{bTot}</TotCell>
        <TotCell bg={K.bgTot} borderW={2}>{grand}</TotCell>
      </GR>
    )
  }

  const L = (t: string) => <span style={{ fontSize: 8, color: K.ts, fontWeight: 700, letterSpacing: '0.1em', fontFamily: SANS }}>{t}</span>

  return (
    <>
      <R lbl={L('HOLE')} h={26} bg={K.bgH}
        fCells={f.map(s => <TX key={s.hole.numero} t={String(s.hole.numero)} sz={11} c={K.ts} w={600} />)}
        fTot={<TX t="OUT" sz={10} c={K.ts} w={700} />}
        bCells={b.map(s => <TX key={s.hole.numero} t={String(s.hole.numero)} sz={11} c={K.ts} w={600} />)}
        bTot={<TX t="IN" sz={10} c={K.ts} w={700} />}
        grand={<TX t="TOT" sz={10} c={K.ts} w={700} />}
      />

      <R lbl={L('PAR')} h={26} bg={K.bgH} bbColor={K.lineBold} bbW={2}
        fCells={f.map(s => <TX key={s.hole.numero} t={s.hole.par != null ? String(s.hole.par) : '—'} sz={12} c={K.tm} w={500} />)}
        fTot={<TX t={ft.hasUnknownPar ? '—' : String(ft.p)} sz={12} c={K.tm} w={600} />}
        bCells={b.map(s => <TX key={s.hole.numero} t={s.hole.par != null ? String(s.hole.par) : '—'} sz={12} c={K.tm} w={500} />)}
        bTot={<TX t={bt.hasUnknownPar ? '—' : String(bt.p)} sz={12} c={K.tm} w={600} />}
        grand={<TX t={gt.hasUnknownPar ? '—' : String(gt.p)} sz={12} c={K.tm} w={700} />}
      />

      {ext && (() => {
        const fY = f.reduce((a, s) => a + (s.hole.yardaje ?? 0), 0)
        const bY = b.reduce((a, s) => a + (s.hole.yardaje ?? 0), 0)
        return (
          <R lbl={L('YDS')} h={22} bg={K.bgH}
            fCells={f.map(s => <TX key={s.hole.numero} t={s.hole.yardaje ? String(s.hole.yardaje) : ''} sz={9} c={K.tm} />)}
            fTot={fY > 0 ? <TX t={String(fY)} sz={9} c={K.tm} w={600} /> : null}
            bCells={b.map(s => <TX key={s.hole.numero} t={s.hole.yardaje ? String(s.hole.yardaje) : ''} sz={9} c={K.tm} />)}
            bTot={bY > 0 ? <TX t={String(bY)} sz={9} c={K.tm} w={600} /> : null}
            grand={fY + bY > 0 ? <TX t={String(fY + bY)} sz={9} c={K.ts} w={700} /> : null}
          />
        )
      })()}

      {ext && (
        <R lbl={L('HDCP')} h={22} bg={K.bgH} bbColor={K.lineBold} bbW={2}
          fCells={f.map(s => <TX key={s.hole.numero} t={String(s.hole.stroke_index)} sz={9} c={K.tm} />)}
          fTot={null} bCells={b.map(s => <TX key={s.hole.numero} t={String(s.hole.stroke_index)} sz={9} c={K.tm} />)}
          bTot={null} grand={null}
        />
      )}

      {/* SCORE — mejora #3: md icons en desktop (28px) */}
      <R lbl={L('GROSS')} h={44} bg={K.bgS} bb={!isN}
        fCells={f.map(s => <ScoreSymbol key={s.hole.numero} score={s.score} par={s.hole.par} size="md" theme="auto" />)}
        fTot={<TX t={ft.g > 0 ? String(ft.g) : ''} sz={15} c={K.tp} w={700} />}
        bCells={b.map(s => <ScoreSymbol key={s.hole.numero} score={s.score} par={s.hole.par} size="md" theme="auto" />)}
        bTot={<TX t={bt.g > 0 ? String(bt.g) : ''} sz={15} c={K.tp} w={700} />}
        grand={<TX t={gt.g > 0 ? String(gt.g) : ''} sz={16} c={K.tp} w={800} />}
      />

      {isN && (
        <R lbl={<span />} h={16} bg={K.bgS} bb={false}
          fCells={f.map(s => <StrokeDots key={s.hole.numero} count={s.strokes} />)}
          fTot={null} bCells={b.map(s => <StrokeDots key={s.hole.numero} count={s.strokes} />)}
          bTot={null} grand={null}
        />
      )}

      {isN && !isSt && (
        <R lbl={L('NETO')} h={26} bg={K.bgS} bbt
          fCells={f.map(s => <TX key={s.hole.numero} t={s.neto != null ? String(s.neto) : ''} sz={12} c={K.ts} w={500} it />)}
          fTot={<TX t={ft.n > 0 ? String(ft.n) : ''} sz={12} c={K.ts} w={700} it />}
          bCells={b.map(s => <TX key={s.hole.numero} t={s.neto != null ? String(s.neto) : ''} sz={12} c={K.ts} w={500} it />)}
          bTot={<TX t={bt.n > 0 ? String(bt.n) : ''} sz={12} c={K.ts} w={700} it />}
          grand={<TX t={gt.n > 0 ? String(gt.n) : ''} sz={13} c={K.ts} w={800} it />}
        />
      )}

      {isSt && (
        <>
          <R lbl={L('NETO')} h={26} bg={K.bgS} bbt bb={false}
            fCells={f.map(s => <TX key={s.hole.numero} t={s.neto != null ? String(s.neto) : ''} sz={12} c={K.ts} w={500} it />)}
            fTot={<TX t={ft.n > 0 ? String(ft.n) : ''} sz={12} c={K.ts} w={600} it />}
            bCells={b.map(s => <TX key={s.hole.numero} t={s.neto != null ? String(s.neto) : ''} sz={12} c={K.ts} w={500} it />)}
            bTot={<TX t={bt.n > 0 ? String(bt.n) : ''} sz={12} c={K.ts} w={600} it />}
            grand={<TX t={gt.n > 0 ? String(gt.n) : ''} sz={12} c={K.ts} w={700} it />}
          />
          <R lbl={L('PTS')} h={28} bg={K.bgS}
            fCells={f.map(s => <TX key={s.hole.numero} t={s.stabPts != null ? String(s.stabPts) : ''} sz={13} c={K.gold} w={700} />)}
            fTot={<TX t={ft.s > 0 ? String(ft.s) : ''} sz={14} c={K.gold} w={800} />}
            bCells={b.map(s => <TX key={s.hole.numero} t={s.stabPts != null ? String(s.stabPts) : ''} sz={13} c={K.gold} w={700} />)}
            bTot={<TX t={bt.s > 0 ? String(bt.s) : ''} sz={14} c={K.gold} w={800} />}
            grand={<TX t={gt.s > 0 ? String(gt.s) : ''} sz={16} c={K.gold} w={800} />}
          />
        </>
      )}
    </>
  )
})

// ═══════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════

export default function Scorecard({
  holes, scores, courseHandicap, displayHandicap, modo: modoPedido, formato: formatoPedido,
  playerName, avatarUrl, sinInicial = false, showExtendedInfo = false,
  courseName, date, formatLabel, incrustada: incrustadaPedida = false, rotulos = false, salidas, tablaStableford,
}: ScorecardProps) {
  const incrustada = incrustadaPedida || rotulos
  const wide = useIsWide(768)
  const tH = holes.length
  const isN = modoPedido === 'neto'
  // Neto y sin índice: su tarjeta es la gross (ni golpes recibidos, ni neto, ni puntos netos).
  const sinIndice = isN && displayHandicap === SIN_INDICE
  const modo = sinIndice ? 'gross' : modoPedido
  const formato = sinIndice && formatoPedido === 'stableford' ? 'stroke_play' : formatoPedido
  const isSt = formato === 'stableford'

  // Golpes que reparte la modalidad: en gross ninguno (`handicapQueJuega`). El header sigue mostrando el HCP real.
  const all = buildStats(holes, scores, handicapQueJuega(modo, courseHandicap), tH, formato, tablaStableford)
  // Con tres palos en un hoyo los puntos se tocan a 320 px: la tarjeta entera va en números.
  const palosEnNumero = rotulos && all.some(s => s.strokes > 2)
  // Mitades por NÚMERO de hoyo, no por orden de juego: un 18h que sale del 10 muestra
  // 1-9 en OUT y 10-18 en IN; un 9h que se juega en la vuelta de atrás se rotula IN.
  const porNumero = [...all].sort((a, b) => a.hole.numero - b.hole.numero)
  const f9 = porNumero.slice(0, 9); const b9 = porNumero.slice(9, 18); const hasB = b9.length > 0
  const etiquetaF9 = etiquetaDeMitad(f9.map(s => s.hole.numero))
  const ft = sumT(f9); const bt = hasB ? sumT(b9) : null
  const gt: Tot = { g: ft.g + (bt?.g ?? 0), n: ft.n + (bt?.n ?? 0), p: ft.p + (bt?.p ?? 0), pp: ft.pp + (bt?.pp ?? 0), s: ft.s + (bt?.s ?? 0), hasUnknownPar: ft.hasUnknownPar || (bt?.hasUnknownPar ?? false) }
  const played = all.filter(s => s.score != null).length

  return (
    <div className={rotulos ? undefined : 'scorecard-paper'} style={{
      background: 'var(--bg-surface)', borderRadius: incrustada ? 0 : 8,
      // Incrustada vive dentro de otra tarjeta: sin su propio borde (DESIGN.md §13, borde o sombra, uno).
      boxShadow: incrustada ? 'none' : '0 1px 3px rgba(0,0,0,0.06), 0 0 0 1px var(--border)',
      overflow: 'hidden', fontFamily: SANS, maxWidth: wide ? 960 : '100%',
      ...(rotulos ? SOBRE_LA_TABLA : {}),
    }}>
      {/* HEADER — mejora #1: contexto de ronda */}
      {!incrustada && (playerName || played > 0 || courseName) && (
        <div style={{ padding: '14px 16px', borderBottom: `1px solid ${K.line}` }}>
          {/* Contexto: club, fecha, formato */}
          {(courseName || date || formatLabel) && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: playerName ? 10 : 0 }}>
              <div>
                {courseName && <div style={{ fontSize: 13, fontWeight: 600, color: K.tp }}>{courseName}</div>}
                <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                  {date && <span style={{ fontSize: 10, color: K.tm }}>{date}</span>}
                  {formatLabel && <span style={{ fontSize: 10, color: K.gold, fontWeight: 600 }}>{formatLabel}</span>}
                </div>
              </div>
            </div>
          )}

          {/* Player + score */}
          {(playerName || played > 0) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {playerName && !avatarUrl && !sinInicial && (
                <div style={{ width: 36, height: 36, borderRadius: '50%', flexShrink: 0, background: K.bgH, border: `1px solid ${K.line}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 600, color: K.ts }}>
                  {playerName.charAt(0).toUpperCase()}
                </div>
              )}
              {avatarUrl && (
                <div style={{ width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, border: `1px solid ${K.line}` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                {playerName && <div style={{ fontSize: 14, fontWeight: 600, color: K.tp, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{playerName}</div>}
                {isN && displayHandicap !== null && (displayHandicap !== undefined || courseHandicap !== 0) && <div style={{ fontSize: 13, color: K.tm, marginTop: 1, fontFamily: MONO }}>HCP {displayHandicap === SIN_INDICE ? <GuionSinIndice enLinea /> : formatearHandicap(displayHandicap ?? courseHandicap)}</div>}
              </div>
              {played > 0 && (
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  {isSt ? (
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 3 }}>
                      <span style={{ fontSize: wide ? 28 : 24, fontWeight: 700, color: K.gold, lineHeight: 1, fontFamily: MONO }}>{gt.s}</span>
                      <span style={{ fontSize: 10, color: K.gold, fontWeight: 600 }}>pts</span>
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, justifyContent: 'flex-end' }}>
                        <span style={{ fontSize: wide ? 28 : 24, fontWeight: 700, color: K.tp, lineHeight: 1, fontFamily: MONO }}>{gt.g}</span>
                        {!gt.hasUnknownPar && <span style={{ fontSize: wide ? 14 : 12, color: K.ts, fontWeight: 500, fontFamily: MONO }}>{fmtOu(gt.g - gt.pp)}</span>}
                      </div>
                      {isN && courseHandicap !== 0 && !gt.hasUnknownPar && (
                        <div style={{ fontSize: wide ? 11 : 10, color: K.tm, marginTop: 3, fontFamily: MONO, textAlign: 'right' }}>{gt.n} {fmtOu(gt.n - gt.pp)} net</div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TABLE */}
      <div style={{ overflowX: 'auto' }}>
        {wide && !rotulos && hasB && bt ? (
          <DesktopTable f={f9} b={b9} ft={ft} bt={bt} gt={gt} modo={modo} fmt={formato} ext={showExtendedInfo} />
        ) : (
          <>
            <MobileHalf label={etiquetaF9} st={f9} tot={ft} modo={modo} fmt={formato} ext={showExtendedInfo} leg={incrustada} rotulos={rotulos} palosEnNumero={palosEnNumero} salidas={salidas} />
            {hasB && bt && <>
              {/* Separador Front/Back — solo espacio, sin líneas extra */}
              <div style={{ height: rotulos ? 16 : 6, background: K.bgH }} />
              <MobileHalf label="IN" st={b9} tot={bt} modo={modo} fmt={formato} ext={showExtendedInfo} leg={incrustada} rotulos={rotulos} palosEnNumero={palosEnNumero} salidas={salidas} />
            </>}
          </>
        )}
      </div>

      {/* STATS — conteos de la ronda (eagles/birdies/pares/bogeys/doble+) */}
      {!incrustada && played > 0 && <ScorecardStats hoyos={all.map(x => ({ score: x.score, par: x.hole.par }))} wide={wide} />}
    </div>
  )
}

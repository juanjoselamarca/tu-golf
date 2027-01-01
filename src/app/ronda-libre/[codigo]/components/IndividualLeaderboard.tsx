// Leaderboard individual (stroke/stableford) + scorecard expandible. En vivo: vs par y Thru. Cerrada (`resultado`): los
// totales con el primer lugar destacado (`TablaDelResultado`).
// Se oculta (display:none) en match play, igual que en el original.
import { esJuegoConPlata } from '@/golf/formats/juegos-con-plata'
import Scorecard from '@/components/Scorecard'
import type { ScorecardProps } from '@/components/Scorecard'
import { formatOverUnder } from '@/constants/golf'
import { scoreFgVar } from '@/lib/score-tokens'
import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import type { RondaLibre } from '@/types/ronda'
import { conPuntosPropios, tablaStablefordDeLaRonda } from '@/golf/formats/tabla-stableford'
import { SIN_INDICE, type HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { HcpCelda } from './HcpCelda'
import { golpesDeLaTarjeta, posicionesDelLeaderboard, type LeaderboardEntry } from '@/lib/ronda/leaderboard'
import { formatPuntosStableford } from '@/golf/leaderboard/formato-score'
import { hoyosDelMotor } from '@/golf/formats'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { hoyosDeLaRonda } from '@/golf/core/hoyos-jugados'
import { conMenos, SIN_DATO, type ImagenDelResultado } from '@/golf/share/imagen-del-resultado'
import { MasMenos } from '@/components/scorecard/MasMenos'
import { TablaDelResultado, type FilaDelResultado } from './TablaDelResultado'

export interface IndividualLeaderboardProps {
  ronda: RondaLibre
  leaderboard: LeaderboardEntry[]
  isNetoMode: boolean
  /** Visor sin sesión (regla `vistaPublica`): ni HCP ni el neto de apoyo. */
  sinNeto?: boolean
  hasCourse: boolean
  parMap: Record<number, number>
  siMap: Record<number, number>
  /** Course handicap de SCORING (9h) — usado para los strokes del scorecard expandible. */
  courseHcpMap: Record<string, number>
  /** Course handicap COMPLETO (18h) — el que se muestra en la columna HCP. */
  /** HCP a mostrar (`crearHcpAMostrar`, #511): `null` → "—" en la columna y sin
   *  etiqueta en el scorecard, nunca un 0 inventado. */
  hcpAMostrar: HcpAMostrar
  fechaDisplay: string
  expanded: string | null
  onToggleExpand: (id: string) => void
  /** Ronda cerrada: la imagen que se comparte (`imagenIndividual`), de donde salen columnas, lugares y números. */
  resultado?: ImagenDelResultado | null
  /** false en best ball: gana un equipo, y esta tabla es la de apoyo. */
  destacaAlGanador?: boolean
}

export function IndividualLeaderboard({
  ronda, leaderboard, isNetoMode, sinNeto = false, hasCourse, parMap, siMap, courseHcpMap, hcpAMostrar, fechaDisplay, expanded, onToggleExpand, resultado = null,
  destacaAlGanador = true,
}: IndividualLeaderboardProps) {
  // Timba libre: no hay tabla por golpes ni neto; los puntos se ven en la pestaña Juego (spec, "Para el PR C").
  // Timba libre: la página muestra `TimbaEnVivo` (puntos de GET /juego); esta tabla por golpes daría un ganador falso.
  if (esJuegoConPlata(ronda.formato_juego)) return null
  // Colores de resultado theme-aware: la tabla va sobre --bg-surface (navy en oscuro), donde la
  // variante clara de Garmin quedaba bajo AA (bogey #92700e = 3.71:1).
  const resultScoreColor = (vsPar: number, played: number) => {
    if (played === 0) return 'var(--text-3)'
    return scoreFgVar(vsPar)
  }

  // Simetría Gross/Neto: mostrar columna HCP + el número secundario (el modo NO
  // oficial) siempre que haya cancha, no sea stableford, y los hándicaps hagan
  // diferir gross de neto. Así una ronda gross con hándicaps muestra el Neto de
  // apoyo (igual que una neto muestra el Gross), y una gross casual sin hándicaps
  // queda limpia (solo Gross). El número PRIMARIO sigue siendo el modo oficial.
  const showSecondary =
    !sinNeto &&
    hasCourse &&
    ronda.formato_juego !== 'stableford' &&
    leaderboard.some(j => j.vsParGross !== j.vsParNeto)
  const secondaryLabel = isNetoMode ? 'Gross' : 'Neto'
  const posiciones = posicionesDelLeaderboard(leaderboard, ronda.formato_juego)
  // Orden de juego: un 9h que parte en el 10 muestra los hoyos 10-18 (antes 1-9 vacíos).
  const hoyos = hoyosDeLaRonda(ronda.hoyo_inicio, ronda.holes)
  const holeData = hoyosDelMotor(hoyos, h => parMap[h], h => siMap[h])
  const tarjetaDe = (j: LeaderboardEntry) => (
    <Scorecard
      holes={holeData}
      scores={j.scores}
      // Neto y sin índice: su tarjeta es la gross (ni golpes recibidos ni puntos netos), igual que su fila.
      courseHandicap={j.sinIndice ? 0 : courseHcpMap[j.id] ?? Math.round(j.handicap ?? 0)}
      displayHandicap={hcpAMostrar(j.id)}
      modo={j.sinIndice ? 'gross' : ronda.modo_juego as 'gross' | 'neto'}
      formato={j.sinIndice ? 'stroke_play' : ronda.formato_juego as ScorecardProps['formato']}
      tablaStableford={tablaStablefordDeLaRonda(ronda)}
      playerName={j.nombre}
      courseName={ronda.course_name}
      date={fechaDisplay}
      rotulos={!!resultado}
      formatLabel={(() => {
        if (j.sinIndice) return 'Stroke Play Gross'
        if (ronda.formato_juego === 'stableford') return conPuntosPropios('Stableford', ronda)
        const modoSuffix = ronda.modo_juego === 'neto' ? 'Neto' : 'Gross'
        if (ronda.formato_juego === 'match_play') return `Match Play ${modoSuffix}`
        return `Stroke Play ${modoSuffix}`
      })()}
    />
  )

  if (resultado && ronda.formato_juego !== 'match_play') {
    const { columnas } = resultado
    const porId = new Map(resultado.filas.map(f => [f.id, f]))
    /** El otro número, el que la ronda no usa para ganar, cuando no tiene columna: se ve igual que en vivo. */
    const apoyo = (j: LeaderboardEntry): string | null => {
      if (isNetoMode) return columnas.includes('Gross') || !hasCourse ? null : `Gross ${conMenos(formatOverUnder(j.vsParGross))}`
      if (!showSecondary || j.vsParGross === j.vsParNeto) return null
      const neto = columnas.includes('Hoyos')
        ? conMenos(formatOverUnder(j.vsParNeto))
        : golpesDeLaTarjeta(j.scores, hoyos) + j.vsParNeto - j.vsParGross
      const hcp = hcpAMostrar(j.id)
      return `${typeof hcp === 'number' ? `HCP ${formatearHandicap(hcp)} · ` : ''}Neto ${neto}`
    }
    const filas = leaderboard.map((j): FilaDelResultado => {
      const f = porId.get(j.id)
      return {
        id: j.id,
        posicion: f ? f.posicion : SIN_DATO,
        nombre: j.nombre,
        detalle: f ? apoyo(j) : null,
        celdas: columnas.map((c, i) => c === 'HCP' ? <HcpCelda key={c} enLinea hcp={hcpAMostrar(j.id)} /> : f?.valores[i] ?? SIN_DATO),
        gana: destacaAlGanador && !!f?.gana,
        conTarjeta: !!f,
      }
    })
    return (
      <TablaDelResultado
        quien="Jugador"
        nota={filas.filter(f => f.gana).length > 1 ? 'Empate' : undefined}
        columnas={columnas}
        filas={filas}
        abierta={expanded}
        onAbrir={onToggleExpand}
        renderTarjeta={id => { const j = leaderboard.find(x => x.id === id); return j ? tarjetaDe(j) : null }}
      />
    )
  }

  return (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden', marginBottom: '12px',
      display: ronda.formato_juego === 'match_play' ? 'none' : 'block',
    }}>
      {/* Table header — incluye columna HCP cuando modo = neto */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: showSecondary
          ? '32px 1fr 36px 72px 44px'
          : '36px 1fr 72px 60px',
        padding: '10px 16px', background: 'var(--bg)', borderBottom: '1px solid var(--border)', gap: '4px',
      }}>
        <span style={{ fontSize: '13px', color: 'var(--text-3)', textTransform: 'uppercase' }}>#</span>
        <span style={{ fontSize: '13px', color: 'var(--text-3)', textTransform: 'uppercase' }}>Jugador</span>
        {showSecondary && (
          <span style={{ fontSize: '13px', color: 'var(--text-3)', textTransform: 'uppercase', textAlign: 'center' }}>HCP</span>
        )}
        <span style={{ fontSize: '13px', color: 'var(--text-3)', textTransform: 'uppercase', textAlign: 'center' }}>
          {ronda.formato_juego === 'stableford' ? 'PTS' : hasCourse ? (isNetoMode ? 'Neto' : 'Gross') : 'Score'}
        </span>
        <span style={{ fontSize: '13px', color: 'var(--text-3)', textTransform: 'uppercase', textAlign: 'right' }}>{THRU_LABEL}</span>
      </div>

      {leaderboard.length === 0 && (
        <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-3)', fontSize: '14px' }}>
          Aún no hay jugadores en esta ronda
        </div>
      )}

      {leaderboard.map((j, idx) => {
        const isExpanded = expanded === j.id
        // Neto y sin índice (`j.sinIndice`): su gross contra el par, no puntos ni neto.
        const isStableford = ronda.formato_juego === 'stableford' && !j.sinIndice
        const scoreColor = isStableford
          ? (j.holesPlayed === 0 ? 'var(--text-3)' : 'var(--brand-on-bg)')
          : resultScoreColor(j.vsPar, j.holesPlayed)
        const vsParStr = isStableford
          ? (j.holesPlayed > 0 ? formatPuntosStableford(j.stablefordPts, { conUnidad: true }) : '—')
          : (j.holesPlayed > 0 ? formatOverUnder(j.vsPar) : '—')

        return (
          <div key={j.id} style={{ borderBottom: '1px solid var(--border)' }}>
            {/* Row */}
            <button
              onClick={() => onToggleExpand(j.id)}
              aria-label={isExpanded ? `Colapsar scorecard de ${j.nombre}` : `Expandir scorecard de ${j.nombre}`}
              style={{
                width: '100%', background: 'var(--bg-surface)', border: 'none', cursor: 'pointer',
                display: 'grid',
                gridTemplateColumns: showSecondary
                  ? '32px 1fr 36px 72px 44px'
                  : '36px 1fr 72px 60px',
                padding: '13px 16px', alignItems: 'center', textAlign: 'left', gap: '4px',
              }}
            >
              <span style={{ fontSize: '14px', color: 'var(--text-3)', fontVariantNumeric: 'tabular-nums lining-nums', whiteSpace: 'nowrap' }} data-testid="posicion">{posiciones[idx] ?? '—'}</span>
              {/* El chevron es HERMANO del nombre, no hijo: dentro del span con ellipsis, un nombre largo
                  ("Alberto Chadwick") lo truncaba y no se veía qué fila estaba expandida (inbox 16-oct). */}
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                <span style={{ fontSize: '16px', color: 'var(--text)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {j.nombre}
                </span>
                {j.holesPlayed > 0 && (
                  <MasMenos abierta={isExpanded} />
                )}
              </span>
              {showSecondary && (
                <span style={{ fontSize: '13px', color: 'var(--brand-on-bg)', fontWeight: 700, textAlign: 'center', fontVariantNumeric: 'tabular-nums lining-nums' }}>
                  {/* HCP COMPLETO (18h): una ronda de 9h muestra el handicap entero,
                      no la mitad. El scoring sigue usando courseHcpMap (9h). Fallback
                      al índice redondeado (NO j.courseHcp, que es la mitad en 9h). */}
                  {(isNetoMode || hcpAMostrar(j.id) !== SIN_INDICE) && <HcpCelda hcp={hcpAMostrar(j.id)} />}
                </span>
              )}
              <div style={{ textAlign: 'center' }}>
                <span style={{ fontSize: '18px', fontWeight: 700, color: scoreColor, fontVariantNumeric: 'tabular-nums lining-nums' }}>
                  {vsParStr}
                </span>
                {j.sinIndice && j.holesPlayed > 0 && (
                  <div style={{ fontSize: '13px', color: 'var(--text-2)' }}>Gross</div>
                )}
                {showSecondary && j.holesPlayed > 0 && j.vsParGross !== j.vsParNeto && (
                  <div style={{ fontSize: '13px', color: 'var(--text-3)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums lining-nums' }}>
                    {secondaryLabel} {formatOverUnder(isNetoMode ? j.vsParGross : j.vsParNeto)}
                  </div>
                )}
              </div>
              <span style={{
                fontSize: '13px', color: 'var(--text-3)', textAlign: 'right',
                fontVariantNumeric: 'tabular-nums lining-nums',
              }}>
                {formatThru(j.holesPlayed, ronda.holes)}
              </span>
            </button>

            {/* Expandable scorecard — Componente Scorecard premium */}
            {isExpanded && j.holesPlayed > 0 && tarjetaDe(j)}
          </div>
        )
      })}
    </div>
  )
}

'use client'

/**
 * Componente que renderiza UN equipo en modo Best Ball.
 *
 * Layout (inbox 10-dic: los cuatro jugadores sin scroll):
 *   Cabecera del equipo (la de la pareja, `CabeceraDeLaPareja`: nombre + cómo va, neto o gross)
 *   ├─ Jugador 1: `FilaDeAnotacion` (nombre · • golpe · HCP · «Mejor bola» · − n + con el neto del hoyo bajo el número)
 *   └─ Jugador 2 (idem)
 *
 * Diferencias vs Scramble/Foursome (que tienen 1 score por equipo):
 * - Cada jugador tiene controles +/- propios (cada uno scorea su tarjeta)
 * - El equipo suma el "best ball" de cada hoyo (menor net si neto, menor gross si gross)
 * - El indicador • marca quién recibe golpe ESE hoyo (HCP ≥ SI)
 * - «Mejor bola» marca quién ganó el hoyo para el equipo
 *
 * Usado solo cuando ronda.formato_juego === 'best_ball'.
 */
import type React from 'react'
import { GuionSinIndice } from '@/components/GuionSinIndice'
import { formatearHandicap } from '@/golf/handicap-index-range'
import { strokesRecibidosEnHoyo } from '@/golf/core/scoring'
import { normalizeStrokeIndexMap } from '@/golf/core/stroke-index'
import type { ScorerTheme } from '@/components/ronda/scorer-theme'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { calcBestBallHole, calcBestBallTotals } from '../hooks/useTeamScorecard'
import { anclaDeTarjetaDelHoyo } from '../hooks/usePasoDeHoyo'
import { CabeceraDeLaPareja } from './SharedBallTeamCard'
import { FilaDeAnotacion, NumeroDeLaFila, unirDetalle } from './FilaDeAnotacion'
import { ParSinAnotar } from './MarcasDelNumeroDelHoyo'

interface JugadorMinimal {
  id: string
  nombre: string
}

export interface BestBallTeamCardProps {
  equipo: {
    id: string
    nombre: string
    jugadorIds: string[]
  }
  jugadores: JugadorMinimal[]
  scores: Record<string, Record<number, number>>
  playerHcp: Record<string, number>
  /** El HCP a MOSTRAR: siempre escala 18h, aunque la vuelta sea de 9. */
  playerDisplayHcp?: Record<string, number>
  /** Los que sabemos que no tienen índice: en neto, guion. */
  sinIndice?: readonly string[]
  playerDotHcps: Record<string, number> // por isMatchPlay: hcps relativos
  modoJuego: 'gross' | 'neto'
  currentHole: number
  par: number
  strokeIndex: number
  parMap: Record<number, number>
  strokeIndexByHole: Record<number, number>
  totalHoles: number
  /** Hoyos jugados (`hoyosDeLaRonda`). */
  hoyos: readonly number[]
  onIncrement: (jugadorId: string) => void
  onDecrement: (jugadorId: string) => void
  theme: ScorerTheme
}

export function BestBallTeamCard({
  equipo,
  jugadores,
  scores,
  playerHcp,
  playerDisplayHcp,
  sinIndice = [],
  playerDotHcps,
  modoJuego,
  currentHole,
  par,
  strokeIndex,
  parMap,
  strokeIndexByHole,
  totalHoles,
  hoyos,
  onIncrement,
  onDecrement,
  theme,
}: BestBallTeamCardProps): React.ReactElement {
  const totals = calcBestBallTotals({
    equipoJugadorIds: equipo.jugadorIds,
    totalHoles,
    scores,
    modoJuego,
    playerDotHcps,
    strokeIndexByHole,
    parMap,
    hoyos,
  })
  const holeWinner = calcBestBallHole({
    equipoJugadorIds: equipo.jugadorIds,
    hole: currentHole,
    scores,
    modoJuego,
    playerDotHcps,
    strokeIndexByHole,
    roundHoles: totalHoles,
    hoyos,
  })
  // SI normalizado del hoyo actual para el dot "recibe golpe": debe coincidir con
  // la alocación real del scorer (SI 18h-impar en 9h perdía golpes).
  const siAllocCard = normalizeStrokeIndexMap(strokeIndexByHole, totalHoles, hoyos)
  const siCurrentAlloc = siAllocCard[currentHole] ?? strokeIndex
  const filas = equipo.jugadorIds.flatMap((jid) => {
    const j = jugadores.find((x) => x.id === jid)
    return j ? [j] : []
  })

  return (
    <div
      style={{
        background: theme.card,
        borderRadius: '14px',
        border: `1px solid ${theme.border}`,
        padding: `calc(${DENSIDAD_SCORER.filaPy} + 4px) 12px`,
      }}
    >
      <CabeceraDeLaPareja
        nombre={equipo.nombre} integrantes={[]} chip={null} theme={theme}
        resultado={totals.played > 0 ? totals.vsPar : null}
        etiquetaDelResultado={modoJuego === 'neto' ? 'Neto' : 'Gross'}
      />

      {filas.map((j, i) => {
        const jid = j.id
        const gross = scores[jid]?.[currentHole]
        const dotHcp = playerDotHcps[jid] ?? playerHcp[jid] ?? 0
        const strokes = modoJuego === 'neto' ? strokesRecibidosEnHoyo(dotHcp, siCurrentAlloc, totalHoles) : 0
        const net = gross != null ? gross - strokes : null
        const isWinner = holeWinner?.winnerJugadorId === jid && gross != null
        // Sólo se muestra: por eso es el de 18h, no el que reparte golpes.
        const hcp = playerDisplayHcp ? playerDisplayHcp[jid] : playerHcp[jid]

        return (
          <div
            key={jid}
            id={anclaDeTarjetaDelHoyo(jid)}
            style={{
              scrollMarginTop: '96px',
              padding: `${DENSIDAD_SCORER.filaPy} 0`,
              ...(i > 0 && { borderTop: `1px solid ${theme.border}` }),
            }}
          >
            <FilaDeAnotacion
              nombre={j.nombre}
              golpesQueRecibe={strokes}
              // Quién lleva la mejor bola del hoyo va junto a su HCP, en dorado de texto (AA en los dos temas).
              detalle={unirDetalle([
                // Sin índice: en gross nada; en neto, el guion.
                ...(sinIndice.includes(jid) ? (modoJuego === 'neto' ? [<span key="hcp">HCP <GuionSinIndice enLinea /></span>] : [])
                  : hcp !== undefined ? [<span key="hcp">HCP {formatearHandicap(hcp)}</span>] : []),
                ...(isWinner ? [<span key="mb" style={{ fontWeight: 700, color: 'var(--brand-on-bg)' }}>Mejor bola</span>] : []),
              ])}
              golpes={gross}
              sinGolpesQueAnotar={false}
              resaltado={false}
              onChange={(delta) => (delta > 0 ? onIncrement(jid) : onDecrement(jid))}
              theme={theme}
              numero={(
                <NumeroDeLaFila anotado={gross != null} bajo={modoJuego === 'neto' && net != null ? `neto ${net}` : null} reservaBajo={modoJuego === 'neto'} theme={theme}>
                  {gross ?? <ParSinAnotar par={par} />}
                </NumeroDeLaFila>
              )}
            />
          </div>
        )
      })}
    </div>
  )
}

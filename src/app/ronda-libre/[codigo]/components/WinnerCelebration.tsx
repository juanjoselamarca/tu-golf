// Cuadro ganador (rondas finalizadas, no match play).
// Dirección A "Editorial": UN héroe (ganador + score), sin tabla embebida.
// La clasificación vive UNA sola vez en la tabla de abajo (Team/IndividualLeaderboard).
import type { ReactNode } from 'react'
import { Trophy, Handshake, Flag } from '@/components/icons'
import {
  equiposEnElPrimerLugar,
  etiquetaDelResultadoDeEquipos,
  hayEmpateDeEquipos,
  juegaContraElPar,
  sinGanadorNeto,
  nombrarEquipos,
} from '@/golf/ronda-libre/resultado-de-equipos'
import { Button } from '@/components/ui/Button'
import { formatOverUnder } from '@/constants/golf'
import { scoreFgVar } from '@/lib/score-tokens'
import type { RondaLibre } from '@/types/ronda'
import { posicionesDelLeaderboard, type LeaderboardEntry } from '@/lib/ronda/leaderboard'
import { esPrimerLugar } from '@/golf/core/posiciones'
import type { TeamShareRow } from '@/lib/ronda/team-ranking'
import { formatPuntosStableford } from '@/golf/leaderboard/formato-score'

export interface WinnerCelebrationProps {
  ronda: RondaLibre
  leaderboard: LeaderboardEntry[]
  fechaDisplay: string
  onShare: () => void
  /**
   * Peso del botón compartir. `nav` cuando otra acción de la vista es la principal
   * (p. ej. "Guardar en mi historial"): DESIGN.md §5, máximo un dorado sólido por vista.
   */
  shareVariant?: 'commit' | 'nav'
  /** Ranking de equipos (best_ball/scramble/foursome). Si viene, gana un EQUIPO, no un jugador (fix 128). */
  teams?: TeamShareRow[]
}

/** Etiqueta de modalidad/formato (mismo texto que la tarjeta de info). */
function formatoLabel(ronda: RondaLibre): string {
  if (ronda.formato_juego === 'stableford') return 'Stableford'
  const modoSuffix = ronda.modo_juego === 'neto' ? 'Neto' : 'Gross'
  if (ronda.formato_juego === 'match_play') return `Match Play ${modoSuffix}`
  if (ronda.formato_juego === 'best_ball') return `Best Ball ${modoSuffix}`
  if (ronda.formato_juego === 'scramble') return `Scramble ${modoSuffix}`
  if (ronda.formato_juego === 'foursome') return `Foursome ${modoSuffix}`
  return `Stroke Play ${modoSuffix} · ${ronda.holes}h`
}

/**
 * En una ronda NETO de equipos el número grande es el neto: «Neto» va pegado al número y, con un solo ganador,
 * su gross en una línea aparte (ensayo 24-nov: «EMPATE +1» era el gross y la ronda se jugaba en neto).
 */
export function detalleNetoDeEquipos(
  ronda: Pick<RondaLibre, 'modo_juego' | 'formato_juego'>,
  ganador: Pick<TeamShareRow, 'diffGross'> & Partial<Pick<TeamShareRow, 'sinHandicap'>>,
  isTie: boolean,
): { rotulo: 'Neto' | 'Sin HCP · gross'; gross: string | null } | undefined {
  if (ronda.modo_juego !== 'neto' || ronda.formato_juego === 'stableford') return undefined
  // Equipo de club que cerró sin su hándicap (cierre forzado por el servidor): su número es el gross, no un neto.
  if (ganador.sinHandicap) return { rotulo: 'Sin HCP · gross', gross: null }
  return { rotulo: 'Neto', gross: isTie ? null : `Gross ${formatOverUnder(ganador.diffGross)}` }
}

/**
 * Héroe editorial compartido: pill formato + ícono + etiqueta + nombre serif +
 * (integrantes) + score grande + cancha·fecha + UN botón de compartir.
 * Sin tabla de posiciones embebida (vive una sola vez abajo).
 */
function HeroCard({
  ronda, etiqueta, nombre, integrantes, scoreNode, detalleDelScore, scoreColor, isTie, contraElPar = false, onShare, fechaDisplay, shareVariant,
}: {
  ronda: RondaLibre
  etiqueta: string
  nombre: string
  integrantes?: string
  scoreNode: ReactNode
  /** Qué es el número grande en una ronda neto (`detalleNetoDeEquipos`): gross y neto sin confundirse. */
  detalleDelScore?: { rotulo: string; gross: string | null }
  scoreColor: string
  isTie: boolean
  /** Un solo equipo, sin rival: bandera en vez de trofeo. */
  contraElPar?: boolean
  onShare: () => void
  fechaDisplay: string
  shareVariant: 'commit' | 'nav'
}) {
  return (
    <div style={{ marginBottom: '16px' }}>
      <div style={{
        background: 'var(--bg-surface)', borderRadius: '16px',
        border: '2px solid var(--brand)', overflow: 'hidden',
        boxShadow: '0 4px 24px rgba(196,153,42,0.15)',
      }}>
        <div style={{ height: '4px', background: 'linear-gradient(90deg, var(--brand), #d4a843, var(--brand))' }} />
        <div style={{ display: 'flex', justifyContent: 'center', padding: '14px 20px 0' }}>
          <span style={{
            padding: '4px 12px', background: 'rgba(196,153,42,0.1)', color: 'var(--brand-on-bg)',
            border: '1px solid rgba(196,153,42,0.28)', borderRadius: '999px',
            fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em',
            fontFamily: 'DM Mono, monospace', textTransform: 'uppercase',
          }}>{formatoLabel(ronda)}</span>
        </div>
        <div style={{ padding: '18px 20px 20px', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--brand-on-bg)', marginBottom: '8px' }}>
            {contraElPar ? <Flag size={34} /> : isTie ? <Handshake size={34} /> : <Trophy size={34} />}
          </div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--brand-on-bg)', textTransform: 'uppercase', letterSpacing: '2px', marginBottom: '6px' }}>
            {etiqueta}
          </div>
          <div style={{ fontFamily: '"Playfair Display", serif', fontSize: '30px', fontWeight: 700, color: 'var(--text)', lineHeight: 1.05, marginBottom: '2px' }}>
            {nombre}
          </div>
          {integrantes && (
            <div style={{ fontSize: '12px', color: 'var(--text-3)', marginBottom: '4px' }}>{integrantes}</div>
          )}
          <div style={{ fontFamily: 'DM Mono, monospace', fontSize: '40px', fontWeight: 500, color: scoreColor, lineHeight: 1.1, letterSpacing: '-0.02em' }}>
            {scoreNode}
            {detalleDelScore && (
              <span style={{ fontSize: '16px', fontWeight: 700, letterSpacing: '0.04em', marginLeft: '8px', color: 'var(--text)' }}>
                {detalleDelScore.rotulo}
              </span>
            )}
          </div>
          {detalleDelScore?.gross && (
            <div style={{ fontSize: '14px', fontWeight: 500, color: 'var(--text-2)', fontFamily: 'DM Mono, monospace', marginTop: '2px' }}>
              {detalleDelScore.gross}
            </div>
          )}
          <div style={{ fontSize: '12.5px', color: 'var(--text-3)', marginTop: '6px' }}>{ronda.course_name} · {fechaDisplay}</div>
        </div>
        <div style={{ padding: '0 20px 20px' }}>
          <Button variant={shareVariant} fullWidth onClick={onShare}>
            Compartir resultado
          </Button>
        </div>
      </div>
    </div>
  )
}

export function WinnerCelebration({ ronda, leaderboard, fechaDisplay, onShare, teams, shareVariant = 'commit' }: WinnerCelebrationProps) {
  // Fix 128: en modalidades por equipos el cuadro ganador muestra el EQUIPO ganador.
  // Un solo equipo (09-nov-2026, R4794T) juega contra el par: no le gana a nadie.
  if (teams && teams.length > 0) {
    const winnerDiff = teams[0].diff
    // Mismo criterio que la imagen para compartir (`tarjetaDeEquipos`).
    const isTie = hayEmpateDeEquipos(teams)
    const winners = equiposEnElPrimerLugar(teams)
    // Ningún equipo anotó un hoyo de la ronda: no hay resultado que coronar.
    if (winners.length === 0) return null
    // A un rival le falta el hándicap (cierre forzado): sin trofeo, «Sin ganador neto»; la tabla dice quién falta.
    const faltaUnHandicap = sinGanadorNeto(teams)
    return (
      <HeroCard
        ronda={ronda}
        etiqueta={etiquetaDelResultadoDeEquipos(teams.length, isTie, faltaUnHandicap)}
        contraElPar={juegaContraElPar(teams.length) || faltaUnHandicap}
        nombre={nombrarEquipos(winners.map(t => t.nombre))}
        integrantes={!isTie && teams[0].jugadores.length > 0 ? teams[0].jugadores.join(' · ') : undefined}
        scoreNode={formatOverUnder(winnerDiff)}
        detalleDelScore={detalleNetoDeEquipos(ronda, teams[0], isTie)}
        scoreColor={scoreFgVar(winnerDiff)}
        isTie={isTie}
        onShare={onShare}
        shareVariant={shareVariant}
        fechaDisplay={fechaDisplay}
      />
    )
  }

  const isStab = ronda.formato_juego === 'stableford'
  // Mismo lugar que la tabla y la imagen (`posicionesDelLeaderboard`). Antes comparaba el
  // vs par del 1° y el 2° del leaderboard completo: un inscrito sin hoyos (vs par 0) empataba
  // con un líder en E y el cuadro decía "Empate · Juan y Diego" con solo Juan anotado.
  const posiciones = posicionesDelLeaderboard(leaderboard, ronda.formato_juego)
  const primeros = leaderboard.filter((_, i) => esPrimerLugar(posiciones[i]))
  // Nadie anotó un hoyo: no hay resultado que coronar.
  if (primeros.length === 0) return null
  const lider = primeros[0]
  const isTie = primeros.length > 1
  const winnerScore = lider.vsPar
  const scoreColor = isStab ? 'var(--brand-on-bg)' : scoreFgVar(winnerScore)
  const nombre = isTie ? primeros.map(j => j.nombre.split(' ')[0]).join(' y ') : lider.nombre

  return (
    <HeroCard
      ronda={ronda}
      etiqueta={isTie ? 'Empate' : 'Ganador'}
      nombre={nombre}
      scoreNode={isStab ? formatPuntosStableford(lider.stablefordPts, { conUnidad: true }) : formatOverUnder(winnerScore)}
      scoreColor={scoreColor}
      isTie={isTie}
      onShare={onShare}
      shareVariant={shareVariant}
      fechaDisplay={fechaDisplay}
    />
  )
}

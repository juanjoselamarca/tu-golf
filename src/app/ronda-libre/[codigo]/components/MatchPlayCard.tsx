// Card de estado del match play en vivo (2 jugadores). Orquesta nombres + estado
// + stats + strip + tabla detallada + GWI. Verbatim del monolito.
import type { MatchResult } from '@/golf/formats/match-play'
import type { RondaLibre } from '@/types/ronda'
import { SIN_INDICE, type HcpAMostrar } from '@/lib/data/ronda-libre-live-api'
import { HcpCelda } from './HcpCelda'
import { MatchStrip } from './matchplay/MatchStrip'
import { MatchDetailTable } from './matchplay/MatchDetailTable'
import { MatchGwiPanel } from './matchplay/MatchGwiPanel'

export interface MatchPlayCardProps {
  ronda: RondaLibre
  mr: MatchResult
  /** Course handicap de SCORING (9h en rondas de 9h) — stroke math del GWI. */
  courseHcpMap: Record<string, number>
  /** HCP a mostrar bajo cada nombre (COMPLETO, 18h) (`crearHcpAMostrar`): `null` → "—", sin índice → "sin índice", nunca un 0 inventado (#511). */
  hcpAMostrar: HcpAMostrar
}

// Sin HCP a la vista (copa sin sesión: no viaja el de nadie) no se dibuja «HCP —»: el match ya muestra los golpes
// recibidos en cada hoyo (#1037).
export function MatchPlayCard({ ronda, mr, courseHcpMap, hcpAMostrar }: MatchPlayCardProps) {
  const jug = ronda.ronda_libre_jugadores
  // En neto, sin el índice de uno no hay probabilidad que mostrar: saldría de un hándicap inventado.
  const proyeccionSinIndice = ronda.modo_juego === 'neto' && jug.some(j => hcpAMostrar(j.id) === SIN_INDICE)

  return (
    <div style={{
      background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px',
      padding: '20px', marginBottom: '12px',
    }}>
      {/* Player names */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <div style={{ textAlign: 'left' }}>
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text)' }}>{jug[0].nombre}</div>
          {ronda.modo_juego === 'neto' && hcpAMostrar(jug[0].id) != null && <div style={{ fontSize: '13px', color: 'var(--text-3)' }}>HCP <HcpCelda hcp={hcpAMostrar(jug[0].id)} /></div>}
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text-3)', fontWeight: 600 }}>VS</div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text)' }}>{jug[1].nombre}</div>
          {ronda.modo_juego === 'neto' && hcpAMostrar(jug[1].id) != null && <div style={{ fontSize: '13px', color: 'var(--text-3)' }}>HCP <HcpCelda hcp={hcpAMostrar(jug[1].id)} /></div>}
        </div>
      </div>

      {/* Match state */}
      <div style={{
        textAlign: 'center', padding: '16px 0',
        background: 'var(--bg)', borderRadius: '10px', marginBottom: '12px',
      }}>
        <div style={{
          fontSize: '24px', fontWeight: 600, fontVariantNumeric: 'tabular-nums lining-nums',
          color: mr.state === 0 ? 'var(--text-3)' : 'var(--brand-on-bg)',
        }}>
          {mr.holesPlayed > 0 ? mr.display : 'All Square'}
        </div>
        {mr.isFinished && mr.winner && (
          <div style={{ fontSize: '13px', color: 'var(--status-live-fg)', fontWeight: 600, marginTop: '4px' }}>
            {jug[mr.winner === 'a' ? 0 : 1].nombre} gana
          </div>
        )}
        {!mr.isFinished && mr.holesPlayed > 0 && (
          <div style={{ fontSize: '13px', color: 'var(--text-3)', marginTop: '4px' }}>
            {mr.holesPlayed} de {ronda.holes} hoyos jugados
          </div>
        )}
        {mr.dormie && !mr.isFinished && (
          <div style={{
            display: 'inline-block', marginTop: '6px',
            fontSize: '13px', fontWeight: 600,
            color: 'var(--brand-on-bg)', background: 'rgba(196,153,42,0.1)',
            border: '1px solid rgba(196,153,42,0.3)',
            padding: '3px 12px', borderRadius: '16px',
          }}>
            Dormie
          </div>
        )}
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', textAlign: 'center', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: mr.holesWonA > mr.holesWonB ? 'var(--status-live-fg)' : 'var(--text-2)' }}>
            {mr.holesWonA}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-3)' }}>Ganados</div>
        </div>
        <div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-2)' }}>{mr.holesHalved}</div>
          <div style={{ fontSize: '13px', color: 'var(--text-3)' }}>Empates</div>
        </div>
        <div>
          <div style={{ fontSize: '20px', fontWeight: 700, color: mr.holesWonB > mr.holesWonA ? 'var(--status-live-fg)' : 'var(--text-2)' }}>
            {mr.holesWonB}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-3)' }}>Ganados</div>
        </div>
      </div>

      {mr.holesPlayed > 0 && <MatchStrip mr={mr} nombreA={jug[0].nombre} nombreB={jug[1].nombre} />}

      {mr.holesPlayed > 0 && <MatchDetailTable mr={mr} nombreA={jug[0].nombre} nombreB={jug[1].nombre} />}

      {!proyeccionSinIndice && !mr.isFinished && mr.holesPlayed >= 2 && mr.holesRemaining > 0 && (
        <MatchGwiPanel ronda={ronda} mr={mr} courseHcpMap={courseHcpMap} />
      )}
    </div>
  )
}

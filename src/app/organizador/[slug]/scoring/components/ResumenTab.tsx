// Tab "Resumen" del scorer del organizador. NO calcula golf: proyecta el board
// del motor (`useResumenBoard`) — mismo motor y mismos números que la vista
// pública del torneo. "Terminado" es `isFinishedCard` y "¿tiene datos?" es
// `hasPlayData`, los mismos porteros del podio.

import { isFinishedCard, hasPlayData } from '@/golf/leaderboard'
import { formatPuntosStableford } from '@/golf/leaderboard/formato-score'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { FONT_SIZE } from '@/lib/font-size'
import type { ResumenLider } from '@/golf/leaderboard/resumen-cards'
import type { Player } from '@/lib/golf-data'
import type { ScoringPlayer } from '@/lib/data/tournaments/scoring'
import type { UseResumenBoardReturn } from '../hooks/useResumenBoard'
import type { UseHcpEditorReturn } from '../hooks/useHcpEditor'
import { CeldaHandicapInscrito } from '../../components/CeldaHandicapInscrito'

interface ResumenTabProps {
  board: UseResumenBoardReturn
  roster: ScoringPlayer[]
  hcpEditor: UseHcpEditorReturn
  /** `tournaments.hcp_calc_mode`: rótulo y formato del hándicap inscrito. */
  hcpCalcMode: string | null | undefined
  /**
   * Torneo por grupos: los golpes viven en la tarjeta de cada grupo y este board (desde `hole_scores`) quedaría en
   * cero. Se muestran solo los jugadores con su hándicap editable y el resultado se mira en el leaderboard (LB-12).
   */
  porGrupos?: { slug: string } | null
}

/** "Mejor Gross" cuando terminó · "Mejor Gross · en curso" mientras se juega. */
function liderLabel(base: string, l: ResumenLider | null): string {
  return l?.enCurso ? `${base} · en curso` : base
}

/** Golpes (o puntos en un Stableford). Con el torneo a medias va el thru al lado: sin él el número miente. */
function liderValue(l: ResumenLider | null): string {
  if (!l) return '--'
  const valor = l.esPuntos ? formatPuntosStableford(l.score, { conUnidad: true }) : String(l.score)
  return l.enCurso ? `${valor} (${l.thru})` : valor
}

function liderSub(l: ResumenLider | null): string {
  return l?.name?.split(' ')[0] || ''
}

const CARD_STYLE: React.CSSProperties = {
  background: 'var(--card-bg)',
  border: '1px solid var(--surface-border)',
  borderRadius: '12px',
  padding: '16px',
  textAlign: 'center',
}

function estadoDe(row: Player): { label: string; done: boolean } {
  if (isFinishedCard(row)) return { label: 'Completo', done: true }
  if (hasPlayData({ holesPlayed: row.holes })) return { label: 'En juego', done: false }
  return { label: 'Sin iniciar', done: false }
}

export function ResumenTab({ board, roster, hcpEditor, hcpCalcMode, porGrupos = null }: ResumenTabProps) {
  const presentacionHcp = presentacionHandicapInscrito(hcpCalcMode)
  const { cards, rows, loading, error, reload } = board

  if (error) {
    return (
      <div style={{ ...CARD_STYLE, padding: '32px' }}>
        <div style={{ color: 'var(--text)', marginBottom: '12px' }}>No pudimos cargar el resumen.</div>
        <button
          onClick={reload}
          style={{ background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '8px 20px', minHeight: '44px', borderRadius: '8px', fontSize: FONT_SIZE.small, cursor: 'pointer' }}
        >
          Reintentar
        </button>
      </div>
    )
  }

  if (loading && !cards) {
    return <div style={{ ...CARD_STYLE, padding: '32px', color: 'var(--text-2)' }}>Cargando resumen...</div>
  }

  const statCards = cards && !porGrupos
    ? [
        // Con el torneo a medias se muestra el líder PARCIAL, rotulado y con su
        // thru: sin el "en curso" un 68 thru 12 se lee como un resultado, y sin
        // el thru no es comparable con un 68 thru 18.
        { label: 'Jugadores', value: `${cards.conScore}/${cards.totalJugadores}`, sub: `${cards.completos} completos` },
        { label: liderLabel('Mejor Gross', cards.mejorGross), value: liderValue(cards.mejorGross), sub: liderSub(cards.mejorGross) },
        { label: liderLabel('Mejor Neto', cards.mejorNeto), value: liderValue(cards.mejorNeto), sub: liderSub(cards.mejorNeto) },
      ]
    : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {porGrupos && (
        <div style={{ ...CARD_STYLE, textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {/* Sin link propio: el acceso al leaderboard es uno, «Leaderboard ↗» de la cabecera (LB-31). */}
          <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>Los resultados se ven en el leaderboard del torneo.</span>
        </div>
      )}
      {/* Stats cards — números del MISMO motor que el board público */}
      {/* Un solo bloque: tres filas en el teléfono, tres columnas desde 940 px (el flex-basis pasa de golpe de una a tres). */}
      {statCards.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1px', background: 'var(--surface-border)', backgroundClip: 'padding-box', border: '1px solid var(--surface-border)', borderRadius: '12px', overflow: 'hidden' }}>
          {statCards.map((c) => (
            <div key={c.label} style={{ flex: '1 1 calc((940px - 100%) * 999)', background: 'var(--card-bg)', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: FONT_SIZE.small, fontWeight: 500, color: 'var(--text)' }}>{c.label}</div>
                {c.sub && <div style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginTop: '2px' }}>{c.sub}</div>}
              </div>
              <div className="num" style={{ fontSize: FONT_SIZE.stat, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap' }}>{c.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Tabla de jugadores (orden del ranking del board) con handicap editable */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--surface-border)' }}>
          <span style={{ fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>Jugadores</span>
          <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginLeft: '8px' }}>Toca el {presentacionHcp.enFrase} para editar</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="num" style={{ width: '100%', borderCollapse: 'collapse', fontSize: FONT_SIZE.small }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--surface-border)' }}>
                {(porGrupos ? ['Jugador', presentacionHcp.rotulo] : ['Jugador', presentacionHcp.rotulo, 'Gross', 'Neto', 'Pts']).map((h) => (
                  <th key={h} style={{ color: 'var(--text-2)', fontWeight: 600, fontSize: FONT_SIZE.caption, padding: h === 'Jugador' ? '10px 4px 10px 16px' : h === 'Pts' ? '10px 12px 10px 4px' : '10px 4px', textAlign: h === 'Jugador' ? 'left' : 'center' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const rosterPlayer = roster.find((p) => p.id === row.id)
                const played = hasPlayData({ holesPlayed: row.holes })
                const estado = estadoDe(row)
                return (
                  <tr key={row.id ?? row.name} style={{ borderBottom: '1px solid var(--surface-soft)' }}>
                    <td style={{ padding: '10px 4px 10px 16px', color: 'var(--text)', fontWeight: 500, overflowWrap: 'anywhere' }}>
                      {row.name}
                      {/* El estado va bajo el nombre: como sexta columna quedaba cortado a 390 px. */}
                      {!porGrupos && (
                        <div style={{ fontSize: FONT_SIZE.caption, fontWeight: 400, marginTop: '2px', color: estado.done ? 'var(--status-live-fg)' : 'var(--text-2)' }}>
                          {estado.label}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '10px 4px', textAlign: 'center' }}>
                      {row.id ? (
                        <CeldaHandicapInscrito
                          playerId={row.id}
                          nombre={row.name}
                          inscrito={rosterPlayer?.handicap_at_registration ?? null}
                          respaldo={row.hcpDisplay != null ? presentacionHcp.formatear(row.hcpDisplay) : '--'}
                          editor={hcpEditor}
                          hcpCalcMode={hcpCalcMode}
                        />
                      ) : row.hcpDisplay != null ? presentacionHcp.formatear(row.hcpDisplay) : '--'}
                    </td>
                    {!porGrupos && (<>
                    <td style={{ padding: '10px 4px', textAlign: 'center', color: 'var(--text)', fontWeight: 600 }}>
                      {played ? row.grossTotal ?? '--' : '--'}
                    </td>
                    <td style={{ padding: '10px 4px', textAlign: 'center', color: 'var(--text)' }}>
                      {played ? row.netTotal ?? '--' : '--'}
                    </td>
                    <td style={{ padding: '10px 12px 10px 4px', textAlign: 'center', color: 'var(--text)' }}>
                      {played && row.stablefordTotal ? row.stablefordTotal : '--'}
                    </td>
                    </>)}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

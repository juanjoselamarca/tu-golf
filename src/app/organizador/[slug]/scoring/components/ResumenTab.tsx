// Tab "Resumen" del scorer del organizador. NO calcula golf: proyecta el board
// del motor (`useResumenBoard`) — mismo motor y mismos números que la vista
// pública del torneo. "Terminado" es `isFinishedCard` y "¿tiene datos?" es
// `hasPlayData`, los mismos porteros del podio.

import { isFinishedCard, hasPlayData } from '@/golf/leaderboard'
import { modoDeJuego } from '@/golf/core/rules'
import { formatPuntosStableford } from '@/golf/leaderboard/formato-score'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import type { ResumenLider } from '@/golf/leaderboard/resumen-cards'
import type { Player } from '@/lib/golf-data'
import type { ScoringPlayer } from '@/lib/data/tournaments/scoring'
import type { UseResumenBoardReturn } from '../hooks/useResumenBoard'
import type { UseHcpEditorReturn } from '../hooks/useHcpEditor'
import { NotaDelDesempate } from '@/components/torneo/NotaDelDesempate'
import { CeldaHandicapInscrito } from '../../components/CeldaHandicapInscrito'

interface ResumenTabProps {
  board: UseResumenBoardReturn
  roster: ScoringPlayer[]
  hcpEditor: UseHcpEditorReturn
  /** `tournaments.hcp_calc_mode`: rótulo y formato del hándicap inscrito. */
  hcpCalcMode: string | null | undefined
  /** `tournaments.modo_juego`: «Falta índice» solo se pide en neto. */
  modoJuego: string | null | undefined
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
  if (l.score == null) return 'Empate'
  const valor = l.esPuntos ? formatPuntosStableford(l.score, { conUnidad: true }) : String(l.score)
  return l.enCurso ? `${valor} (${l.thru})` : valor
}

/** «Ana» · «Ana y Zoe» · «Empatan 3» («3 jugadores» si arriba ya dice «Empate»). Con el mismo nombre de pila van los nombres completos. */
function liderSub(l: ResumenLider | null): string {
  if (!l) return ''
  if (l.nombres.length > 2) return l.score == null ? `${l.nombres.length} jugadores` : `Empatan ${l.nombres.length}`
  const cortos = l.nombres.map((n) => n.split(' ')[0])
  return (new Set(cortos).size === cortos.length ? cortos : l.nombres).join(' y ')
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

export function ResumenTab({ board, roster, hcpEditor, hcpCalcMode, modoJuego, porGrupos = null }: ResumenTabProps) {
  const presentacionHcp = presentacionHandicapInscrito(hcpCalcMode)
  const { cards, rows, loading, error, reload } = board

  if (error) {
    return (
      <div style={{ ...CARD_STYLE, padding: '32px' }}>
        <div style={{ color: 'var(--text)', marginBottom: '12px' }}>No pudimos cargar el resumen.</div>
        <button
          onClick={reload}
          style={{ background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '8px 20px', borderRadius: '8px', fontSize: '13px', cursor: 'pointer' }}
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px' }}>
        {statCards.map((c) => (
          <div key={c.label} style={CARD_STYLE}>
            <div style={{ fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{c.label}</div>
            <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text)', fontFamily: '"Playfair Display", serif' }}>{c.value}</div>
            {c.sub && <div style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '4px' }}>{c.sub}</div>}
          </div>
        ))}
      </div>

      {/* Tabla de jugadores (orden del ranking del board) con handicap editable */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--surface-border)' }}>
          <span style={{ fontFamily: '"Playfair Display", serif', fontSize: '16px', color: 'var(--text)' }}>Jugadores</span>
          <span style={{ fontSize: '12px', color: 'var(--text-2)', marginLeft: '8px' }}>Toca el {presentacionHcp.enFrase} para editar</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--surface-border)' }}>
                {(porGrupos ? ['Jugador', presentacionHcp.rotulo] : ['Jugador', presentacionHcp.rotulo, 'Gross', 'Neto', 'Pts', 'Estado']).map((h) => (
                  <th key={h} style={{ color: 'var(--text-2)', fontWeight: 600, fontSize: '12px', letterSpacing: '0.05em', padding: '10px 12px', textAlign: h === 'Jugador' ? 'left' : 'center' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const rosterPlayer = roster.find((p) => p.id === row.id)
                const played = hasPlayData({ holesPlayed: row.holes })
                const estado = estadoDe(row)
                const falta = row.sinIndice === true && modoDeJuego(modoJuego) === 'neto'
                return (
                  <tr key={row.id ?? row.name} style={{ borderBottom: '1px solid var(--surface-soft)' }}>
                    <td style={{ padding: '10px 12px', color: 'var(--text)', fontWeight: 500 }}>{row.name}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      {/* Sin su fila del roster (recién inscrito) no se sabe qué hay guardado: no se edita a ciegas. */}
                      {row.id && rosterPlayer ? (
                        <CeldaHandicapInscrito
                          playerId={row.id}
                          nombre={row.name}
                          inscrito={rosterPlayer.handicap_at_registration ?? null}
                          respaldo={falta ? `Falta ${presentacionHcp.enFrase}` : undefined}
                          falta={falta}
                          editor={hcpEditor}
                          hcpCalcMode={hcpCalcMode}
                        />
                      ) : '--'}
                    </td>
                    {!porGrupos && (<>
                    <td style={{ padding: '10px 12px', textAlign: 'center', color: 'var(--text)', fontWeight: 600 }}>
                      {played ? row.grossTotal ?? '--' : '--'}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center', color: 'var(--text)' }}>
                      {played ? row.netTotal ?? '--' : '--'}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center', color: 'var(--text)' }}>
                      {played && row.stablefordTotal ? row.stablefordTotal : '--'}
                    </td>
                    <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                      <span style={{
                        fontSize: '12px',
                        padding: '3px 8px',
                        borderRadius: '12px',
                        background: estado.done ? 'var(--status-live-bg)' : 'var(--surface-soft)',
                        color: estado.done ? 'var(--status-live-fg)' : 'var(--text-2)',
                        border: `1px solid ${estado.done ? 'rgba(22,163,74,0.3)' : 'var(--surface-border)'}`,
                      }}>
                        {estado.label}
                      </span>
                    </td>
                    </>)}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {!porGrupos && <NotaDelDesempate texto={board.notaDesempate} />}
      </div>
    </div>
  )
}

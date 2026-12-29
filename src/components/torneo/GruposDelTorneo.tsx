'use client'
// Pestaña "Grupos" del board de torneo: cada grupo de salida con su estado y
// el score de sus jugadores, más los que no tienen grupo. Salió de TournamentTabs.
import { useMemo } from 'react'
import { nombreDelJugador, type Player } from '@/lib/golf-data'
import { hasPlayData, totalEnPuntos } from '@/golf/leaderboard/board-rules'
import { formatScoreDelRanking } from '@/golf/leaderboard/formato-score'
import type { GroupData } from '@/components/TournamentTabs'
import { T, hcpAMostrar, scoreColor, thruLabel } from './tablero-torneo'
import { EtiquetaGross } from './EtiquetaGross'
import { formatearHandicap } from '@/golf/handicap-index-range'

/* ── Estado del grupo ─────────────────────────────────────── */
// Un punto dibujado (no emoji: a 10 px no se distinguía y cada sistema lo pinta distinto) y el estado escrito al lado:
// el color solo no dice nada al sol ni a quien no distingue verde de oro (WCAG 1.4.1). Un grupo vacío no lleva estado:
// su cuerpo ya dice «Sin jugadores».
function estadoDelGrupo(groupPlayers: Player[]): { color: string; texto: string } | null {
  if (groupPlayers.length === 0) return null
  if (groupPlayers.every(p => p.status === 'F')) return { color: T.green, texto: 'Terminó' }
  if (groupPlayers.some(p => hasPlayData({ holesPlayed: p.holes }))) return { color: T.gold, texto: 'En juego' }
  return { color: T.faint, texto: 'Sin empezar' }
}

export function GruposDelTorneo({ groups, players, playerIdToIndex, totalHoyos, esPuntos }: {
  groups: GroupData[]
  players: Player[]
  playerIdToIndex: Record<string, number>
  totalHoyos: number
  /** `p.total` son puntos (ranking por puntos): se escriben sin signo. */
  esPuntos: boolean
}) {
  // Build map: playerId → Player
  const playerByDbId = useMemo(() => {
    const map = new Map<string, Player>()
    Object.entries(playerIdToIndex).forEach(([dbId, idx]) => {
      if (players[idx]) map.set(dbId, players[idx])
    })
    return map
  }, [players, playerIdToIndex])

  // Find unassigned players
  const unassignedPlayers = useMemo(() => {
    const assignedIds = new Set(groups.flatMap(g => g.playerIds))
    return Object.entries(playerIdToIndex)
      .filter(([dbId]) => !assignedIds.has(dbId))
      .map(([, idx]) => players[idx])
      .filter(Boolean)
  }, [groups, playerIdToIndex, players])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {groups.map(group => {
        const groupPlayers = group.playerIds
          .map(pid => playerByDbId.get(pid))
          .filter(Boolean) as Player[]
        const status = estadoDelGrupo(groupPlayers)

        return (
          <div
            key={group.id}
            style={{
              background: T.card,
              border: `1px solid ${T.border}`,
              borderRadius: '12px',
              overflow: 'hidden',
            }}
          >
            {/* Group header — tee time · name · dot */}
            <div style={{
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              borderBottom: groupPlayers.length > 0 ? `1px solid ${T.border}` : 'none',
            }}>
              {group.teeTime && (
                <span style={{
                  fontFamily: '"DM Mono", monospace',
                  fontSize: '13px',
                  fontWeight: 600,
                  color: T.gold,
                }}>
                  {group.teeTime}
                </span>
              )}
              <span style={{
                fontFamily: '"DM Sans", system-ui, sans-serif',
                fontSize: '14px',
                fontWeight: 600,
                color: T.ivory,
                flex: 1,
              }}>
                {group.name}
              </span>
              {status && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: T.muted, whiteSpace: 'nowrap' }}>
                  <span aria-hidden style={{ width: '8px', height: '8px', borderRadius: '50%', background: status.color }} />
                  {status.texto}
                </span>
              )}
            </div>

            {/* Player rows — compact, no column headers */}
            {groupPlayers.length > 0 ? (
              <div>
                {groupPlayers.map((p, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 16px',
                      background: idx % 2 === 1 ? T.rowAlt : 'transparent',
                    }}
                  >
                    {/* Name (HCP) */}
                    <span style={{
                      fontFamily: '"DM Sans", system-ui, sans-serif',
                      fontSize: '14px',
                      fontWeight: 500,
                      color: T.ivory,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      flex: 1,
                      minWidth: 0,
                    }}>
                      {nombreDelJugador(p)}
                      {hcpAMostrar(p) != null && <span style={{ color: T.muted, fontWeight: 400 }}> ({formatearHandicap(hcpAMostrar(p))})</span>}
                    </span>

                    {/* Score + THRU */}
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexShrink: 0, marginLeft: '12px' }}>
                      <span style={{
                        fontFamily: '"DM Mono", monospace',
                        fontSize: '16px',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        color: hasPlayData({ holesPlayed: p.holes }) ? scoreColor(p.total, totalEnPuntos(p, esPuntos)) : T.faint,
                        lineHeight: 1,
                      }}>
                        {hasPlayData({ holesPlayed: p.holes }) ? formatScoreDelRanking(p.total, totalEnPuntos(p, esPuntos)) : '-'}
                      </span>
                      <EtiquetaGross p={p} />
                      <span style={{
                        fontFamily: '"DM Mono", monospace',
                        fontSize: '13px',
                        color: p.status === 'F' ? T.green : T.muted,
                        fontWeight: p.status === 'F' ? 600 : 400,
                        minWidth: '16px',
                        textAlign: 'right',
                      }}>
                        {thruLabel(p, totalHoyos)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{
                padding: '16px',
                textAlign: 'center',
                color: T.faint,
                fontSize: '13px',
              }}>
                Sin jugadores
              </div>
            )}
          </div>
        )
      })}

      {/* Unassigned players */}
      {unassignedPlayers.length > 0 && (
        <div style={{ marginTop: '4px' }}>
          <div style={{
            fontFamily: '"DM Sans", system-ui, sans-serif',
            fontSize: '13px',
            fontWeight: 500,
            color: T.faint,
            marginBottom: '8px',
            paddingLeft: '4px',
          }}>
            Sin grupo asignado
          </div>
          {unassignedPlayers.map((p, idx) => (
            <div
              key={idx}
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '6px 4px',
                gap: '8px',
              }}
            >
              <span style={{
                fontFamily: '"DM Sans", system-ui, sans-serif',
                fontSize: '13px',
                color: T.muted,
              }}>
                {nombreDelJugador(p)}
                {hcpAMostrar(p) != null && <span style={{ color: T.faint }}> ({formatearHandicap(hcpAMostrar(p))})</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

'use client'

import { useMemo, useState } from 'react'
import { Users } from '@/components/icons'
import { inputStyle } from '../styles'
import type { Category, Player, TournamentGroup } from '../types'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { inscritoAprobado, torneoAdmiteCambiosDeInscritos } from '@/golf/tournament-status'
import { CeldaHandicapInscrito } from '../../components/CeldaHandicapInscrito'
import type { UseHcpEditorReturn } from '../../scoring/hooks/useHcpEditor'

type StatusFilter = 'all' | 'approved' | 'withdrawn' | 'disqualified'

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'approved', label: 'Aprobados' },
  { value: 'withdrawn', label: 'WD' },
  { value: 'disqualified', label: 'DQ' },
]

interface Props {
  players: Player[]
  groups: TournamentGroup[]
  tournamentStatus: string
  /** `tournaments.hcp_calc_mode`: decide si lo inscrito es índice o hándicap. */
  hcpCalcMode: string | null | undefined
  /** Editor del hándicap inscrito: el organizador lo corrige acá mismo, también antes de iniciar (LB Open). */
  hcpEditor: UseHcpEditorReturn
  getPlayerGroupId: (playerId: string) => string
  /** Con los grupos fijos (`notaDeGruposFijos`), por qué el grupo de cada jugador ya no se cambia: se
   *  muestra como texto, no como select (#810). `null` = todavía se rearman. */
  notaGruposFijos: string | null
  onAssignPlayer: (playerId: string, groupId: string) => void
  /** Categorías del torneo. Con 2 o más (en una copa son los lados), la categoría de cada jugador se cambia acá. */
  categories: Category[]
  onAssignCategory: (player: Player, categoryId: string | null) => void
  /** Inscritos cuya categoría se está guardando (cada uno se bloquea solo). */
  guardandoCategoriaIds: ReadonlySet<string>
  onWithdraw: (playerId: string) => void
  onDisqualify: (playerId: string) => void
}

/** Rótulo de la celda en teléfono, donde la fila es una ficha y no hay encabezados a la vista. */
function RotuloMovil({ children }: { children: string }) {
  return <span aria-hidden className="block sm:hidden" style={{ fontSize: '12px', color: 'var(--text-2)', fontFamily: 'var(--font-dm-sans), sans-serif', fontWeight: 500, marginBottom: '4px' }}>{children}</span>
}

/** Tabla de jugadores inscritos: hándicap inscrito, categoría, selector de
 *  grupo, acciones WD/DQ.
 *
 *  Una sola columna de hándicap: `handicap_at_registration`, lo mismo que usan
 *  el leaderboard (`build-from-legacy`) y la puntuación (`handicapInscrito`).
 *  Antes había dos ("Índice" del perfil y "Course HCP"), pero la segunda era el
 *  índice inscrito con otro nombre: el organizador veía "Course HCP 8.5" y la
 *  página pública "HCP 9" (el hándicap de cancha real). En un torneo WHS lo
 *  inscrito es el índice; en uno 'raw' (viejo), un hándicap ya convertido. */
export function PlayersTable({
  players, groups, tournamentStatus, hcpCalcMode, hcpEditor,
  getPlayerGroupId, notaGruposFijos, onAssignPlayer, categories, onAssignCategory, guardandoCategoriaIds,
  onWithdraw, onDisqualify,
}: Props) {
  // Con el torneo cerrado la categoría es texto: la copa lee el lado en vivo (la ruta también lo rechaza).
  const admiteCambios = torneoAdmiteCambiosDeInscritos(tournamentStatus)
  const eligeCategoria = categories.length >= 2 && admiteCambios
  const { rotulo: rotuloColumna, formatear } = presentacionHandicapInscrito(hcpCalcMode)
  const [loadingPlayerId, setLoadingPlayerId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const filteredPlayers = useMemo(() => {
    let result = players
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter((p) => {
        const name = (p.profiles?.name ?? p.player_name ?? '').toLowerCase()
        return name.includes(q)
      })
    }
    if (statusFilter !== 'all') {
      result = result.filter((p) => p.status === statusFilter)
    }
    return result
  }, [players, searchQuery, statusFilter])

  // Filtrar puede desmontar la casilla abierta: se guarda como al salir de ella (en el iPhone el blur puede no llegar).
  const cerrarEdicion = () => { if (hcpEditor.editingId !== null) hcpEditor.salir(hcpEditor.editingId) }

  const handleWithdraw = async (playerId: string) => {
    setLoadingPlayerId(playerId)
    try {
      await onWithdraw(playerId)
    } finally {
      setLoadingPlayerId(null)
    }
  }

  const handleDisqualify = async (playerId: string) => {
    setLoadingPlayerId(playerId)
    try {
      await onDisqualify(playerId)
    } finally {
      setLoadingPlayerId(null)
    }
  }
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: '16px',
        boxShadow: 'var(--shadow-card)',
        overflow: 'hidden',
      }}
    >
      <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)' }}>
        <h2 style={{ fontFamily: '"Playfair Display", serif', fontSize: '20px', color: 'var(--text)', margin: '0 0 12px' }}>
          Jugadores inscritos ({players.length})
        </h2>

        {players.length > 0 && (
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            {/* Buscador */}
            <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: '320px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
                <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => { cerrarEdicion(); setSearchQuery(e.target.value) }}
                placeholder="Buscar jugador..."
                style={{ ...inputStyle, paddingLeft: '32px', fontSize: '13px', width: '100%', boxSizing: 'border-box' as const }}
              />
            </div>

            {/* Filtros de status */}
            <div style={{ display: 'flex', gap: '6px' }}>
              {STATUS_FILTERS.map((f) => {
                const active = statusFilter === f.value
                return (
                  <button
                    key={f.value}
                    onClick={() => { cerrarEdicion(); setStatusFilter(f.value) }}
                    style={{
                      padding: '5px 12px', borderRadius: '16px', fontSize: '12px', fontWeight: 500,
                      border: active ? '1px solid var(--brand)' : '1px solid var(--border)',
                      background: active ? 'rgba(196,153,42,0.12)' : 'transparent',
                      color: active ? 'var(--brand-on-bg)' : 'var(--text-2)',
                      cursor: 'pointer', transition: 'all 150ms',
                    }}
                  >
                    {f.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {players.length === 0 ? (
        <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-2)' }}>
          <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'center' }}><Users size={40} strokeWidth={1.5} /></div>
          <div style={{ fontSize: '16px', marginBottom: '6px', color: 'var(--text)' }}>Sin jugadores aún</div>
          <div style={{ fontSize: '13px' }}>Busca y añade jugadores usando el formulario de arriba.</div>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          {notaGruposFijos && groups.length > 0 && (
            <p style={{ margin: 0, padding: '10px 16px', fontSize: '13px', color: 'var(--text-2)' }}>
              {notaGruposFijos}
            </p>
          )}
          {/* En teléfono cada inscrito es una ficha: con seis columnas, el grupo (lo que más se toca) quedaba fuera de
              pantalla. Los roles explícitos conservan la tabla para el lector de pantalla con `display` cambiado. */}
          <table role="table" className="block sm:table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
              <tr role="row" style={{ borderBottom: '1px solid var(--border)' }}>
                {['#', 'Nombre', rotuloColumna, 'Categoría', 'Grupo', ''].map((h) => (
                  <th key={h} role="columnheader" style={{ padding: '10px 16px', textAlign: 'left', fontSize: '12px', color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block sm:table-row-group">
              {filteredPlayers.length === 0 && (
                <tr role="row" className="block sm:table-row">
                  <td role="cell" className="block sm:table-cell" colSpan={6} style={{ padding: '24px 16px', textAlign: 'center', color: 'var(--text-2)', fontSize: '14px' }}>
                    No se encontraron jugadores{searchQuery ? ` con "${searchQuery}"` : ''}
                  </td>
                </tr>
              )}
              {filteredPlayers.map((p, i) => (
                <tr
                  key={p.id}
                  role="row"
                  className="grid grid-cols-2 items-end py-2 sm:table-row"
                  style={{ borderBottom: '1px solid var(--border)', transition: 'background 150ms' }}
                  onMouseEnter={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = 'rgba(var(--text-2-rgb), 0.04)')}
                  onMouseLeave={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = 'transparent')}
                >
                  <td role="cell" className="sr-only sm:not-sr-only sm:table-cell sm:!px-4 sm:!py-3" style={{ color: 'var(--text-2)', fontSize: '14px' }}>{i + 1}</td>
                  <td role="cell" className="col-span-2 px-4 pb-1 pt-2 text-base sm:py-3 sm:text-sm" style={{ color: 'var(--text)', fontWeight: 500 }}>
                    {p.profiles?.name ?? p.player_name ?? '—'}
                    {p.status === 'withdrawn' && (
                      <span style={{ marginLeft: '8px', fontSize: '12px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(148,168,192,0.15)', color: 'var(--text-2)', letterSpacing: '0.05em' }}>WD</span>
                    )}
                    {p.status === 'disqualified' && (
                      <span style={{ marginLeft: '8px', fontSize: '12px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'var(--error-bg)', color: 'var(--error-fg)', letterSpacing: '0.05em' }}>DQ</span>
                    )}
                  </td>
                  <td role="cell" className="px-4 py-2 sm:py-3" style={{ color: 'var(--brand-on-bg)', fontSize: '14px', fontWeight: 600, fontFamily: '"DM Mono", monospace' }}>
                    <RotuloMovil>{rotuloColumna}</RotuloMovil>
                    {/* Retirado o descalificado: texto. En bola compartida, corregirlo movería el hándicap del equipo. */}
                    {admiteCambios && inscritoAprobado(p.status) ? (
                      <CeldaHandicapInscrito
                        playerId={p.id}
                        nombre={p.profiles?.name ?? p.player_name ?? 'jugador'}
                        inscrito={p.handicap_at_registration}
                        editor={hcpEditor}
                        hcpCalcMode={hcpCalcMode}
                      />
                    ) : p.handicap_at_registration != null ? formatear(p.handicap_at_registration) : '—'}
                  </td>
                  <td role="cell" className="px-4 py-2 sm:py-3" style={{ color: 'var(--text-2)', fontSize: '13px' }}>
                    <RotuloMovil>Categoría</RotuloMovil>
                    {eligeCategoria ? (
                      <select
                        aria-label={`Categoría de ${p.profiles?.name ?? p.player_name ?? 'jugador'}`}
                        className="min-w-0 sm:min-w-[120px]"
                        value={p.category_id ?? ''}
                        disabled={guardandoCategoriaIds.has(p.id)}
                        aria-busy={guardandoCategoriaIds.has(p.id)}
                        onChange={(e) => onAssignCategory(p, e.target.value || null)}
                        style={{
                          ...inputStyle, padding: '6px 8px', width: '100%', minHeight: '44px',
                          ...(guardandoCategoriaIds.has(p.id) ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
                        }}
                      >
                        <option value="">Sin categoría</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    ) : (p.categories?.name || '—')}
                  </td>
                  <td role="cell" className="px-4 py-2 sm:py-3">
                    <RotuloMovil>Grupo</RotuloMovil>
                    {groups.length > 0 && notaGruposFijos ? (
                      // Grupos fijos: el nombre como texto pleno (legible al sol), no un select apagado.
                      <span style={{ color: 'var(--text)', fontSize: '14px', fontWeight: 500 }}>
                        {groups.find((g) => g.id === getPlayerGroupId(p.id))?.name ?? 'Sin grupo'}
                      </span>
                    ) : groups.length > 0 ? (
                      <select
                        aria-label={`Grupo de ${p.profiles?.name ?? p.player_name ?? 'jugador'}`}
                        className="min-w-0 sm:min-w-[120px]"
                        value={getPlayerGroupId(p.id)}
                        onChange={(e) => onAssignPlayer(p.id, e.target.value)}
                        style={{ ...inputStyle, padding: '6px 8px', width: '100%', minHeight: '44px' }}
                      >
                        <option value="">Sin grupo</option>
                        {groups.map((g) => (
                          <option key={g.id} value={g.id}>{g.name}</option>
                        ))}
                      </select>
                    ) : (
                      <span style={{ color: 'var(--text-2)', fontSize: '12px' }}>—</span>
                    )}
                  </td>
                  <td role="cell" className="flex justify-end gap-1.5 px-4 py-2 sm:py-3">
                    {tournamentStatus !== 'closed' && p.status !== 'withdrawn' && p.status !== 'disqualified' && (
                      <>
                        <button
                          onClick={() => handleWithdraw(p.id)}
                          disabled={loadingPlayerId === p.id}
                          title="Retirar (WD)"
                          aria-label="Retirar jugador"
                          style={{
                            background: 'rgba(148,168,192,0.12)', border: '1px solid rgba(148,168,192,0.3)',
                            color: 'var(--text-2)', borderRadius: '6px', padding: '8px 12px',
                            fontSize: '12px', fontWeight: 600, minHeight: '44px',
                            cursor: loadingPlayerId === p.id ? 'not-allowed' : 'pointer',
                            opacity: loadingPlayerId === p.id ? 0.5 : 1,
                            transition: 'opacity 150ms',
                          }}
                        >
                          WD
                        </button>
                        {tournamentStatus === 'in_progress' && (
                          <button
                            onClick={() => handleDisqualify(p.id)}
                            disabled={loadingPlayerId === p.id}
                            title="Descalificar (DQ)"
                            aria-label="Descalificar jugador"
                            style={{
                              background: 'var(--error-bg)', border: '1px solid var(--error-border)',
                              color: 'var(--error-fg)', borderRadius: '6px', padding: '8px 12px',
                              fontSize: '12px', fontWeight: 600, minHeight: '44px',
                              cursor: loadingPlayerId === p.id ? 'not-allowed' : 'pointer',
                              opacity: loadingPlayerId === p.id ? 0.5 : 1,
                              transition: 'opacity 150ms',
                            }}
                          >
                            DQ
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

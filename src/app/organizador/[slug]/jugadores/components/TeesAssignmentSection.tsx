'use client'
// components/TeesAssignmentSection.tsx
//
// Feature bug #6 inbox 25-may: el admin asigna tee por jugador.
// Visible sólo cuando alguna ronda usa mode='manual' (decisión del orquestador).
//
// Light mode (surface operativa per DESIGN.md §2).
// Patrón visual auditado contra The Grint + V-Par + Apple Settings.

import { Avatar } from '@/components/ui/Avatar'
import { ChevronDown, Loader2, Users } from '@/components/icons'
import { playerGenderOf, resolvePlayerTee, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'
import { etiquetaDelTee } from '@/golf/courses/gender-variant'
import { inscritoAprobado } from '@/golf/tournament-status'
import type { PlayerRow } from '@/lib/data/tournaments/players'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'

// Mapa nombre tee → color hex (no canónicamente exportado del módulo de colors —
// estos son los colores estándar de tees chilenos. Si no matchea cae a neutro gris).
const TEE_HEX: Record<string, string> = {
  azul:     '#1a4fd6',
  azules:   '#1a4fd6',
  blanco:   '#9ca3af',
  blancas:  '#9ca3af',
  rojo:     '#dc2626',
  rojas:    '#dc2626',
  negro:    '#0f172a',
  negras:   '#0f172a',
  dorado:   '#c4992a',
  amarillo: '#eab308',
  amarillas:'#eab308',
  verde:    '#16a34a',
}

function colorOf(nombre: string | null | undefined): string {
  if (!nombre) return '#6b7280'
  return TEE_HEX[nombre.toLowerCase()] ?? '#6b7280'
}

/** Nombre a mostrar: el del perfil, o el del invitado sin cuenta. */
function nombreDe(p: PlayerRow): string | null {
  return p.profiles?.name || p.player_name || null
}

export interface TeesAssignmentSectionProps {
  players: PlayerRow[]
  courseTees: CourseTeeRow[]
  tournamentTeesGlobal: string | null
  loading: Set<string>
  errors: Map<string, string>
  onAssign: (playerId: string, teeId: string | null) => void
  /** `tournaments.hcp_calc_mode`: el número se muestra como en la tabla de jugadores. */
  hcpCalcMode: string | null | undefined
}

export function TeesAssignmentSection({
  players,
  courseTees,
  tournamentTeesGlobal,
  loading,
  errors,
  onAssign,
  hcpCalcMode,
}: TeesAssignmentSectionProps) {
  // El mismo número que la tabla de jugadores (el inscrito, el que puntúa), no el
  // índice de hoy del perfil: antes el panel mostraba dos números distintos.
  const { formatear: formatearHcp } = presentacionHandicapInscrito(hcpCalcMode)
  if (courseTees.length === 0) {
    return (
      <section style={sectionStyle}>
        <h3 style={captionStyle}>Asignación de tees</h3>
        <p style={emptyStyle}>
          Esta cancha aún no tiene tees cargados. Contacta al admin de canchas o
          ejecuta la sincronización FedeGolf.
        </p>
      </section>
    )
  }

  if (players.length === 0) {
    return (
      <section style={sectionStyle}>
        <h3 style={captionStyle}>Asignación de tees</h3>
        <div style={{ ...emptyStyle, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 24 }}>
          <Users size={32} color="#6b7280" />
          <span>Inscribe jugadores en la sección de arriba. Después asigna sus tees.</span>
        </div>
      </section>
    )
  }

  return (
    <section style={sectionStyle}>
      <h3 style={captionStyle}>Asignación de tees</h3>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {players
          .filter(p => inscritoAprobado(p.status))
          .map(p => {
            const isLoading = loading.has(p.id)
            const hasError = errors.has(p.id)
            const r = resolvePlayerTee({
              playerTeeId: p.tee_id,
              categoryDefaultTeeColor: p.categories?.default_tee_color ?? null,
              tournamentTeesGlobal,
              courseTees,
              // El mismo resolver que el motor: el tee que ve el admin es el
              // que reparte los golpes (con el género del jugador).
              playerGender: playerGenderOf(p),
            })
            const displayName = r.tee ? etiquetaDelTee(r.tee, courseTees) : '—'
            const c = colorOf(r.tee?.nombre)
            const isAssigned = r.source === 'manual'
            const hcp = p.handicap_at_registration

            return (
              <li
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 60,
                  padding: '14px 16px',
                  borderBottom: '1px solid rgba(0,0,0,0.06)',
                  borderLeft: hasError ? '3px solid var(--double)' : '3px solid transparent',
                  opacity: isLoading ? 0.6 : 1,
                  transition: 'opacity 200ms ease, border-left-color 300ms ease',
                }}
              >
                <Avatar name={nombreDe(p) ?? '?'} size="sm" />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                    fontSize: 15,
                    color: 'var(--text)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {nombreDe(p) ?? 'Jugador'}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-dm-mono), monospace',
                    fontSize: 14,
                    color: 'var(--text-3)',
                    paddingRight: 12,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {hcp != null ? formatearHcp(hcp) : '—'}
                </span>
                <label
                  style={{
                    position: 'relative',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '10px 12px',
                    borderRadius: 999,
                    border: isAssigned ? `1px solid ${c}55` : '1px dashed rgba(0,0,0,0.2)',
                    background: isAssigned ? `${c}14` : 'transparent',
                    // El color del tee vive en el punto y el borde; el nombre va en texto del
                    // tema: "Blanco" (#9ca3af) o "Amarillo" como texto no llegan a 3:1 en
                    // claro y "Negras" desaparece en oscuro.
                    color: isAssigned ? 'var(--text)' : 'var(--text-2)',
                    fontFamily: 'var(--font-dm-sans), sans-serif',
                    fontSize: 14,
                    fontWeight: 500,
                    cursor: isLoading ? 'wait' : 'pointer',
                    minHeight: 44,
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: isAssigned ? c : 'transparent',
                      border: isAssigned ? 'none' : '1.5px solid currentColor',
                      flexShrink: 0,
                    }}
                    aria-hidden
                  />
                  <span>{displayName}</span>
                  {isLoading ? (
                    <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <ChevronDown size={14} />
                  )}
                  <select
                    value={p.tee_id ?? ''}
                    disabled={isLoading}
                    onChange={e => onAssign(p.id, e.target.value || null)}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      opacity: 0,
                      cursor: 'pointer',
                      appearance: 'none',
                      fontSize: 16,
                    }}
                    aria-label={`Tee de ${nombreDe(p) ?? 'jugador'}`}
                  >
                    <option value="">— Sin asignar (hereda) —</option>
                    {courseTees.map(t => (
                      <option key={t.id} value={t.id}>
                        {etiquetaDelTee(t, courseTees)}
                        {t.yardaje_total ? `   ${t.yardaje_total} yd · slope ${t.slope ?? '—'}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            )
          })}
      </ul>
    </section>
  )
}

const sectionStyle: React.CSSProperties = {
  background: 'var(--bg-surface)',
  borderRadius: 14,
  padding: '20px 16px',
  marginTop: 32,
  border: '1px solid rgba(0,0,0,0.06)',
}

const captionStyle: React.CSSProperties = {
  margin: 0,
  marginBottom: 16,
  fontFamily: 'var(--font-dm-sans), sans-serif',
  fontSize: 12,
  fontWeight: 600,
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  color: 'var(--text-3)',
}

const emptyStyle: React.CSSProperties = {
  margin: 0,
  fontSize: 14,
  color: 'var(--text-3)',
  textAlign: 'center',
  padding: 20,
}

'use client'

// Tournament admins in the organizer panel: the owner, the admins, inviting by search and removing. Logic in
// hooks/useTournamentMembers.ts; who may do what is decided by the database (`members.manage`).

import { useId, useState, type CSSProperties } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmModal } from '@/components/ConfirmModal'
import { UpsellCard } from '@/components/billing/UpsellCard'
import { OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE } from '@/golf/billing/modo-por-plan'
import type { TournamentPerson } from '@/lib/data/tournaments/members'
import { PROFILE_SEARCH_MIN_CHARS } from '@/lib/profile-search'
import { inputStyle } from '../styles'
import { useProfileSearch, type Profile } from '../hooks/useProfileSearch'
import { ADMIN_CAP_MESSAGE, type useTournamentMembers } from '../hooks/useTournamentMembers'

interface Props {
  members: ReturnType<typeof useTournamentMembers>
}

const card: CSSProperties = {
  background: 'var(--bg-surface)',
  border: '1px solid var(--border-md)',
  borderRadius: '16px',
  padding: '16px',
  marginBottom: '24px',
}
const title: CSSProperties = { margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)' }
const text: CSSProperties = { margin: '4px 0 0', fontSize: '14px', color: 'var(--text-2)', lineHeight: 1.45 }
const label: CSSProperties = { display: 'block', fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', margin: '16px 0 4px' }
const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: '12px', minHeight: '48px', fontSize: '16px', color: 'var(--text)' }
const tag: CSSProperties = { fontSize: '13px', color: 'var(--text-2)', flexShrink: 0 }
const name: CSSProperties = { flex: 1, minWidth: 0, overflowWrap: 'anywhere' }
const list: CSSProperties = { listStyle: 'none', margin: '8px 0 0', padding: 0 }

const nameOf = (person: Pick<TournamentPerson, 'name'>) => person.name ?? 'Sin nombre'

export function TournamentMembersCard({ members: m }: Props) {
  const ids = useId()
  const { dropdownRef, search, setSearch, results, searching, failed, showResults: resultsOpen, setShowResults, reset } = useProfileSearch()
  const [toRemove, setToRemove] = useState<TournamentPerson | null>(null)

  if (m.loading) {
    return (
      <section style={card} aria-busy="true" data-testid="members-loading">
        <h2 style={title}>Administradores</h2>
        <p style={text}>Cargando…</p>
      </section>
    )
  }

  if (m.loadFailed || !m.panel) {
    return (
      <section style={card} data-testid="members-error">
        <h2 style={title}>Administradores</h2>
        <p style={text}>No se pudo cargar. Revisa tu conexión.</p>
        <div style={{ marginTop: '12px' }}>
          <Button variant="nav" onClick={() => void m.reload()}>Reintentar</Button>
        </div>
      </section>
    )
  }

  const { owner, members, inEvent, canManage, canInvite, viewerId } = m.panel
  const inTournament = new Set([owner.userId, ...members.map((member) => member.userId)])
  const showResults = resultsOpen && search.trim().length >= PROFILE_SEARCH_MIN_CHARS && !searching

  async function invite(profile: Profile) {
    if (await m.invite(profile.id)) reset()
  }

  function statusOf(profile: Profile): string | null {
    if (profile.id === owner.userId) return 'Dueño'
    return inTournament.has(profile.id) ? 'Ya es administrador' : null
  }

  return (
    <section style={card} data-testid="members-card">
      <h2 style={title}>Administradores</h2>
      <p style={text}>Pueden gestionar el torneo igual que el dueño.</p>
      {inEvent && (
        <p style={{ ...text, fontWeight: 600, color: 'var(--text)' }} data-testid="members-in-event">
          Este torneo es parte de un evento: invitar o quitar aplica a los dos torneos.
        </p>
      )}

      <ul style={list}>
        <li style={row}>
          <span style={name}>{nameOf(owner)}{owner.userId === viewerId && ' (tú)'}</span>
          <span style={tag}>Dueño</span>
        </li>
        {members.map((member) => (
          <li key={member.userId} style={{ ...row, borderTop: '1px solid var(--border)' }}>
            <span style={name}>{nameOf(member)}{member.userId === viewerId && ' (tú)'}</span>
            {canManage && member.userId !== viewerId && (
              <Button variant="ghost" disabled={m.saving} onClick={() => { m.clearError(); setToRemove(member) }}>
                Quitar
              </Button>
            )}
          </li>
        ))}
      </ul>

      {canManage && !canInvite && (
        <div style={{ marginTop: '12px' }} data-testid="members-pro">
          {owner.userId === viewerId ? (
            <UpsellCard feature="tournament-collab" title="Invitar administradores" description="Invita a otras personas a administrar tu torneo" variant="compact" />
          ) : (
            <p style={text}>{OWNER_PRO_REQUIRED_TO_INVITE_MESSAGE}</p>
          )}
        </div>
      )}

      {canManage && canInvite && m.capReached && (
        <p style={{ ...text, marginTop: '12px' }} data-testid="members-cap">
          {ADMIN_CAP_MESSAGE} Quita a alguien para invitar a otra persona.
        </p>
      )}

      {canManage && canInvite && !m.capReached && (
        <div ref={dropdownRef}>
          <label htmlFor={`${ids}-search`} style={label}>Invitar administrador</label>
          <input
            id={`${ids}-search`}
            type="search"
            value={search}
            onChange={(e) => { m.clearError(); setSearch(e.target.value) }}
            onFocus={() => setShowResults(true)}
            placeholder="Nombre o email"
            autoComplete="off"
            enterKeyHint="search"
            style={{ ...inputStyle, width: '100%' }}
          />
          <p style={text}>Solo personas con cuenta en Golfers+.</p>
          {searching && <p style={text} aria-live="polite">Buscando…</p>}
          {showResults && failed && (
            <p style={text} aria-live="polite">No se pudo buscar. Inténtalo de nuevo en un momento.</p>
          )}
          {showResults && !failed && results.length === 0 && (
            <p style={text} aria-live="polite">Sin resultados para «{search.trim()}».</p>
          )}
          {showResults && results.length > 0 && (
            <ul style={list} aria-label="Resultados">
              {results.map((profile) => {
                const status = statusOf(profile)
                return (
                  <li key={profile.id} style={{ ...row, borderTop: '1px solid var(--border)' }}>
                    <span style={name}>
                      {profile.name}
                      {profile.email && <span style={{ display: 'block', fontSize: '13px', color: 'var(--text-2)' }}>{profile.email}</span>}
                    </span>
                    {status ? (
                      <span style={tag}>{status}</span>
                    ) : (
                      <Button variant="nav" disabled={m.saving} onClick={() => void invite(profile)}>Invitar</Button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {m.error && <p role="alert" style={{ ...text, marginTop: '12px', color: 'var(--status-closed-fg)' }}>{m.error}</p>}

      <ConfirmModal
        isOpen={toRemove !== null}
        title={`¿Quitar a ${toRemove ? nameOf(toRemove) : ''}?`}
        description={inEvent ? 'Deja de poder gestionar los dos torneos del evento.' : 'Deja de poder gestionar este torneo.'}
        confirmText="Quitar"
        cancelText="Cancelar"
        variant="warning"
        onCancel={() => setToRemove(null)}
        onConfirm={() => {
          const target = toRemove
          setToRemove(null)
          if (target) void m.remove(target.userId)
        }}
      />
    </section>
  )
}

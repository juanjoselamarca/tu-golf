'use client'

// src/app/organizador/nuevo/DraftHeader.tsx
//
// Encabezado del editor del torneo, dirección «Programa del club» (17-dic-2026):
// - Lámina: la foto del torneo o, sin una, la de la galería (decorativa, sin texto encima).
// - Línea de estado: «Borrador · <estado del guardado>» y los avatares de quienes editan.
// - Título: el nombre del torneo en Playfair, editable con un toque (Enter guarda, Esc vuelve).

import { useEffect, useRef, useState } from 'react'
import type { TournamentConfig } from '@/lib/draft/types'
import type { SyncStatus, CollaboratorInfo } from '@/lib/draft/store'
import { SessionExpiredRow, SyncChip, SyncProblemRow } from './components/DraftSyncStatus'
import type { EventoNuevo } from './evento-nuevo'
import { fotoDeLaLamina } from '@/lib/eventos/galeria-de-portada'

export interface DraftHeaderProps {
  draftId: string
  /** «Evento de dos formatos»: volver a entrar tras vencer la sesión no saca al borrador de su evento. */
  evento?: EventoNuevo | null
  config: TournamentConfig
  applyChange: (partial: Partial<TournamentConfig>) => void
  syncStatus: SyncStatus
  pendingCount: number
  collaborators: CollaboratorInfo[]
  /** Qué hay que corregir (campos inválidos o rechazados), en humano. */
  statusMessage?: string | null
  /** Cambios sin guardar por resolver (para "Descartar N cambios"). */
  unsavedCount?: number
  /** Salida garantizada: descarta lo no guardado y vuelve a lo del server. */
  onDiscardUnsaved?: () => void
}

export function DraftHeader({
  draftId,
  evento = null,
  config,
  applyChange,
  syncStatus,
  pendingCount,
  collaborators,
  statusMessage,
  unsavedCount = 0,
  onDiscardUnsaved,
}: DraftHeaderProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(config.name ?? '')
  const inputRef = useRef<HTMLInputElement>(null)

  // Mantener sincronizado el draft local si el config externo cambió y no estamos editando.
  useEffect(() => {
    if (!editing) setDraft(config.name ?? '')
  }, [config.name, editing])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])

  const commit = () => {
    setEditing(false)
    const next = draft.trim()
    if (next !== (config.name ?? '')) {
      applyChange({ name: next })
    }
  }

  const nombre = config.name?.trim()
  const foto = fotoDeLaLamina(config.cover_image_url)

  return (
    <header style={containerStyle}>
      <div style={{ ...laminaStyle, backgroundImage: `url("${foto.replace(/"/g, "%22")}")` }} aria-hidden="true" />

      <div style={estadoStyle}>
        <span style={estadoTextoStyle}>
          Borrador
          <span aria-hidden="true">·</span>
          <SyncChip status={syncStatus} pendingCount={pendingCount} />
        </span>
        <CollaboratorAvatars collaborators={collaborators} />
      </div>

      {editing ? (
        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Escape') {
              setDraft(config.name ?? '')
              setEditing(false)
            }
          }}
          placeholder="Torneo sin nombre"
          aria-label="Nombre del torneo"
          style={inputStyle}
          maxLength={120}
        />
      ) : (
        <h1 style={tituloStyle}>
          <button
            type="button"
            style={{ ...nameButtonStyle, color: nombre ? 'var(--text)' : 'var(--text-3)' }}
            onClick={() => setEditing(true)}
            aria-label={nombre ? `${nombre}, cambiar el nombre` : 'Ponerle nombre al torneo'}
          >
            {nombre || 'Torneo sin nombre'}
          </button>
        </h1>
      )}

      {(syncStatus === 'invalid' || syncStatus === 'rejected') && (
        // Visible siempre (no un title=): en celular no hay hover.
        <SyncProblemRow
          message={statusMessage ?? 'Hay cambios que no se pudieron guardar.'}
          unsavedCount={unsavedCount}
          onDiscard={onDiscardUnsaved}
        />
      )}
      {syncStatus === 'auth' && <SessionExpiredRow draftId={draftId} evento={evento} />}
    </header>
  )
}

function CollaboratorAvatars({ collaborators }: { collaborators: CollaboratorInfo[] }) {
  const shown = collaborators.slice(0, 4)
  const extra = Math.max(0, collaborators.length - shown.length)
  return (
    <div style={avatarsStyle} aria-label="Colaboradores">
      {shown.map((c, idx) => (
        <div
          key={c.user_id}
          style={{
            ...avatarStyle,
            marginLeft: idx === 0 ? 0 : -8,
            // El dueño lleva el filete de oro: antes era --brand-dark, invisible sobre el fondo oscuro.
            border: `1.5px solid ${c.role === 'owner' ? 'var(--brand-on-bg)' : 'var(--campo, var(--border-md))'}`,
          }}
          title={`${c.name ?? c.user_id} · ${c.role === 'owner' ? 'Dueño' : 'Colaborador'}`}
        >
          {(c.name ?? '?').charAt(0).toUpperCase()}
        </div>
      ))}
      {extra > 0 && (
        <div style={{ ...avatarStyle, marginLeft: -8, fontSize: 13 }}>
          +{extra}
        </div>
      )}
    </div>
  )
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontFamily: '"DM Sans", sans-serif',
}

// Lámina: foto de cancha sin texto encima (la excepción del velo es solo de BandaDelEvento).
const laminaStyle: React.CSSProperties = {
  height: 'clamp(120px, 24vw, 200px)',
  borderRadius: 12,
  backgroundColor: 'var(--bg-surface)',
  backgroundSize: 'cover',
  backgroundPosition: 'center 62%',
  marginBottom: 12,
}

const estadoStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  minHeight: 28,
}

const estadoTextoStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 6,
  fontSize: 13,
  color: 'var(--text-2)',
  minWidth: 0,
}

const tituloStyle: React.CSSProperties = {
  margin: 0,
  fontFamily: 'var(--font-playfair)',
  fontSize: 28,
  fontWeight: 600,
  lineHeight: 1.15,
}

// El nombre largo baja de línea entero (nunca se corta con «…»): el h1 es el único lugar donde se lee.
const nameButtonStyle: React.CSSProperties = {
  appearance: 'none',
  background: 'transparent',
  border: 'none',
  padding: '4px 0',
  margin: 0,
  minHeight: 44,
  font: 'inherit',
  cursor: 'pointer',
  textAlign: 'left',
  overflowWrap: 'anywhere',
}

const inputStyle: React.CSSProperties = {
  fontFamily: 'var(--font-playfair)',
  fontSize: 28,
  fontWeight: 600,
  lineHeight: 1.15,
  padding: '6px 8px',
  margin: '0 -8px',
  border: '1px solid var(--brand-on-bg)',
  borderRadius: 8,
  background: 'var(--bg-surface)',
  color: 'var(--text)',
  outline: 'none',
  minWidth: 0,
  width: 'calc(100% + 16px)',
}

const avatarsStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexShrink: 0,
}

const avatarStyle: React.CSSProperties = {
  width: 28,
  height: 28,
  borderRadius: '50%',
  background: 'var(--bg-surface)',
  color: 'var(--text)',
  fontSize: 13,
  fontWeight: 600,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: '1.5px solid var(--border-md)',
}

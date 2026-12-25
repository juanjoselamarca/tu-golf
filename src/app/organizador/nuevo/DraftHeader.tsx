'use client'

// src/app/organizador/nuevo/DraftHeader.tsx
//
// Encabezado de «Nuevo torneo» (diseño v4, pantallas 1 a 3): flecha para volver a Mis torneos y el título centrado.
// A la derecha, solo cuando hay algo que decir: el estado del guardado (guardando, sin conexión…) y los avatares si
// edita más de uno. Debajo, las filas de problema del guardado (siempre visibles: en celular no hay hover).
// El nombre del torneo se escribe en «Lo básico» (antes también se editaba acá: un concepto, un campo).

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import type { SyncStatus, CollaboratorInfo } from '@/lib/draft/store'
import { SessionExpiredRow, SyncChip, SyncProblemRow } from './components/DraftSyncStatus'
import type { EventoNuevo } from './evento-nuevo'
import { FONT_SIZE } from '@/lib/font-size'

export interface DraftHeaderProps {
  draftId: string
  /** «Evento de dos formatos»: volver a entrar tras vencer la sesión no saca al borrador de su evento. */
  evento?: EventoNuevo | null
  syncStatus: SyncStatus
  pendingCount: number
  collaborators: CollaboratorInfo[]
  /** Qué hay que corregir (campos inválidos o rechazados), en humano. */
  statusMessage?: string | null
  /** Cambios sin guardar por resolver (para "Descartar N cambios"). */
  unsavedCount?: number
  /** Salida garantizada: descarta lo no guardado y vuelve a lo del server. */
  onDiscardUnsaved?: () => void
  /**
   * En los pasos 2 y 3 la flecha vuelve al paso anterior (no sale del torneo a medio armar): su nombre y la acción.
   * Sin esto (paso 1), la flecha sale a Mis torneos.
   */
  volverAlPaso?: { titulo: string; onVolver: () => void } | null
}

export function DraftHeader({
  draftId,
  evento = null,
  syncStatus,
  pendingCount,
  collaborators,
  statusMessage,
  unsavedCount = 0,
  onDiscardUnsaved,
  volverAlPaso = null,
}: DraftHeaderProps) {
  // Guardado al día: no se dice nada (el mockup no lleva estado; tampoco «Guardado» tras cada cambio). Guardando,
  // sin conexión o con problemas, sí.
  const conEstado = (syncStatus !== 'idle' && syncStatus !== 'saved') || pendingCount > 0
  return (
    <header style={containerStyle}>
      <div style={barraStyle}>
        {volverAlPaso ? (
          <button type="button" onClick={volverAlPaso.onVolver} style={{ ...volverStyle, ...botonSinFondoStyle }} aria-label={`Volver a ${volverAlPaso.titulo}`}>
            <ArrowLeft size={24} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : (
          <Link href="/organizador" style={volverStyle} aria-label="Volver a Mis torneos">
            <ArrowLeft size={24} strokeWidth={2} aria-hidden="true" />
          </Link>
        )}
        <h1 style={tituloStyle}>Nuevo torneo</h1>
        <div style={derechaStyle}>
          {conEstado && <SyncChip status={syncStatus} pendingCount={pendingCount} />}
          {collaborators.length > 1 && <CollaboratorAvatars collaborators={collaborators} />}
        </div>
      </div>

      {(syncStatus === 'invalid' || syncStatus === 'rejected') && (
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
        <div style={{ ...avatarStyle, marginLeft: -8, fontSize: FONT_SIZE.caption }}>
          +{extra}
        </div>
      )}
    </div>
  )
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontFamily: '"DM Sans", sans-serif',
}

// Tres columnas: la flecha, el título centrado en la pantalla y el estado (mismo ancho a cada lado).
const barraStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr auto 1fr',
  alignItems: 'center',
  minHeight: 56,
  margin: '-16px -16px 0',
  padding: '0 8px',
  borderBottom: '1px solid var(--border-md)',
}

const volverStyle: React.CSSProperties = {
  justifySelf: 'start',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 44,
  height: 44,
  color: 'var(--text)',
}

const botonSinFondoStyle: React.CSSProperties = {
  appearance: 'none',
  padding: 0,
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
}

const tituloStyle: React.CSSProperties = {
  margin: 0,
  fontSize: FONT_SIZE.h2,
  fontWeight: 700,
  color: 'var(--text)',
}

const derechaStyle: React.CSSProperties = {
  justifySelf: 'end',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  paddingRight: 8,
  minWidth: 0,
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
  fontSize: FONT_SIZE.caption,
  fontWeight: 600,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: '1.5px solid var(--border-md)',
}

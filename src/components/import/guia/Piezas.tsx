// Piezas compartidas por las tres guías de importación (fotos, Garmin, CSV).
import { ArrowLeft } from '@/components/icons'
import { Button } from '@/components/ui/Button'
import { FONT_SIZE } from '@/lib/font-size'

/* ───────────────────────────────────────────────────────────
   Shared CSS keyframes (injected once)
   ─────────────────────────────────────────────────────────── */

export const SHARED_STYLES = `
  @keyframes igSpin {
    to { transform: rotate(360deg); }
  }
`

/* ───────────────────────────────────────────────────────────
   Inline SVG icons
   ─────────────────────────────────────────────────────────── */

export function LightbulbIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--brand-on-bg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 1 }}>
      <path d="M9 18h6" />
      <path d="M10 22h4" />
      <path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" />
    </svg>
  )
}

export function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--brand-on-bg)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 2 }}>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}

function UploadIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  )
}

/* ───────────────────────────────────────────────────────────
   Shared sub-components
   ─────────────────────────────────────────────────────────── */

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label="Volver"
      style={{
        width: 44, height: 44,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--surface-soft)',
        border: '1px solid var(--border)',
        borderRadius: 12,
        color: 'var(--text-2)',
        cursor: 'pointer',
        flexShrink: 0,
      }}
    >
      <ArrowLeft size={20} strokeWidth={1.75} aria-hidden />
    </button>
  )
}

export function Header({ title, subtitle, onBack }: { title: string; subtitle: string; onBack: () => void }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24, paddingRight: 48 }}>
      <BackButton onClick={onBack} />
      <div>
        <h2 style={{
          fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', margin: 0,
        }}>
          {title}
        </h2>
        <p style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption, margin: 0, marginTop: 2 }}>
          {subtitle}
        </p>
      </div>
    </div>
  )
}

export function StepNumber({ n }: { n: number }) {
  return (
    <span style={{
      width: 32, height: 32, minWidth: 32,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      border: '1px solid var(--text-3)',
      color: 'var(--text)', fontVariantNumeric: 'tabular-nums lining-nums',
      borderRadius: '50%',
      fontSize: FONT_SIZE.body, fontWeight: 700, flexShrink: 0,
    }}>
      {n}
    </span>
  )
}

export function DropZone({
  fileInputRef, onDragOver, onDragLeave, onDrop, dragOver, uploading,
  accept, multiple, onFileChange, buttonLabel, uploadingLabel, idleLabel, hintLabel,
}: {
  fileInputRef: React.RefObject<HTMLInputElement | null>
  onDragOver: (e: React.DragEvent) => void
  onDragLeave: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
  dragOver: boolean
  uploading: boolean
  accept: string
  multiple: boolean
  onFileChange: (files: FileList | null) => void
  buttonLabel: string
  uploadingLabel: string
  idleLabel: string
  hintLabel: string
}) {
  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        onChange={e => onFileChange(e.target.files)}
        style={{ display: 'none' }}
      />

      <div
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        onClick={() => !uploading && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click() }}
        style={{
          width: '100%',
          padding: '32px 20px',
          borderRadius: 16,
          border: dragOver ? '2px solid var(--brand-on-bg)' : '2px dashed var(--text-3)',
          background: dragOver
            ? 'rgba(196,153,42,0.08)'
            : uploading ? 'rgba(196,153,42,0.03)' : 'var(--bg-surface)',
          cursor: uploading ? 'not-allowed' : 'pointer',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
          transition: 'all 0.25s ease',
          marginBottom: 14,
        }}
      >
        {uploading ? (
          <>
            <div style={{
              width: 32, height: 32,
              border: '3px solid rgba(196,153,42,0.15)',
              borderTopColor: 'var(--brand)',
              borderRadius: '50%',
              animation: 'igSpin 1s linear infinite',
            }} />
            <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.small }}>{uploadingLabel}</span>
          </>
        ) : (
          <>
            <UploadIcon />
            <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.small, textAlign: 'center' }}>
              {idleLabel}
            </span>
            <span style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption }}>
              {hintLabel}
            </span>
          </>
        )}
      </div>

      <Button size="lg" fullWidth loading={uploading} onClick={() => fileInputRef.current?.click()}>
        {uploading ? 'Procesando...' : buttonLabel}
      </Button>
    </>
  )
}

export function ErrorMsg({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" style={{ color: 'var(--error-fg)', fontSize: FONT_SIZE.caption, marginTop: 12, textAlign: 'center' }}>
      {error}
    </p>
  )
}

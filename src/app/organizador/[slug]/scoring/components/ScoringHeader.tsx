// Cabecera del scorer del organizador (navy broadcast). Pendiente de migrar a
// `TorneoHeader` (tracking "cabecera de torneo canónica") — se mantiene el
// bloque propio porque lleva controles operativos (EN VIVO, Rn/N, guardando,
// deshacer) que la canónica no modela aún; el swap visual es decisión de diseño
// del hilo principal, no de este refactor.

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { badgeDelStatusEscrito, torneoAceptaScores } from '@/golf/tournament-status'
import { rutaPanelDelTorneo, TEXTO_VOLVER_AL_PANEL } from '@/golf/torneo/entrada-del-evento'
import type { LastAction } from '../hooks/useScoreEntry'
import { FONT_SIZE } from '@/lib/font-size'

interface ScoringHeaderProps {
  name: string
  slug: string
  /** `tournaments.status`: el badge dice el estado real (antes decía "EN VIVO" siempre, aun sin empezar). */
  status: string | null
  isMultiRound: boolean
  activeRoundNum: number
  totalRounds: number
  saving: boolean
  lastAction: LastAction | null
  onUndo: () => void
  /** Hoyos sin confirmar o rechazados de cualquier tarjeta (`textoChipPendientes`), o null. */
  avisoPendientes: string | null
  /** Hay algún rechazo entre los pendientes: el chip va en rojo. */
  hayRechazo: boolean
  onReintentar: () => void
  /**
   * Rechazos permanentes en tarjetas que no están abiertas (no tienen su aviso): el chip los nombra (`detalle`,
   * p. ej. "Ana: hoyos 3, 4") y ofrece descartarlos con confirmación en dos toques.
   */
  descartarOtras?: { detalle: string; onConfirmar: () => void } | null
}

export function ScoringHeader({
  name,
  slug,
  status,
  isMultiRound,
  activeRoundNum,
  totalRounds,
  saving,
  lastAction,
  onUndo,
  avisoPendientes,
  descartarOtras,
  hayRechazo,
  onReintentar,
}: ScoringHeaderProps) {
  const badge = badgeDelStatusEscrito(status, 'organizer')
  const enCurso = torneoAceptaScores(status)
  return (
    <div style={{ background: 'var(--card-bg)', borderBottom: '1px solid var(--border-md)', padding: '20px 24px' }}>
      <div>
        {/* El h1 lleva solo el nombre; estado, ronda y deshacer van en su fila (LB-31: a 390 px «● En curso» se
            partía en dos líneas al lado del título, y el nombre accesible del h1 arrastraba «Deshacer hoyo N»). */}
        <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1, fontWeight: 600, color: 'var(--text)', margin: '0 0 8px', overflowWrap: 'anywhere' }}>
          {name}
        </h1>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px', marginBottom: '8px' }}>
          <span style={{ fontSize: FONT_SIZE.caption, fontFamily: 'DM Sans, sans-serif', background: badge.bg, color: badge.fg, border: '1px solid currentColor', padding: '3px 10px', borderRadius: '20px', whiteSpace: 'nowrap', animation: enCurso ? 'pulse 2s infinite' : undefined }}>
            {enCurso ? '● ' : ''}{badge.label}
          </span>
          {isMultiRound && (
            <span style={{ fontSize: FONT_SIZE.caption, fontFamily: 'DM Sans, sans-serif', background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '3px 10px', borderRadius: '20px', whiteSpace: 'nowrap' }}>
              R{activeRoundNum}/{totalRounds}
            </span>
          )}
          {saving && <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', fontFamily: 'DM Sans, sans-serif' }}>Guardando...</span>}
          {/* Visible también con un guardado en vuelo: deshacer es una edición más del hoyo y sale detrás. */}
          {lastAction && (
            <button
              type="button"
              onClick={onUndo}
              style={{ minHeight: '44px', fontSize: FONT_SIZE.caption, fontWeight: 600, color: 'var(--brand-on-bg)', background: 'rgba(196,153,42,0.1)', border: '1px solid rgba(196,153,42,0.3)', borderRadius: '8px', padding: '8px 12px', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif' }}
            >
              Deshacer hoyo {lastAction.hole}
            </button>
          )}
        </div>
        {/* 16 px entre Reintentar y Descartar, también si Descartar baja de fila: un toque errado no descarta. */}
        <div role="status" aria-live="polite" style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'flex-start', marginBottom: avisoPendientes ? '8px' : 0 }}>
          {avisoPendientes && (
            <button type="button" onClick={onReintentar}
              style={{
                margin: 0, minHeight: '44px', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer',
                fontSize: FONT_SIZE.small, fontWeight: 600, fontFamily: 'DM Sans, sans-serif', textAlign: 'left',
                background: hayRechazo ? 'var(--error-bg)' : 'var(--status-open-bg)',
                color: hayRechazo ? 'var(--error-fg)' : 'var(--status-open-fg)',
                border: `2px solid ${hayRechazo ? 'var(--error-border)' : 'var(--status-open-fg)'}`,
              }}>
              {avisoPendientes} · Reintentar
            </button>
          )}
          {avisoPendientes && descartarOtras && (
            <BotonDescartarOtras key={descartarOtras.detalle} detalle={descartarOtras.detalle} onConfirmar={descartarOtras.onConfirmar} />
          )}
        </div>
        {/* Navegación: cada link mide 44 px de alto y va en 14 px (LB-31: iban en 12 px y < 44 px). El acceso al
            leaderboard es UNO y vive acá, en todas las pestañas y formatos: el cuerpo ya no lo repite. */}
        <nav aria-label="Navegación del torneo" style={{ display: 'flex', flexWrap: 'wrap', columnGap: '4px', alignItems: 'center', marginLeft: '-10px' }}>
          {/* Vuelve al panel del torneo, nunca al dashboard personal: el organizador está gestionando ESTE torneo. */}
          <Link href={rutaPanelDelTorneo(slug)} style={LINK_NAV}>{TEXTO_VOLVER_AL_PANEL}</Link>
          <Link href={`/organizador/${slug}/salida`} style={LINK_NAV}>Salida</Link>
          <Link href={`/torneo/${slug}`} target="_blank" style={{ ...LINK_NAV, color: 'var(--brand-on-bg)', fontWeight: 600 }}>
            Leaderboard ↗
          </Link>
        </nav>
      </div>
    </div>
  )
}

/** Link de la fila de navegación: área de toque de 44 px; el padding lateral la ensancha sin correr el texto. */
const LINK_NAV = {
  display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 10px',
  color: 'var(--text-2)', fontSize: FONT_SIZE.small, textDecoration: 'none',
} as const

/** Plazo del segundo toque de "Descartar": pasado, el botón vuelve a su texto y hay que empezar de nuevo. */
export const PLAZO_CONFIRMAR_DESCARTE_MS = 4_000

/**
 * Descartar rechazos de tarjetas que no se están viendo: borra golpes de la pantalla sin que el organizador vea la
 * grilla, así que pide dos toques. El primero arma ("Toca de nuevo para descartar") por 4 s; el segundo descarta.
 */
function BotonDescartarOtras({ detalle, onConfirmar }: { detalle: string; onConfirmar: () => void }) {
  const [armado, setArmado] = useState(false)
  useEffect(() => {
    if (!armado) return
    const t = setTimeout(() => setArmado(false), PLAZO_CONFIRMAR_DESCARTE_MS)
    return () => clearTimeout(t)
  }, [armado])
  return (
    <button type="button"
      onClick={() => {
        if (!armado) return setArmado(true)
        setArmado(false)
        onConfirmar()
      }}
      style={{
        margin: 0, minHeight: '44px', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer',
        fontSize: FONT_SIZE.small, fontWeight: 600, fontFamily: 'DM Sans, sans-serif', textAlign: 'left',
        background: armado ? 'var(--error-bg)' : 'transparent', color: 'var(--error-fg)', border: '2px solid var(--error-border)',
      }}>
      {armado ? 'Toca de nuevo para descartar' : `Descartar · ${detalle}`}
    </button>
  )
}

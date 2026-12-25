'use client'

import Link from 'next/link'
import { badgeDelStatusEscrito, type MotivoSinScores } from '@/golf/tournament-status'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { PESTANAS_DEL_PANEL, type PestanaDelPanel } from '../../jugadores/hooks/usePestanaDelPanel'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Por qué el organizador no puede anotar en este torneo, y qué hacer. Sólo ofrece reabrir cuando se puede: el
 * servidor reabre únicamente un torneo 'closed' (`reopenTournamentAction`); uno publicado no tiene vuelta atrás.
 * Nombra y abre la pestaña del panel donde está la acción (`PESTANAS_DEL_PANEL`): antes decía «Jugadores», que no existe.
 */
export function AvisoSinScores({ motivo, status, slug }: {
  motivo: MotivoSinScores
  status: string | null
  slug: string
}) {
  const noEmpezo = motivo === 'no_empezo'
  const reabrible = status === 'closed'
  const pestana: PestanaDelPanel = noEmpezo ? 'preparar' : 'cierre'
  const nombrePestana = PESTANAS_DEL_PANEL.find((p) => p.clave === pestana)!.etiqueta
  const titulo = noEmpezo ? 'El torneo todavía no empieza' : reabrible ? 'Torneo cerrado' : badgeDelStatusEscrito(status, 'organizer').label
  const detalle = noEmpezo
    ? `Inícialo desde ${nombrePestana} para anotar scores.`
    : reabrible
      ? `Las tarjetas son solo lectura. Si necesitas corregir un score, reábrelo desde ${nombrePestana}.`
      : 'Ya no acepta scores. Las tarjetas son solo lectura.'
  const conAccion = noEmpezo || reabrible

  return (
    <div role="status" style={{
      background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '14px',
      padding: noEmpezo ? '40px 24px' : '20px 24px', marginBottom: noEmpezo ? 0 : '16px',
      textAlign: 'center', color: 'var(--text-2)',
    }}>
      <div style={{ fontSize: FONT_SIZE.body, color: 'var(--text)', marginBottom: '6px' }}>{titulo}</div>
      <div style={{ fontSize: FONT_SIZE.caption, marginBottom: conAccion ? '20px' : 0 }}>{detalle}</div>
      {conAccion && (
        <Link href={rutaPanelDelTorneo(slug, pestana)}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '44px', padding: '10px 24px', borderRadius: '8px', background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', fontSize: FONT_SIZE.small, fontWeight: 600, textDecoration: 'none' }}>
          Ir a {nombrePestana}
        </Link>
      )}
    </div>
  )
}

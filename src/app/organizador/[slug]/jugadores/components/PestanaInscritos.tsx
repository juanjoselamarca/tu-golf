'use client'

import type { ComponentProps } from 'react'
import { torneoSinEmpezar } from '@/golf/tournament-status'
import { TEXTO_TEES_SIN_LEER } from '../hooks/useHojaDeInicio'
import { useContextoDelPanel } from '../hooks/contextoDelPanel'
import type { Tournament } from '../types'
import { BotonAgregarJugador } from './AgregarJugadorSheet'
import { ListaDeInscritos } from './ListaDeInscritos'
import { TournamentInvitationCard } from './TournamentInvitationCard'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  tournament: Tournament & { codigo?: string | null }
  tournamentStatus: string
  players: ComponentProps<typeof ListaDeInscritos>['players']
  contexto: ComponentProps<typeof ListaDeInscritos>['contexto']
  portada: { slug: string; nombre: string } | null
  /** Torneo de un evento de dos formatos: la invitación es la del evento. */
  yaVinculado: boolean
  /** Los tees no se pudieron leer: se dice y se ofrece reintentar. */
  teesConError: boolean
  onReintentarTees: () => void
  /** null: «Agregar jugador» va en la barra, no se repite abajo de la lista. */
  onAgregar: (() => void) | null
}

/** La pestaña «Inscritos»: la invitación (QR y link), la lista, «Agregar jugador» y, al final, traer de otro torneo. */
export function PestanaInscritos({ tournament, tournamentStatus, players, contexto, portada, yaVinculado, teesConError, onReintentarTees, onAgregar }: Props) {
  const panel = useContextoDelPanel()
  const invitacion = tournament.codigo ? (
    <TournamentInvitationCard slug={tournament.slug} codigo={tournament.codigo} tournamentName={tournament.name} status={tournamentStatus} portada={portada} inscribeElComite={yaVinculado} />
  ) : null
  return (
    <>
      {invitacion && (torneoSinEmpezar(tournamentStatus) ? invitacion : (
        // Ya en juego, el QR de inscripción no es lo primero: queda plegado arriba de la lista (sigue a mano para el link).
        <details style={{ marginBottom: 12 }}>
          <summary className="plegable-summary" style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--text-2)', fontSize: FONT_SIZE.body, gap: 6 }}>Invitación: QR y link<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg></summary>
          {invitacion}
        </details>
      ))}
      {teesConError && (
        // Sin los tees no hay HCP que mostrar (quedaría «--» sin explicación): se dice y se ofrece reintentar.
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '0 0 12px', fontSize: FONT_SIZE.small, color: 'var(--error-fg)' }}>
          <span>{TEXTO_TEES_SIN_LEER}</span>
          <button type="button" onClick={onReintentarTees} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: FONT_SIZE.small, cursor: 'pointer' }}>Reintentar</button>
        </div>
      )}
      <ListaDeInscritos players={players} contexto={contexto} />
      {onAgregar && <BotonAgregarJugador onAbrir={onAgregar} />}
      {/* Lo último de la inscripción: «Traer jugadores de otro torneo», plegado (lo dibuja `AgregarJugadorSheet`). */}
      {panel && torneoSinEmpezar(tournamentStatus) && <div ref={panel.setHuecoDeTraer} />}
    </>
  )
}

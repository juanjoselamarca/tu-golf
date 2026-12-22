'use client'

import type { ReactNode } from 'react'
import { motivoSinScores } from '@/golf/tournament-status'
import type { SharePayload } from '@/golf/share/types'
import { AccionesDeGestion } from './AccionesDeGestion'
import { CierreDelTorneo } from './CierreDelTorneo'
import { PasoSinContenido } from './PiezasDelPaso'
import { TarjetasPorFinalizar } from './TarjetasPorFinalizar'

interface Props {
  slug: string
  tournamentId: string
  tournamentStatus: string
  allRoundsClosed: boolean
  compartir: SharePayload | null
  /** La tarjeta del otro torneo del evento, si está en uno. */
  otroFormato: ReactNode
  onIrAEnJuego: () => void
  opening: boolean
  deleting: boolean
  onCancel: () => void
  onRevertToDraft: () => void
}

/** La pestaña «Cierre»: tarjetas por finalizar, compartir el resultado y las acciones de gestión (eliminar, borrador). */
export function PestanaCierre({ slug, tournamentId, tournamentStatus, allRoundsClosed, compartir, otroFormato, onIrAEnJuego, opening, deleting, onCancel, onRevertToDraft }: Props) {
  return (
    <>
      {tournamentStatus === 'in_progress' && (allRoundsClosed ? (
        <PasoSinContenido>Todas las tarjetas están cerradas: ya puedes cerrar el torneo.</PasoSinContenido>
      ) : (
        <TarjetasPorFinalizar slug={slug} tournamentId={tournamentId} onIrAEnJuego={onIrAEnJuego} />
      ))}
      {/* Cerrado: «Ver leaderboard» ya está en la barra fija (no se repite); acá, compartir el resultado y el otro torneo del evento. */}
      {motivoSinScores(tournamentStatus) === 'cerrado' && <CierreDelTorneo compartir={compartir} otroFormato={otroFormato} />}
      <AccionesDeGestion
        tournamentStatus={tournamentStatus}
        opening={opening}
        deleting={deleting}
        onCancel={onCancel}
        onRevertToDraft={onRevertToDraft}
      />
    </>
  )
}

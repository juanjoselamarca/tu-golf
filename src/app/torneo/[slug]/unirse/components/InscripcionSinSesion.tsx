import type { CapacityInfo } from '@/lib/data/tournaments/enrollPlayer'
import { motivoNoInscribible } from '@/golf/tournament-status'
import type { JoinInfoTournament } from '@/lib/data/tournaments/joinFlow'
import { AvisoInscripcion, AvisoInscripcionesCerradas, AvisoTorneoCompleto, LinkVerLeaderboard } from './AvisoInscripcion'
import type { TeeDelInvitado } from '@/components/torneo/SelectorTeeInvitado'
import { FormInvitado } from './FormInvitado'

/**
 * Qué ve un visitante SIN sesión en /torneo/[slug]/unirse. Cada rama es un estado honesto:
 * nunca un formulario que el backend va a rechazar.
 *
 *  - torneo cerrado o aún no abierto → aviso (igual que con sesión)
 *  - cupo lleno → "Torneo completo" (antes el invitado chocaba con el 409 escrito para el organizador)
 *  - ya inscrito y este teléfono perdió el acceso → sin formulario (otra inscripción sería la misma persona
 *    dos veces): sólo "Ver el torneo" y a quién pedirle los golpes (Fable #833 v2)
 *  - si no, el formulario de invitado
 */
export const COPY_ACCESO_PERDIDO = {
  titulo: 'Ya estás inscrito en este torneo',
  detalle: 'Este teléfono perdió el acceso a tu tarjeta. Pídele al organizador que anote tus golpes.',
} as const

export function InscripcionSinSesion({
  slug,
  tournament,
  capacity,
  guestName,
  onGuestName,
  guestHandicap,
  onGuestHandicap,
  teeDelInvitado,
  guestJoining,
  accesoPerdido = false,
  onJoin,
  onReintentar,
}: {
  slug: string
  tournament: JoinInfoTournament
  capacity: CapacityInfo | null
  guestName: string
  onGuestName: (v: string) => void
  guestHandicap: string
  onGuestHandicap: (v: string) => void
  teeDelInvitado: TeeDelInvitado
  guestJoining: boolean
  accesoPerdido?: boolean
  onJoin: () => void
  onReintentar: () => void
}) {
  if (accesoPerdido) {
    return (
      <AvisoInscripcion titulo={COPY_ACCESO_PERDIDO.titulo} detalle={COPY_ACCESO_PERDIDO.detalle}>
        <LinkVerLeaderboard slug={slug} />
      </AvisoInscripcion>
    )
  }
  const motivo = motivoNoInscribible(tournament, new Date())
  if (motivo) {
    return <AvisoInscripcionesCerradas motivo={motivo} slug={slug} onRevisar={onReintentar} />
  }
  if (capacity?.full) {
    return <AvisoTorneoCompleto capacity={capacity} slug={slug} />
  }
  return (
    <FormInvitado
      slug={slug}
      guestName={guestName}
      onGuestName={onGuestName}
      guestHandicap={guestHandicap}
      onGuestHandicap={onGuestHandicap}
      teeDelInvitado={teeDelInvitado}
      guestJoining={guestJoining}
      onJoin={onJoin}
    />
  )
}

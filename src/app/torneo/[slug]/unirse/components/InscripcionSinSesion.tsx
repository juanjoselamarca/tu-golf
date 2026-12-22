import type { CapacityInfo } from '@/lib/data/tournaments/enrollPlayer'
import type { MotivoNoInscribible } from '@/golf/tournament-status'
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

export type QueVeElInvitado = 'acceso-perdido' | 'cerrado' | 'completo' | 'formulario'

/**
 * FUENTE ÚNICA de la cascada de arriba (pura): la usan el componente (qué pinta) y la página (dónde lo pone: un aviso va
 * entre la cabeza y la tabla; el formulario, bajo la tabla). `motivoCerrado` es `motivoNoInscribible` del torneo.
 */
export function queVeElInvitado(args: {
  accesoPerdido: boolean
  motivoCerrado: MotivoNoInscribible | null
  capacity: CapacityInfo | null
}): QueVeElInvitado {
  if (args.accesoPerdido) return 'acceso-perdido'
  if (args.motivoCerrado) return 'cerrado'
  if (args.capacity?.full) return 'completo'
  return 'formulario'
}

export function InscripcionSinSesion({
  slug,
  motivoCerrado,
  capacity,
  guestName,
  onGuestName,
  guestHandicap,
  onGuestHandicap,
  teeDelInvitado,
  guestJoining,
  accesoPerdido = false,
  error = null,
  onJoin,
  onReintentar,
}: {
  slug: string
  /** `motivoNoInscribible` del torneo (lo calcula la página una vez, con la misma fecha para todo). */
  motivoCerrado: MotivoNoInscribible | null
  capacity: CapacityInfo | null
  guestName: string
  onGuestName: (v: string) => void
  guestHandicap: string
  onGuestHandicap: (v: string) => void
  teeDelInvitado: TeeDelInvitado
  guestJoining: boolean
  accesoPerdido?: boolean
  /** Error de la inscripción del invitado: lo pinta el formulario, sobre su botón. */
  error?: string | null
  onJoin: () => void
  onReintentar: () => void
}) {
  const vista = queVeElInvitado({ accesoPerdido, motivoCerrado, capacity })
  if (vista === 'acceso-perdido') {
    return (
      <AvisoInscripcion titulo={COPY_ACCESO_PERDIDO.titulo} detalle={COPY_ACCESO_PERDIDO.detalle}>
        <LinkVerLeaderboard slug={slug} />
      </AvisoInscripcion>
    )
  }
  if (vista === 'cerrado' && motivoCerrado) {
    return <AvisoInscripcionesCerradas motivo={motivoCerrado} slug={slug} onRevisar={onReintentar} />
  }
  if (vista === 'completo' && capacity) {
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
      error={error}
      onJoin={onJoin}
    />
  )
}

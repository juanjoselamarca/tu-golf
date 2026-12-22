'use client'

// src/components/tournament-draft/VistaPreviaDeLaPortada.tsx
//
// Vista previa de la portada para el organizador (crear y editar torneo): el mismo `PortadaDelTorneo` que ve el
// jugador en la ficha, con el nombre encima y el recorte 16:9, más una línea que dice que es una vista previa.

import { PortadaDelTorneo } from '@/components/torneo/PortadaDelTorneo'
import { canchaDeLaFila } from '@/golf/courses/club-oficial'

/** Sin nombre escrito todavía, la vista previa muestra dónde va a ir. */
export const NOMBRE_DE_EJEMPLO = 'Nombre del torneo'

/**
 * La cancha elegida con el mismo nombre que pinta la ficha (`canchaDeLaFila`): sin ella la vista previa queda más baja
 * que la portada real y el organizador aprueba un encuadre que el jugador no ve.
 */
export function canchaDeLaOpcion(
  courses: readonly { id: string; nombre: string; fedegolfClubId?: number | null }[],
  courseId: string | null | undefined,
): string | null {
  const curso = courseId ? courses.find((c) => c.id === courseId) : undefined
  return curso ? canchaDeLaFila({ nombre: curso.nombre, fedegolf_club_id: curso.fedegolfClubId ?? null }) : null
}

export function VistaPreviaDeLaPortada({ url, nombreDelTorneo, cancha }: { url: string; nombreDelTorneo: string; cancha?: string | null }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <PortadaDelTorneo url={url.trim()} nombre={nombreDelTorneo.trim() || NOMBRE_DE_EJEMPLO} cancha={cancha} />
      <p style={{ margin: '-10px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
        Así la verán los jugadores. Tócala para verla entera.
      </p>
    </div>
  )
}

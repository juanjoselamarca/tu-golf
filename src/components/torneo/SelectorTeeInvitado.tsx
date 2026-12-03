'use client'

import { ChipsRadio } from '@/components/ui/ChipsRadio'
import { etiquetaDelTee } from '@/golf/courses/gender-variant'
import type { CourseTeeRow } from '@/golf/courses/resolve-player-tee'

export interface TeeDelInvitado {
  /** Tees de la cancha del torneo (con su carta hermana). Vacío = el campo no aparece. */
  courseTees: CourseTeeRow[]
  /** El marcado: el que se tocó o, sin tocar nada, el que le toca por su categoría o por el torneo. */
  teeId: string | null
  onTee: (teeId: string) => void
}

/** «Tee de salida» de un invitado sin cuenta: el mismo campo en el panel y en la autoinscripción. */
export function SelectorTeeInvitado({ courseTees, teeId, onTee, deshabilitado }: TeeDelInvitado & { deshabilitado?: boolean }) {
  if (courseTees.length === 0) return null
  return (
    <ChipsRadio
      etiqueta="Tee de salida"
      opciones={courseTees.map(t => {
        const texto = etiquetaDelTee(t, courseTees)
        return { valor: t.id, texto: texto.charAt(0).toUpperCase() + texto.slice(1) }
      })}
      valor={teeId}
      onElegir={onTee}
      deshabilitado={deshabilitado}
    />
  )
}

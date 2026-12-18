'use client'

import { AvisoCampo } from '@/components/ui/AvisoCampo'
import { ChipsRadio } from '@/components/ui/ChipsRadio'
import { useAvisoDeCampo } from '@/hooks/useAvisoDeCampo'
import { etiquetaDelTee } from '@/golf/courses/gender-variant'
import { teeConRatings, type CourseTeeRow } from '@/golf/courses/resolve-player-tee'

export interface TeeDelInvitado {
  /** Tees de la cancha del torneo (con su carta hermana). Vacío = el campo no aparece. */
  courseTees: CourseTeeRow[]
  /** El marcado: el que se tocó o, sin tocar nada, el que le toca por su categoría o por el torneo. */
  teeId: string | null
  onTee: (teeId: string) => void
}

const ID_CAMPO = 'tee-salida'
export const MENSAJE_ELIGE_TEE = 'Elige el tee de salida.'

/**
 * Los tees que se ofrecen: con rating y slope (`teeConRatings`). Uno sin ellos cuenta como «sin tee» en el gate de
 * inicio y en la lista del panel: ofrecerlo dejaría al invitado inscrito sin tee válido.
 */
export const teesElegibles = (courseTees: CourseTeeRow[]) => courseTees.filter((t) => teeConRatings(t))

/** Hay tees para elegir y ninguno válido marcado (ni tocado ni heredado). */
export const faltaElegirTee = ({ courseTees, teeId }: Pick<TeeDelInvitado, 'courseTees' | 'teeId'>) => {
  const elegibles = teesElegibles(courseTees)
  return elegibles.length > 0 && !elegibles.some((t) => t.id === teeId)
}

/**
 * Sin tee heredado hay que elegirlo: el tee es lo único que dice con qué rating juega un invitado (no se le pregunta el
 * género), y sin él el neto saldría con la carta del torneo sin que nadie lo note.
 */
export function useTeeAlEnviar({ courseTees, teeId }: TeeDelInvitado) {
  const { avisoDelEnvio, idAviso, avisar, limpiar } = useAvisoDeCampo(teeId ?? '', ID_CAMPO)
  const validarAlEnviar = () => {
    limpiar()
    if (!faltaElegirTee({ courseTees, teeId })) return true
    avisar(MENSAJE_ELIGE_TEE)
    return false
  }
  return { aviso: avisoDelEnvio, idAviso, validarAlEnviar }
}

/** «Tee de salida» de un invitado sin cuenta: el mismo campo en el panel y en la autoinscripción. */
export function SelectorTeeInvitado({ courseTees, teeId, onTee, deshabilitado, campo }: TeeDelInvitado & {
  deshabilitado?: boolean
  campo: Pick<ReturnType<typeof useTeeAlEnviar>, 'aviso' | 'idAviso'>
}) {
  const elegibles = teesElegibles(courseTees)
  if (elegibles.length === 0) return null
  return (
    <>
      <ChipsRadio
        etiqueta="Tee de salida"
        opciones={elegibles.map(t => {
          const texto = etiquetaDelTee(t, courseTees)
          return { valor: t.id, texto: texto.charAt(0).toUpperCase() + texto.slice(1) }
        })}
        valor={teeId}
        onElegir={onTee}
        deshabilitado={deshabilitado}
        idCampo={ID_CAMPO}
        idAviso={campo.aviso != null ? campo.idAviso : undefined}
      />
      {campo.aviso != null && <AvisoCampo id={campo.idAviso}>{campo.aviso}</AvisoCampo>}
    </>
  )
}

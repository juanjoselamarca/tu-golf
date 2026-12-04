import { useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { setGroupsAnotador } from '@/lib/data/tournaments/groups'
import { candidatosAAnotar, gruposQueTomanElAnotador, nombresPorCuenta, type CandidatoAAnotar } from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import type { Player, TournamentGroup } from '../types'

interface Args {
  groups: TournamentGroup[]
  players: Player[]
  organizerId: string | null | undefined
  /** Solo antes de iniciar: con la tarjeta armada el anotador se cambia en la tarjeta. */
  activo: boolean
  fetchGroups: () => Promise<void>
}

export interface AnotadorDeGrupos {
  candidatos: ReadonlyMap<string, CandidatoAAnotar[]>
  /** Nombre por cuenta: el del anotador guardado aunque ya no sea candidato de ese grupo. */
  nombres: ReadonlyMap<string, string>
  /** `userId` null = sin anotador (cada jugador la suya). */
  elegir: (grupoId: string, userId: string | null) => Promise<void>
  /** El grupo cuyo anotador se está guardando (los demás esperan). */
  guardando: string | null
}

/** Elegir quién anota cada grupo en el paso Grupos, antes de iniciar. null = ya no se elige acá. */
export function useAnotadorDeGrupos({ groups, players, organizerId, activo, fetchGroups }: Args): AnotadorDeGrupos | null {
  const { showError } = useToast()
  const [guardando, setGuardando] = useState<string | null>(null)
  const candidatos = useMemo(() => candidatosAAnotar(groups, players, organizerId), [groups, players, organizerId])
  const nombres = useMemo(() => nombresPorCuenta(groups, players, organizerId), [groups, players, organizerId])

  const elegir = async (grupoId: string, userId: string | null) => {
    if (guardando) return
    setGuardando(grupoId)
    try {
      await setGroupsAnotador(createClient(), gruposQueTomanElAnotador(groups, grupoId, userId), userId)
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.anotador-de-grupo', meta: { grupoId } })
      showError('No se guardó el anotador', 'Revisa tu conexión e intenta de nuevo.')
    } finally {
      // Siempre se relee: el select muestra lo que quedó en la base, haya entrado o no.
      await fetchGroups()
      setGuardando(null)
    }
  }

  return activo ? { candidatos, nombres, elegir, guardando } : null
}

import { useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import { listGroups, setGroupsAnotador } from '@/lib/data/tournaments/groups'
import {
  ajustesDeAnotadorPorSalida, candidatosAAnotar, gruposQueTomanElAnotador, nombresPorCuenta, salidaDelAnotador, type CandidatoAAnotar,
} from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { grupoDelPanel } from './useGroups'
import type { Player, TournamentGroup } from '../types'

interface Args {
  tournamentId: string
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
  /** La salida de cada grupo: UN selector por salida, en su primer grupo (`salidaDelAnotador`). */
  salidaDe: ReadonlyMap<string, { primero: { id: string; nombre: string }; otros: string[] }>
  /** Tras cambiar una hora a mano: deja cada salida con un solo anotador que juegue en ella, y avisa qué cambió. */
  emparejarSalidas: () => Promise<void>
}

/** Elegir quién anota cada grupo en el paso Grupos, antes de iniciar. null = ya no se elige acá. */
export function useAnotadorDeGrupos({ tournamentId, groups, players, organizerId, activo, fetchGroups }: Args): AnotadorDeGrupos | null {
  const { showError, showWarning } = useToast()
  const [guardando, setGuardando] = useState<string | null>(null)
  const candidatos = useMemo(() => candidatosAAnotar(groups, players, organizerId), [groups, players, organizerId])
  const nombres = useMemo(() => nombresPorCuenta(groups, players, organizerId), [groups, players, organizerId])
  const salidaDe = useMemo(() => salidaDelAnotador(groups), [groups])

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

  const emparejarSalidas = async () => {
    if (!activo) return
    try {
      // Se lee de la base: la hora recién guardada todavía no está en `groups`.
      const frescos = (await listGroups(createClient(), tournamentId)).map((g) => grupoDelPanel(g, players))
      const ajustes = ajustesDeAnotadorPorSalida(frescos, candidatosAAnotar(frescos, players, organizerId))
      if (ajustes.length === 0) return
      const nombresFrescos = nombresPorCuenta(frescos, players, organizerId)
      for (const a of ajustes) await setGroupsAnotador(createClient(), a.grupos, a.userId)
      showWarning('Cambió quién anota', ajustes.map((a) => {
        const salida = a.nombres.length > 1 ? `${a.nombres.slice(0, -1).join(', ')} y ${a.nombres[a.nombres.length - 1]}` : a.nombres[0]
        return a.userId
          ? `${salida} salen juntos: los anota ${nombresFrescos.get(a.userId) ?? 'el mismo'}.`
          : `${salida}: su anotador ya no sale con ${a.nombres.length > 1 ? 'ellos' : 'él'}. Elige quién anota.`
      }).join(' '))
    } catch (e) {
      captureError(e, { context: 'organizador.jugadores.anotador-por-salida' })
      showError('No se ajustó quién anota', 'Revisa el anotador de cada salida antes de iniciar.')
    } finally {
      await fetchGroups()
    }
  }

  return activo ? { candidatos, nombres, elegir, guardando, salidaDe, emparejarSalidas } : null
}
